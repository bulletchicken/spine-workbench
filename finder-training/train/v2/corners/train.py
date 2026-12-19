"""Fit only learn; select on a patient-separated subset of learn; judge once.

Run from finder-training/train: python -B v2/corners/train.py train
No image patches or ground-truth labels are copied to disk. Only self-created
weights are loaded, always with weights_only=True.
"""
import os
for key in ('OMP_NUM_THREADS', 'OPENBLAS_NUM_THREADS', 'VECLIB_MAXIMUM_THREADS', 'MKL_NUM_THREADS'):
    os.environ[key] = '3'
import argparse
import hashlib
import json
from pathlib import Path
import sys
sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
import time
import numpy as np
import torch
from torch.nn import functional as F
from v2.common import films, scoring, v1
from v2.corners.refine import Refiner, make_model, HERE, PATCH, as_image, crop, guarded_update, refine


def save_json(path, data):
    path = Path(path).resolve()
    if not path.is_relative_to(HERE):
        raise ValueError('Output outside corners/')
    path.write_text(json.dumps(data, indent=2, allow_nan=False) + '\n')


def tune_child(ref):
    identity = ref.patient or ref.name
    return int(hashlib.sha256(('corners-tune-v1:' + identity).encode()).hexdigest(), 16) % 5 == 0


def prepare(refs, records):
    patches, initial, targets, heights, entries = [], [], [], [], []
    t0 = time.monotonic()
    for idx, (ref, record, labels) in enumerate(zip(refs, records, films.read_labels(refs))):
        truth = labels.astype(np.float64) * record['size']
        quads = np.asarray([p['corners'] for p in record['outlines']]) * record['size']
        matches = scoring.match(quads.tolist(), truth.tolist())
        image = as_image(ref.path)
        start = len(patches)
        for j, q in enumerate(quads):
            target = truth[matches[j]] if j in matches else q
            if j in matches and np.linalg.norm(q - target[[1, 0, 3, 2]]) < np.linalg.norm(q - target):
                target = target[[1, 0, 3, 2]]
            p, x, y, geo = crop(image, q, target)
            patches.append(p); initial.append(x); targets.append(y)
            heights.append((np.linalg.norm(target[0] - target[3]) + np.linalg.norm(target[1] - target[2])) / (2 * geo[2]))
        entries.append(dict(name=ref.name, start=start, end=len(patches), quads=quads,
                            truth=truth, matches=matches, tune=tune_child(ref)))
        if (idx + 1) % 60 == 0 or idx + 1 == len(refs):
            print(f'prepared {idx + 1}/{len(refs)} films, {len(patches)} patches, {time.monotonic()-t0:.1f}s', flush=True)
    return dict(patches=torch.from_numpy(np.stack(patches)), initial=torch.from_numpy(np.stack(initial)),
                targets=torch.from_numpy(np.stack(targets)), heights=torch.tensor(heights).float(), entries=entries)


def indices(data, tune):
    return np.array([entry['start'] + j for entry in data['entries'] if entry['tune'] == tune for j in entry['matches']])


def batch(data, ids, device, augment=False):
    x = data['patches'][ids].unsqueeze(1).to(device).float() / 255.
    q, y = (data[k][ids].to(device) for k in ('initial', 'targets'))
    h = data['heights'][ids].to(device)
    if augment:
        n = len(ids)
        scale = torch.rand(n, device=device) * 0.16 + 0.92
        shift = (torch.rand(n, 2, device=device) - .5) * .10
        theta = torch.zeros(n, 2, 3, device=device)
        theta[:, 0, 0] = scale; theta[:, 1, 1] = scale; theta[:, :, 2] = shift
        x = F.grid_sample(x, F.affine_grid(theta, x.shape, align_corners=False), align_corners=False, padding_mode='border')
        q = (q - shift[:, None] / 2) / scale[:, None, None]
        y = (y - shift[:, None] / 2) / scale[:, None, None]
        h = h / scale
        q = q + torch.randn_like(q) * .008
        x = (x + torch.randn_like(x) * .015).clamp(0, 1)
    return x, q, y, h


def predict(net, data, device, batch_size):
    outputs = []
    net.eval()
    with torch.inference_mode():
        for start in range(0, len(data['patches']), batch_size):
            ids = np.arange(start, min(start + batch_size, len(data['patches'])))
            x, q, _, _ = batch(data, ids, device)
            outputs.append(net(x, q).cpu().numpy())
    return np.concatenate(outputs)


