"""One scorer for all methods: pixel quads in TL, TR, BR, BL order.

Matching, mirror tolerance, lower quantiles and Cobb angles preserve trial.py.
No files, datasets, models, thresholds or evaluation cohorts are selected here.
"""
import math
import sys

import numpy as np


def hull(pts):
    pts = sorted(set(map(tuple, pts)))
    if len(pts) < 3:
        return pts
    def cross(o, a, b):
        return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
    lo, up = [], []
    for p in pts:
        while len(lo) >= 2 and cross(lo[-2], lo[-1], p) <= 0:
            lo.pop()
        lo.append(p)
    for p in reversed(pts):
        while len(up) >= 2 and cross(up[-2], up[-1], p) <= 0:
            up.pop()
        up.append(p)
    return lo[:-1] + up[:-1]


def area(p):
    return abs(sum(p[i][0] * p[(i + 1) % len(p)][1] - p[(i + 1) % len(p)][0] * p[i][1]
                   for i in range(len(p)))) / 2 if len(p) >= 3 else 0.0


def clip(subject, clipper):
    out = subject
    for i in range(len(clipper)):
        a, b = clipper[i], clipper[(i + 1) % len(clipper)]
        def side(p):
            return (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])
        src, out = out, []
        for j in range(len(src)):
            p, q = src[j], src[(j + 1) % len(src)]
            dp, dq = side(p), side(q)
            if dp >= 0:
                out.append(p)
            if (dp >= 0) != (dq >= 0):
                t = dp / (dp - dq)
                out.append((p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])))
        if len(out) < 3:
            return []
    return out


def iou(a, b):
    ha, hb = hull(a), hull(b)
    if len(ha) < 3 or len(hb) < 3:
        return 0.0
    inter = area(clip(ha, hb))
    union = area(ha) + area(hb) - inter
    return inter / union if union > 0 else 0.0


def match(placed, truth):
    """Greedy one-to-one IoU >= 0.5; descending (IoU, placed, truth) ties."""
    pairs = sorted(((iou(p, t), a, b) for a, p in enumerate(placed)
                    for b, t in enumerate(truth)), reverse=True)
    used_a, used_b, matched = set(), set(), {}
    for overlap, a, b in pairs:
        if overlap < 0.5:
            break
        if a in used_a or b in used_b:
            continue
        used_a.add(a)
        used_b.add(b)
        matched[a] = b
    return matched


def _quads(values, name):
    arr = np.asarray(values, dtype=np.float64)
    if arr.size == 0:
        arr = np.empty((0, 4, 2), dtype=np.float64)
    if arr.ndim != 3 or arr.shape[1:] != (4, 2) or not np.isfinite(arr).all():
        raise ValueError(f"{name} must be finite N x 4 x 2 quads")
    return arr.tolist()


def _quantile(values, fraction):
    return sorted(values)[int(fraction * (len(values) - 1))] if values else None


def _cobb(quads):
    quads = sorted(quads, key=lambda q: sum(p[1] for p in q))
    if len(quads) < 2:
        return 0.0
    def line(a, b):
        return math.atan2((b[1] - a[1]) * (1 if b[0] >= a[0] else -1), abs(b[0] - a[0]))
    top = [line(q[0], q[1]) for q in quads]
    bot = [line(q[3], q[2]) for q in quads]
    return max(abs(math.degrees(top[i] - bot[j])) for i in range(len(quads)) for j in range(i, len(quads)))


