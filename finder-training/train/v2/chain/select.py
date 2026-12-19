"""Learn-fitted, peak-only anatomical chain decoder; no image/label access.

Public API: select(peaks) -> up to 17 dictionaries in T1..L5 order.
Coordinates are fractions; corners are TL, TR, BR, BL. Original peak outlines
are unchanged. Only a bracketed single missing level can be interpolated.
"""
from functools import lru_cache
import json
from pathlib import Path
import numpy as np

HERE = Path(__file__).resolve().parent
LEVELS = tuple([f'T{i}' for i in range(1, 13)] + [f'L{i}' for i in range(1, 6)])


def geometry(quads):
    q = np.asarray(quads, dtype=float).reshape(-1, 4, 2)
    c = q.mean(1)
    # Geometry in the model's 384x768 coordinate system, independent of file size.
    s = q * [.5, 1.]
    edge = (s[:, 1] + s[:, 2] - s[:, 0] - s[:, 3]) / 2
    width = np.maximum(np.linalg.norm(edge, axis=1), .001)
    height = np.maximum((np.linalg.norm(s[:, 3]-s[:, 0], axis=1) +
                         np.linalg.norm(s[:, 2]-s[:, 1], axis=1))/2, .001)
    normal = np.stack([-edge[:, 1], edge[:, 0]], axis=1) / width[:, None]
    normal *= np.where(normal[:, 1] >= 0, 1., -1.)[:, None]
    return c, width, height, normal


@lru_cache(maxsize=1)
def default_model():
    return json.loads((HERE / 'model.json').read_text())


def prepare(peaks, model):
    """Precompute costs; exposed to the learn-only tuning script."""
    clean = []
    for index, peak in enumerate(peaks):
        q = np.asarray(peak['corners'], dtype=float)
        score = float(peak['score'])
        if q.shape != (4, 2) or not np.isfinite(q).all() or not np.isfinite(score):
            raise ValueError('Peaks must have finite score and 4x2 corners')
        if score <= 0:
            continue
        clean.append((index, peak))
    clean.sort(key=lambda a: (np.asarray(a[1]['corners'])[:, 1].mean(), a[0]))
    if not clean:
        return None
    c, w, h, normal = geometry([p['corners'] for _, p in clean])
    feature = np.stack([c[:, 1], np.log(w), np.log(h)], 1)
    mean = np.asarray(model['mean'])
    std = np.asarray(model['std'])
    z = (feature[None, :, :] - mean[:, None, :]) / std[:, None, :]
    # Heavy tails tolerate unusual crops and sizes. No x prior: scoliosis bends.
    position = np.log1p(z[:, :, 0]**2)
    size = np.log1p(z[:, :, 1:]**2).sum(-1)
    delta = (c[None, :, :] - c[:, None, :]) * [.5, 1.]
    gap = np.linalg.norm(delta, axis=-1) / ((h[:, None] + h[None, :])/2)
    tangent = normal[:, None, :] + normal[None, :, :]
    tangent /= np.maximum(np.linalg.norm(tangent, axis=-1, keepdims=True), .001)
    lateral = np.abs(delta[:, :, 0]*tangent[:, :, 1] - delta[:, :, 1]*tangent[:, :, 0]) / ((w[:, None]+w[None, :])/2)
    width_change = np.log(w[None, :]/w[:, None])
    height_change = np.log(h[None, :]/h[:, None])
    pair = []
    for jump in (1, 2):
        gapcost = np.log1p(((np.log(np.maximum(gap/jump, .01))-model['loggap_mean'])/model['loggap_std'])**2)
        continuity = np.log1p(((width_change-jump*model['dw_mean'])/(model['dw_std']*jump**.5))**2) + np.log1p(((height_change-jump*model['dh_mean'])/(model['dh_std']*jump**.5))**2)
        valid = (delta[:, :, 1] > .005*jump) & (gap > .65*jump) & (gap < 3.8*jump) & (lateral < 1.0*jump)
        pair.append((gapcost, continuity, lateral**2, valid))
    result = dict(clean=clean, position=position, size=size, confidence=-np.log(np.clip([p['score'] for _, p in clean], .001, 1)), pair=pair)
    if model.get('endpoint_file'):
        from .endpoints import weights, endpoint_cost
        result['endpoint'] = endpoint_cost([p for _, p in clean], weights(str(HERE/model['endpoint_file'])))
    return result


def decode(data, params):
    if data is None:
        return []
    n = len(data['clean'])
    unary = params['confidence']*data['confidence'][None, :] + params['position']*data['position'] + params['size']*data['size']
    if params.get('endpoint', 0) and 'endpoint' in data:
        unary = unary.copy()
        unary[0] += params['endpoint']*data['endpoint'][:, 0]
        unary[16] += params['endpoint']*data['endpoint'][:, 1]
    transitions = []
    for gap, continuity, lateral, valid in data['pair']:
        cost = params['gap']*gap + params['continuity']*continuity + params['lateral']*lateral
        transitions.append(np.where(valid, cost, np.inf))
    dp = np.full((17, n), np.inf)
    prev = np.full((17, n, 2), -1, dtype=int)
    for level in range(17):
        # Missing endpoints are permitted, but never extrapolated.
        dp[level] = unary[level] + level*params['missing']
        for jump in (1, 2):
            if level < jump or (jump == 2 and not params['fill']):
                continue
            values = dp[level-jump, :, None] + transitions[jump-1] + (jump-1)*params['fill_cost']
            source = np.argmin(values, axis=0)
            cost = values[source, np.arange(n)] + unary[level]
            take = cost < dp[level]
            dp[level, take] = cost[take]
            prev[level, take, 0] = level-jump
            prev[level, take, 1] = source[take]
    total = dp + np.arange(16, -1, -1)[:, None]*params['missing']
    level, node = np.unravel_index(np.argmin(total), total.shape)
    if total[level, node] >= 17*params['missing']:
        return []
    path = []
    while node >= 0:
        path.append((int(level), int(node)))
        level, node = prev[level, node]
    path.reverse()
    result = []
    for i, (level, node) in enumerate(path):
        index, peak = data['clean'][node]
        if i and level-path[i-1][0] == 2:
            left = result[-1]
            result.append(dict(level=LEVELS[level-1], level_index=level-1, filled_in=True,
                               corners=((np.asarray(left['corners'])+np.asarray(peak['corners']))/2).tolist(),
                               centre=((np.asarray(left['corners']).mean(0)+np.asarray(peak['corners']).mean(0))/2).tolist(),
                               score=0., peak_index=None, bracket_peak_indices=[left['peak_index'], index]))
        result.append(dict(peak, level=LEVELS[level], level_index=level, filled_in=False, peak_index=index))
    return result


def select(peaks, *, model=None):
    """Choose <=17 anatomical outlines; no endpoint fill or new unsupported peak.

    Every output has ``level``, ``level_index``, ``filled_in``, and ``corners``.
    Nonfilled outputs preserve all original peak values, with ``peak_index``
    pointing into the input. Filled outputs name both bracketing peak indices.
    An empty or implausible input can return fewer than 17, including none.
    """
    model = default_model() if model is None else model
    return decode(prepare(peaks, model), model['params'])