def measure(entries, outputs, blend):
    from v2.corners.refine import frame
    baseline, after, truths, lost, identity_changes = [], [], [], [], []
    before_fixed, after_fixed = [], []
    for e in entries:
        q = e['quads']
        refined = np.stack([guarded_update(a, d, frame(a), blend) for a, d in zip(q, outputs[e['start']:e['end']])])
        m = scoring.match(refined.tolist(), e['truth'].tolist())
        for a, b in e['matches'].items():
            if b not in m.values():
                lost.append(dict(name=e['name'], level=b, outline=a,
                                 before_iou=scoring.iou(q[a], e['truth'][b]), after_iou=scoring.iou(refined[a], e['truth'][b])))
            if m.get(a) != b:
                identity_changes.append(dict(name=e['name'], level=b, outline=a))
        fixed_ids = list(e['matches'])
        baseline.append(q.tolist()); after.append(refined.tolist()); truths.append(e['truth'].tolist())
        before_fixed.append(q[fixed_ids].tolist()); after_fixed.append(refined[fixed_ids].tolist())
    return dict(before=scoring.score(baseline, truths), after=scoring.score(after, truths),
                baseline_found_before=scoring.score(before_fixed, truths), baseline_found_after=scoring.score(after_fixed, truths),
                lost=lost, identity_changes=identity_changes)


def train(args):
    torch.manual_seed(args.seed); np.random.seed(args.seed)
    refs = films.get_films('learn'); records = v1.load_cache('learn')
    if args.smoke:
        refs, records = refs[:16], records[:16]
    data = prepare(refs, records)
    fit_ids, tune_ids = indices(data, False), indices(data, True)
    if not len(tune_ids):
        raise ValueError('No tuning children')
    net = make_model(args.architecture).to(args.device)
    optimizer = torch.optim.AdamW(net.parameters(), lr=3e-4, weight_decay=.01)
    scheduler = torch.optim.lr_scheduler.CosineAnnealingLR(optimizer, args.epochs, eta_min=2e-5)
    run = HERE / ('smoke' if args.smoke else ('run_dense' if args.architecture == 'dense' else 'run'))
    run.mkdir(exist_ok=True)
    provenance = dict(seed=args.seed, device=args.device, architecture=args.architecture, epochs=args.epochs, batch_size=args.batch_size,
                      parameters=sum(p.numel() for p in net.parameters()),
                      fit_films=sum(not e['tune'] for e in data['entries']), tune_films=sum(e['tune'] for e in data['entries']),
                      fit_patches=len(fit_ids), tune_patches=len(tune_ids),
                      split_sha256=films.sha256(films.SPLIT_PATH), learn_cache_sha256=films.sha256(v1.HERE / 'cache/learn.json'),
                      train_source_sha256=films.sha256(Path(__file__)), refine_source_sha256=films.sha256(HERE / 'refine.py'),
                      selection='minimum mean per-corner error on learn tuning children; then largest predeclared blend with zero lost tune vertebrae and improved median')
    save_json(run / 'protocol.json', provenance)
    print(json.dumps(provenance), flush=True)
    history, best, t0 = [], float('inf'), time.monotonic()
    for epoch in range(args.epochs):
        net.train(); shuffled = np.random.permutation(fit_ids); total = 0.
        for start in range(0, len(shuffled), args.batch_size):
            ids = shuffled[start:start + args.batch_size]
            x, q, y, h = batch(data, ids, args.device, True)
            optimizer.zero_grad(set_to_none=True)
            out = q + net(x, q)
            loss = F.smooth_l1_loss((out - y) / h[:, None, None], torch.zeros_like(y), beta=.1)
            if args.architecture == 'dense':
                loss = loss + .05 * net.heatmap_loss(y)
            loss.backward(); torch.nn.utils.clip_grad_norm_(net.parameters(), 2.)
            optimizer.step(); total += loss.item() * len(ids)
        scheduler.step(); net.eval(); distances = []
        with torch.inference_mode():
            for start in range(0, len(tune_ids), args.batch_size):
                x, q, y, h = batch(data, tune_ids[start:start+args.batch_size], args.device)
                distances.extend((torch.linalg.vector_norm(q + net(x, q) - y, dim=-1) / h[:, None]).cpu().flatten().tolist())
        criterion = float(np.mean(distances))
        row = dict(epoch=epoch+1, loss=total/len(fit_ids), tune_mean=criterion, tune_median=float(np.median(distances)), seconds=time.monotonic()-t0)
        history.append(row); print(json.dumps(row), flush=True)
        if criterion < best:
            best = criterion
            torch.save(dict(net={k: v.cpu() for k, v in net.state_dict().items()}, blend=1., epoch=epoch+1, architecture=args.architecture, protocol=provenance), run / 'candidate.pt')
        save_json(run / 'history.json', history)
    checkpoint = torch.load(run / 'candidate.pt', map_location='cpu', weights_only=True)
    net.load_state_dict(checkpoint['net'])
    outputs = predict(net, data, args.device, args.batch_size)
    tune_entries = [e for e in data['entries'] if e['tune']]
    trials, selected = [], None
    for blend in (1., .75, .5, .25, .125, 0.):
        result = measure(tune_entries, outputs, blend)
        trials.append(dict(blend=blend, **result))
        print('blend', blend, 'lost', len(result['lost']), 'median', result['baseline_found_after']['corner_error_median'], flush=True)
        if selected is None and not result['lost'] and not result['identity_changes'] and result['baseline_found_after']['corner_error_median'] < result['baseline_found_before']['corner_error_median']:
            selected = blend
    save_json(run / 'blend_selection.json', trials)
    if selected is None:
        print('No safe improving blend on learn tuning; candidate not promoted', flush=True)
        return 2
    checkpoint['blend'] = selected
    checkpoint['selection'] = 'learn-only child holdout; zero lost, zero remapped, lower median'
    destination = run / 'best.pt' if args.smoke else HERE / ('best_dense.pt' if args.architecture == 'dense' else 'best.pt')
    torch.save(checkpoint, destination)
    print(f'SAVED {destination} epoch={checkpoint["epoch"]} blend={selected} parameters={provenance["parameters"]}', flush=True)
    return 0