def score(outlines, labels, *, sizes=None):
    """Return aggregate counts, fractions and errors for aligned film lists.

    Default inputs are ORIGINAL pixels. If sizes is given, both inputs must be
    fractions and sizes supplies each original (width, height). Truth is always
    17 anatomical levels in T1..L5 order, not sorted or inferred by this scorer.
    Predictions are sorted by mean corner y, stably on ties. Endpoint/order
    success uses the SAME one-to-one matches as detection; duplicates are false
    outlines. 'All 17 in order' requires exactly 17 predictions, all matched,
    with matched levels 0..16. Empty predictions fail all four sequence tests.
    """
    outlines, labels = list(outlines), list(labels)
    if len(outlines) != len(labels):
        raise ValueError("Outlines and labels must have equal film counts")
    if sizes is not None:
        sizes = list(sizes)
        if len(sizes) != len(labels):
            raise ValueError("Sizes must have equal film count")
    counts = dict(films=len(labels), truth=0, placed=0, found=0, false=0,
                  films_16_or_17=0, all_corners_quarter=0, all_corners_tenth=0,
                  top_is_t1=0, bottom_is_l5=0, exactly_17=0, all_17_in_order=0)
    relative, errors, cobb_errors = [], [], []
    for i, (pred, truth) in enumerate(zip(outlines, labels)):
        pred, truth = _quads(pred, "outlines"), _quads(truth, "labels")
        if len(truth) != 17:
            raise ValueError("Each labelled film must have exactly 17 levels, T1..L5")
        if sizes is not None:
            scale = np.asarray(sizes[i], dtype=np.float64)
            if scale.shape != (2,) or not np.isfinite(scale).all() or (scale <= 0).any():
                raise ValueError("Sizes must be positive (width, height)")
            pred = (np.asarray(pred).reshape(-1, 4, 2) * scale).tolist()
            truth = (np.asarray(truth) * scale).tolist()
        pred = sorted(pred, key=lambda q: sum(p[1] for p in q))
        heights = [(math.dist(q[0], q[3]) + math.dist(q[1], q[2])) / 2 for q in truth]
        if any(h <= 0 or area(hull(q)) <= 0 for h, q in zip(heights, truth)):
            raise ValueError("Degenerate truth vertebra")
        matched = match(pred, truth)
        n = len(matched)
        counts["truth"] += len(truth)
        counts["placed"] += len(pred)
        counts["found"] += n
        counts["false"] += len(pred) - n
        counts["films_16_or_17"] += n >= 16
        counts["top_is_t1"] += bool(pred) and matched.get(0) == 0
        counts["bottom_is_l5"] += bool(pred) and matched.get(len(pred) - 1) == 16
        counts["exactly_17"] += len(pred) == 17
        counts["all_17_in_order"] += len(pred) == 17 and all(matched.get(j) == j for j in range(17))
        for a, b in matched.items():
            same = [math.dist(pred[a][k], truth[b][k]) for k in range(4)]
            flip = [math.dist(pred[a][k], truth[b][[1, 0, 3, 2][k]]) for k in range(4)]
            d = same if sum(same) <= sum(flip) else flip
            errors.extend(d)
            relative.extend(x / heights[b] for x in d)
            counts["all_corners_quarter"] += max(d) <= 0.25 * heights[b]
            counts["all_corners_tenth"] += max(d) <= 0.10 * heights[b]
        cobb_errors.append(abs(_cobb(pred) - _cobb(truth)))
    found, placed, truth = counts["found"], counts["placed"], counts["truth"]
    counts.update(recall=found / max(truth, 1), precision=found / max(placed, 1),
                  f1=2 * found / max(placed + truth, 1),
                  corner_error_median=_quantile(relative, 0.5),
                  corner_error_p90=_quantile(relative, 0.9),
                  corner_error_median_px=_quantile(errors, 0.5),
                  cobb_error_mean_deg=sum(cobb_errors) / len(cobb_errors) if cobb_errors else None,
                  cobb_error_median_deg=_quantile(cobb_errors, 0.5))
    for key in ("all_corners_quarter", "all_corners_tenth"):
        counts[key + "_share"] = counts[key] / max(found, 1)
    for key in ("films_16_or_17", "top_is_t1", "bottom_is_l5", "exactly_17", "all_17_in_order"):
        counts[key + "_share"] = counts[key] / max(counts["films"], 1)
    return counts


def print_table(result, *, title="Scores", file=None):
    """Print every aggregate metric; fractions use their explicit denominator."""
    file = sys.stdout if file is None else file
    def share(key, denominator):
        value, total = result[key], result[denominator]
        return f"{value}/{total} ({value / max(total, 1):.1%})"
    def number(key, digits=4):
        value = result[key]
        return "undefined" if value is None else f"{value:.{digits}f}"
    rows = [
        ("Films", result["films"]), ("Labelled vertebrae", result["truth"]),
        ("Outlines placed", result["placed"]), ("Vertebrae found (IoU >= 0.5)", share("found", "truth")),
        ("False outlines", result["false"]), ("Precision", f'{result["precision"]:.1%}'),
        ("Recall", f'{result["recall"]:.1%}'), ("F1", f'{result["f1"]:.1%}'),
        ("Films with 16 or 17 found", share("films_16_or_17", "films")),
        ("Corner error / height, median", number("corner_error_median")),
        ("Corner error / height, nine in ten", number("corner_error_p90")),
        ("Corner error, median pixels", number("corner_error_median_px", 1)),
        ("All four corners within quarter height", share("all_corners_quarter", "found")),
        ("All four corners within tenth height", share("all_corners_tenth", "found")),
        ("Cobb error, mean degrees", number("cobb_error_mean_deg", 1)),
        ("Cobb error, median degrees", number("cobb_error_median_deg", 1)),
        ("Top outline is T1; nothing above", share("top_is_t1", "films")),
        ("Bottom outline is L5; nothing below", share("bottom_is_l5", "films")),
        ("Exactly 17 outlines", share("exactly_17", "films")),
        ("All 17 matched in anatomical order", share("all_17_in_order", "films")),
    ]
    print(title, file=file)
    print("| Measure | Value |\n|---|---:|", file=file)
    for label, value in rows:
        print(f"| {label} | {value} |", file=file)
