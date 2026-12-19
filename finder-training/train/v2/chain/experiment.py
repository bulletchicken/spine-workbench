"""Fit/tune using learn only; judge evaluation is a separate frozen command."""
import os
for key in ('OMP_NUM_THREADS', 'OPENBLAS_NUM_THREADS', 'VECLIB_MAXIMUM_THREADS', 'MKL_NUM_THREADS'):
    os.environ[key] = '3'
import sys
sys.dont_write_bytecode = True
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
import argparse
import hashlib
import json
import time
import numpy as np
from v2.common import films, scoring, v1
from v2.chain.select import geometry, prepare, decode, select, HERE


def save(name, data):
    (HERE/name).write_text(json.dumps(data, indent=2, allow_nan=False)+'\n')


def fit(labels):
    features, gaps, dw, dh = [], [], [], []
    for truth in labels:
        c, w, h, normal = geometry(truth)
        features.append(np.stack([c[:, 1], np.log(w), np.log(h)], 1))
        gaps.extend(np.log(np.linalg.norm(np.diff(c, axis=0)*[.5, 1], axis=1)/((h[:-1]+h[1:])/2)))
        dw.extend(np.diff(np.log(w))); dh.extend(np.diff(np.log(h)))
    a = np.asarray(features)
    model = dict(mean=np.mean(a, axis=0).tolist(), std=np.maximum(np.std(a, axis=0), [.015, .15, .15]).tolist())
    for name, value, floor in [('loggap', gaps, .15), ('dw', dw, .10), ('dh', dh, .13)]:
        model[name+'_mean'] = float(np.mean(value)); model[name+'_std'] = max(float(np.std(value)), floor)
    return model


def overlap_tables(records, labels):
    # Shared IoU only; stores learn-only tuning matches without image copies.
    tables = []
    for i, (record, truth) in enumerate(zip(records, labels)):
        tables.append(np.asarray([[scoring.iou(p['corners'], t) for t in truth] for p in record['peaks']]))
        if (i+1)%100 == 0: print('learn overlaps', i+1, flush=True)
    return tables


def fast_metrics(predictions, tables, labels):
    # The shared scorer is the authority even during tuning. The overlap tables
    # are used only for supervised head targets and candidate-coverage analysis.
    scored = scoring.score([[p['corners'] for p in pred] for pred in predictions], labels)
    result = {key: scored[key] for key in ('found', 'false', 'top_is_t1', 'bottom_is_l5', 'exactly_17', 'all_17_in_order')}
    result['filled'] = sum(p['filled_in'] for pred in predictions for p in pred)
    return result


def objective(m):
    return m['found'] - m['false'] + 2*(m['top_is_t1']+m['bottom_is_l5']) + 4*m['all_17_in_order']


def tune(args):
    start = time.monotonic()
    records = v1.load_cache('learn'); labels = films.read_labels(films.get_films('learn'))
    model = fit(labels)
    prepared = [prepare(r['peaks'], model) for r in records]
    path = HERE/'learn_overlaps.npz'
    if path.exists():
        with np.load(path, allow_pickle=False) as z: tables = [z[f'a{i}'] for i in range(len(records))]
    else:
        tables = overlap_tables(records, labels)
        np.savez_compressed(path, **{f'a{i}': a for i,a in enumerate(tables)})
    params = dict(confidence=2., position=.7, size=.1, gap=.4, continuity=.15, lateral=1., missing=8., fill=False, fill_cost=4.)
    history = []
    def trial(p, tag):
        result = fast_metrics([decode(a, p) for a in prepared], tables, labels)
        item = dict(tag=tag, params=p.copy(), metrics=result, objective=objective(result))
        history.append(item)
        print(tag, item['objective'], result, flush=True)
        return item
    best = trial(params, 'initial')
    grid = dict(position=[0., .2, .7, 1.5, 3.], gap=[0., .15, .4, 1.], continuity=[0., .15, .5], size=[0., .1, .4], missing=[4., 8., 16.], confidence=[1., 2., 4.], lateral=[0., 1., 4.])
    for round in range(2):
        for key, values in grid.items():
            incumbent = best
            for value in values:
                if value == incumbent['params'][key]: continue
                p = dict(incumbent['params'], **{key:value})
                row = trial(p, f'round{round}:{key}={value}')
                if row['objective'] > best['objective']: best = row
    # Interpolation is assessed only after peak-only tuning, never on judge.
    for cost in [2., 4., 8., 12.]:
        row = trial(dict(best['params'], fill=True, fill_cost=cost), f'fill={cost}')
        if row['objective'] > best['objective']: best = row
    model['params'] = best['params']
    model['fit_part'] = 'learn'
    model['fit_films'] = len(records)
    model['split_sha256'] = films.sha256(films.SPLIT_PATH)
    save('model.json', model)
    save('tuning.json', dict(history=history, best=best, elapsed_seconds=time.monotonic()-start))
    print('BEST', json.dumps(best), 'seconds', time.monotonic()-start, flush=True)


def evaluate(args):
    model = json.loads((HERE/'model.json').read_text())
    records = v1.load_cache(args.part); labels = films.read_labels(films.get_films(args.part))
    predictions = [select(r['peaks'], model=model) for r in records]
    before = scoring.score([[p['corners'] for p in r['outlines']] for r in records], labels, sizes=[r['size'] for r in records])
    after = scoring.score([[p['corners'] for p in r] for r in predictions], labels, sizes=[r['size'] for r in records])
    for name, result in [('baseline', before), ('chain', after)]: scoring.print_table(result, title=args.part+' '+name)
    save(args.part+'_scores.json', dict(before=before, after=after, model_sha256=films.sha256(HERE/'model.json'), select_sha256=films.sha256(HERE/'select.py'), filled=sum(p['filled_in'] for r in predictions for p in r)))
    save(args.part+'_predictions.json', [dict(name=r['name'], outlines=p) for r,p in zip(records,predictions)])
    if args.part == 'learn':
        with np.load(HERE/'learn_overlaps.npz', allow_pickle=False) as z: tables = [z[f'a{i}'] for i in range(len(records))]
        fast = fast_metrics(predictions, tables, labels)
        for key,value in fast.items():
            if key != 'filled': assert value == after[key], (key,value,after[key])
        print('fraction-space tuning counts == original-pixel shared scoring: PASS')


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('command', choices=['tune', 'evaluate'])
    parser.add_argument('--part', choices=['learn','judge'], default='learn')
    args = parser.parse_args()
    if args.command == 'tune': tune(args)
    else: evaluate(args)