def evaluate(args):
    if not (HERE / 'best.pt').exists():
        raise ValueError('No promoted learn-selected model')
    refs = films.get_films('judge'); records = v1.load_cache('judge')
    data = prepare(refs, records)
    checkpoint = torch.load(HERE / 'best.pt', map_location='cpu', weights_only=True)
    net = make_model(checkpoint.get('architecture', 'regressor')).to(args.device); net.load_state_dict(checkpoint['net'])
    outputs = predict(net, data, args.device, args.batch_size)
    result = measure(data['entries'], outputs, checkpoint['blend'])
    result.update(weights_sha256=films.sha256(HERE / 'best.pt'), blend=checkpoint['blend'], epoch=checkpoint['epoch'])
    timings, parity = [], []
    # End-to-end CPU decode, original-resolution crop, network, reconstruction.
    for e, ref in list(zip(data['entries'], refs))[:12]:
        if not timings:
            refine(ref.path, e['quads'], device='cpu')
        start = time.monotonic()
        got = refine(ref.path, e['quads'], device='cpu')
        timings.append(time.monotonic() - start)
        from v2.corners.refine import frame
        expected = np.stack([guarded_update(q, d, frame(q), checkpoint['blend']) for q, d in zip(e['quads'], outputs[e['start']:e['end']])])
        parity.append(float(np.max(np.abs(got - expected))))
    result['cpu_timing'] = dict(threads=3, films=len(timings), mean_seconds=float(np.mean(timings)), median_seconds=float(np.median(timings)), p90_seconds=float(np.quantile(timings, .9)), samples_seconds=timings, includes='JPEG decode + full-resolution crops + inference; cached weights')
    result['max_cpu_device_difference_pixels'] = max(parity)
    save_json(HERE / 'judge_result.json', result)
    scoring.print_table(result['baseline_found_before'], title='BEFORE: baseline-found judge vertebrae')
    scoring.print_table(result['baseline_found_after'], title='AFTER: same baseline-found predictions')
    print('lost', len(result['lost']), 'identity_changes', len(result['identity_changes']), flush=True)
    print(json.dumps(result['cpu_timing']), flush=True)
    print('max_cpu_device_difference_pixels', max(parity), flush=True)
    # Failed retention is a failed check, not silently accepted by total gains.
    return 1 if result['lost'] or result['identity_changes'] or max(parity) > .05 else 0


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('command', choices=('train', 'evaluate'))
    p.add_argument('--device', choices=('auto', 'cpu', 'mps'), default='auto')
    p.add_argument('--epochs', type=int, default=40)
    p.add_argument('--batch-size', type=int, default=64)
    p.add_argument('--seed', type=int, default=20261112)
    p.add_argument('--smoke', action='store_true')
    p.add_argument('--architecture', choices=('regressor', 'dense'), default='dense')
    args = p.parse_args()
    torch.set_num_threads(3); torch.set_num_interop_threads(1)
    if args.device == 'auto':
        args.device = 'mps' if torch.backends.mps.is_available() else 'cpu'
    print('device', args.device, 'threads', torch.get_num_threads(), flush=True)
    return train(args) if args.command == 'train' else evaluate(args)


if __name__ == '__main__':
    sys.exit(main())
