"""Freeze deployment settings using LEARN ONLY, before opening judge.

For each learn-selected checkpoint, require retention of every previously
matched learn vertebra and its identity; halve the largest passing blend for
an additional unmeasured safety margin. Select architecture by tuning median.
The margin is conservative, not a mathematical guarantee on unseen labels.
"""
import sys
from pathlib import Path
sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
import json
import torch
from v2.common import films, v1
from v2.corners.refine import HERE, make_model
from v2.corners.train import prepare, predict, measure, save_json


def main():
    torch.set_num_threads(3); torch.set_num_interop_threads(1)
    device = 'mps' if torch.backends.mps.is_available() else 'cpu'
    refs = films.get_films('learn')
    data = prepare(refs, v1.load_cache('learn'))
    tune = [e for e in data['entries'] if e['tune']]
    trials, candidates = [], []
    for architecture, location in (('regressor', 'run/candidate.pt'), ('dense', 'run_dense/candidate.pt')):
        checkpoint = torch.load(HERE / location, map_location='cpu', weights_only=True)
        net = make_model(architecture).to(device); net.load_state_dict(checkpoint['net'])
        outputs = predict(net, data, device, 64)
        safe = None
        for blend in (1., .75, .5, .25, .125):
            result = measure(data['entries'], outputs, blend)
            row = dict(architecture=architecture, blend=blend, lost=len(result['lost']), remapped=len(result['identity_changes']))
            trials.append(row); print(json.dumps(row), flush=True)
            if not result['lost'] and not result['identity_changes']:
                safe = blend
                break
        if safe is None:
            continue
        blend = safe / 2
        all_learn = measure(data['entries'], outputs, blend)
        result = measure(tune, outputs, blend)
        print('deploy', architecture, blend, 'tune median', result['baseline_found_after']['corner_error_median'], flush=True)
        if all_learn['lost'] or all_learn['identity_changes']:
            raise AssertionError('Safety margin introduced a retention failure')
        if result['baseline_found_after']['corner_error_median'] >= result['baseline_found_before']['corner_error_median']:
            continue
        candidates.append(dict(architecture=architecture, blend=blend, safe_learn_blend=safe,
                               checkpoint=location, parameters=sum(p.numel() for p in net.parameters()),
                               epoch=checkpoint['epoch'], tune=result, all_learn=all_learn))
    if not candidates:
        raise RuntimeError('No improving candidate passed learn retention; do not evaluate judge')
    chosen = min(candidates, key=lambda c: c['tune']['baseline_found_after']['corner_error_median'])
    checkpoint = torch.load(HERE / chosen['checkpoint'], map_location='cpu', weights_only=True)
    checkpoint.update(architecture=chosen['architecture'], blend=chosen['blend'],
                      selection='learn-only: all-learn retention + half safe blend; tune median architecture choice')
    torch.save(checkpoint, HERE / 'best.pt')
    record = dict(policy=__doc__, trials=trials, candidates=candidates,
                  chosen={k: chosen[k] for k in ('architecture', 'blend', 'safe_learn_blend', 'checkpoint', 'parameters', 'epoch')},
                  weights_sha256=films.sha256(HERE / 'best.pt'), source_sha256=films.sha256(Path(__file__)))
    save_json(HERE / 'selection.json', record)
    print('FROZEN', json.dumps(record['chosen']), record['weights_sha256'], flush=True)


if __name__ == '__main__':
    main()
