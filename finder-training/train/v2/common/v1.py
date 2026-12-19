"""Frozen version-1 inference and resumable, prediction-only training caches."""
import argparse
from functools import lru_cache
import importlib.util
import json
import os
from pathlib import Path
import sys
import time

# Set these before importing NumPy/torch; public entry points also cap torch.
for _key in ("OMP_NUM_THREADS", "OPENBLAS_NUM_THREADS", "VECLIB_MAXIMUM_THREADS", "MKL_NUM_THREADS"):
    os.environ[_key] = "3"

import numpy as np
import torch
import torch.nn.functional as F

if __package__:
    from . import films, scoring
else:
    import films
    import scoring

HERE = Path(__file__).resolve().parent
CHECKPOINT = films.TRAIN / "runs/trial-1/best.pt"
H, W, STRIDE = 768, 384, 4
HO, WO = H // STRIDE, W // STRIDE
LOW_SCORE = 0.05
CACHE_VERSION = 1


def configure(threads=3):
    if not 1 <= threads <= 3:
        raise ValueError("Use one to three CPU threads on the shared machine")
    torch.set_num_threads(threads)
    if torch.get_num_interop_threads() > 3:
        try:
            torch.set_num_interop_threads(1)
        except RuntimeError as exc:
            raise RuntimeError("Configure v1 before starting other torch parallel work") from exc


@lru_cache(maxsize=1)
def reference_module():
    """Use the actual original Net; suppress bytecode writes outside common/."""
    spec = importlib.util.spec_from_file_location("_spine_original_trial", films.TRAIN / "trial.py")
    module = importlib.util.module_from_spec(spec)
    previous = sys.dont_write_bytecode
    try:
        sys.dont_write_bytecode = True
        spec.loader.exec_module(module)
    finally:
        sys.dont_write_bytecode = previous
    return module


def load_model(*, device="cpu", threads=3):
    configure(threads)
    if device == "auto":
        device = "mps" if torch.backends.mps.is_available() else "cpu"
    if device not in ("cpu", "mps"):
        raise ValueError("device must be cpu, mps or auto")
    checkpoint = torch.load(CHECKPOINT, map_location="cpu", weights_only=True)
    if set(checkpoint) != {"net", "thr", "epoch"}:
        raise ValueError("Unexpected original checkpoint structure")
    threshold = float(checkpoint["thr"])
    if not LOW_SCORE <= threshold <= 1:
        raise ValueError("Original threshold is outside the supported range")
    net = reference_module().Net()
    net.load_state_dict(checkpoint["net"], strict=True)
    net.to(device).eval()
    return net, {"threshold": threshold, "epoch": int(checkpoint["epoch"]), "device": device}


def _candidate(corners, sub, b, index, score):
    cy, cx = divmod(index, WO)
    cell = torch.tensor([cx, cy], dtype=torch.float32)
    offset = sub[b, :, cy, cx]
    scale = torch.tensor([WO, HO], dtype=torch.float32)
    centre = (cell + offset) / scale
    # Preserve trial.py's addition order, float32 rounding and corner swap.
    q = ((corners[b, :, cy, cx].reshape(4, 2) + cell + offset) / scale).tolist()
    return {"score": float(score), "centre": centre.tolist(),
            "corners": [q[0], q[1], q[3], q[2]], "cell": [cx, cy]}


def decode_outputs(out, threshold):
    """Every 3x3 local maximum >= .05, plus the unchanged v1 top-30/NMS path.

    Both paths use fractions and TL TR BR BL. Raw peaks have NO top-k cap and
    NO polygon suppression. Baseline outlines use the checkpoint threshold,
    top-30 cap BEFORE suppression, and greedy IoU >= .5 suppression.
    """
    logit, corners, sub = (t.detach().cpu() for t in out)
    if logit.shape[1:] != (1, HO, WO) or corners.shape != (len(logit), 8, HO, WO) or sub.shape != (len(logit), 2, HO, WO):
        raise ValueError("Unexpected v1 output shapes")
    if not all(torch.isfinite(t).all().item() for t in (logit, corners, sub)):
        raise ValueError("Nonfinite model outputs")
    p = torch.sigmoid(logit)
    peak = (p == F.max_pool2d(p, 3, 1, 1)).float() * p
    results = []
    for b in range(len(p)):
        flat = peak[b, 0].flatten()
        indices = torch.nonzero(flat >= LOW_SCORE, as_tuple=False).flatten().tolist()
        indices.sort(key=lambda i: (-float(flat[i]), i))
        candidates = {i: _candidate(corners, sub, b, i, flat[i]) for i in indices}
        scores, top = flat.topk(30)
        outlines = []
        for s, index in zip(scores.tolist(), top.tolist()):
            if s < threshold:
                break
            item = candidates.get(index)
            if item is None:
                item = _candidate(corners, sub, b, index, s)
            if all(scoring.iou(item["corners"], old["corners"]) < 0.5 for old in outlines):
                outlines.append(item)
        results.append({"peaks": list(candidates.values()), "outlines": outlines})
    return results


def iter_predictions(refs, *, device="cpu", batch_size=2, threads=3,
                     allow_evaluation=False, model=None):
    """Stream predictions in input order, loading images without any labels."""
    refs = list(refs)
    if not isinstance(batch_size, int) or not 1 <= batch_size <= 16:
        raise ValueError("batch_size must be 1..16")
    for ref in refs:
        films._authorize(ref, allow_evaluation)
    net, info = load_model(device=device, threads=threads) if model is None else model
    configure(threads)
    for start in range(0, len(refs), batch_size):
        batch = list(films.iter_films(refs[start:start + batch_size], size=(W, H),
                                     labels=False, allow_evaluation=allow_evaluation))
        images = torch.from_numpy(np.stack([f.image for f in batch]))[:, None]
        with torch.inference_mode():
            out = net(images.to(info["device"]) - 0.5)
            decoded = decode_outputs(out, info["threshold"])
        for film, result in zip(batch, decoded):
            yield {"name": film.ref.name, "source": film.ref.source,
                   "size": list(film.size), "threshold": info["threshold"], **result}


def predict(refs, **kwargs):
    """Run v1 on any ordered list of FilmRefs; evaluation access is explicit."""
    return list(iter_predictions(refs, **kwargs))


def _provenance(part):
    if part not in ("learn", "judge"):
        raise ValueError("Only learn and judge predictions may be cached here")
    return {"schema_version": CACHE_VERSION, "part": part,
            "checkpoint_sha256": films.sha256(CHECKPOINT),
            "trial_sha256": films.sha256(films.TRAIN / "trial.py"),
            "split_sha256": films.sha256(films.SPLIT_PATH),
            "implementation_sha256": {name: films.sha256(HERE / name)
                                      for name in ("films.py", "scoring.py", "v1.py")},
            "image_size": [W, H], "corner_order": list(films.CORNER_ORDER),
            "coordinates": "fractions of original width and height",
            "low_score": LOW_SCORE, "baseline_topk": 30, "baseline_nms_iou": 0.5,
            "torch_version": str(torch.__version__)}


def save_json(path, data):
    """Atomic writes only below this worker's common/ directory."""
    path = Path(path).resolve()
    if not path.is_relative_to(HERE):
        raise ValueError("Output must stay under v2/common/")
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_name(path.name + f".{os.getpid()}.tmp")
    try:
        with temporary.open("w") as f:
            json.dump(data, f, allow_nan=False, separators=(",", ":"))
            f.write("\n")
        temporary.replace(path)
    finally:
        if temporary.exists():
            temporary.unlink()


def _cache_path(part):
    if part not in ("learn", "judge"):
        raise ValueError("Only learn and judge have caches")
    return HERE / "cache" / (part + ".json")


def _read_cache(part, *, require_complete):
    path = _cache_path(part)
    payload = json.loads(path.read_text())
    if payload["provenance"] != _provenance(part):
        raise ValueError(f"Stale cache: {path}; explicitly rebuild it with --refresh")
    names = [r.name for r in films.get_films(part)]
    actual = [r["name"] for r in payload["predictions"]]
    if actual != names[:len(actual)]:
        raise ValueError("Cache records do not match split order")
    if payload["complete"] != (len(actual) == len(names)):
        raise ValueError("Cache completion flag is inconsistent")
    if require_complete and not payload["complete"]:
        raise ValueError(f"Incomplete {part} cache; resume the cache command")
    return payload


def load_cache(part):
    """Read a complete, provenance-checked list of prediction dictionaries."""
    return _read_cache(part, require_complete=True)["predictions"]


def cache_part(part, *, device="cpu", batch_size=2, threads=3, max_new_films=None, refresh=False):
    """Resume a prefix cache; commit after each batch. No labels are cached."""
    if max_new_films is not None and max_new_films < 1:
        raise ValueError("max_new_films must be positive")
    refs = films.get_films(part)
    path = _cache_path(part)
    if path.exists() and not refresh:
        payload = _read_cache(part, require_complete=False)
    else:
        payload = {"provenance": _provenance(part), "complete": False, "runs": [], "predictions": []}
    start = len(payload["predictions"])
    end = len(refs) if max_new_films is None else min(len(refs), start + max_new_films)
    if start == end:
        print(f"{part}: {start}/{len(refs)} already cached", flush=True)
        return payload
    model = load_model(device=device, threads=threads)
    payload["runs"].append({"device": model[1]["device"], "batch_size": batch_size,
                            "threads": threads, "start": start, "end": end})
    t0 = time.monotonic()
    for result in iter_predictions(refs[start:end], batch_size=batch_size, threads=threads, model=model):
        payload["predictions"].append(result)
        n = len(payload["predictions"])
        if (n - start) % batch_size == 0 or n == end:
            payload["complete"] = n == len(refs)
            save_json(path, payload)
        if (n - start) % 24 == 0 or n == end:
            print(f"{part}: {n}/{len(refs)} cached ({time.monotonic() - t0:.1f}s)", flush=True)
    return payload


def judge_scores():
    """Score fixed baseline outlines on judge; never select a threshold."""
    refs = films.get_films("judge")
    predictions = load_cache("judge")
    labels = films.read_labels(refs)
    result = scoring.score([[item["corners"] for item in p["outlines"]] for p in predictions],
                           labels, sizes=[p["size"] for p in predictions])
    save_json(HERE / "judge_scores.json", {"provenance": _provenance("judge"),
                                          "threshold": predictions[0]["threshold"], "scores": result})
    scoring.print_table(result, title="Version 1 — judge (original threshold 0.5)")
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("command", choices=("cache", "score-judge", "prepare"))
    parser.add_argument("--part", choices=("learn", "judge", "both"), default="both")
    parser.add_argument("--device", choices=("cpu", "mps", "auto"), default="cpu")
    parser.add_argument("--batch-size", type=int, default=2)
    parser.add_argument("--threads", type=int, default=3)
    parser.add_argument("--max-new-films", type=int)
    parser.add_argument("--refresh", action="store_true")
    args = parser.parse_args()
    configure(args.threads)
    if args.command in ("cache", "prepare"):
        films.write_split()
        for part in (("learn", "judge") if args.part == "both" or args.command == "prepare" else (args.part,)):
            cache_part(part, device=args.device, batch_size=args.batch_size, threads=args.threads,
                       max_new_films=args.max_new_films, refresh=args.refresh)
    if args.command == "score-judge" or (args.command == "prepare" and args.max_new_films is None):
        judge_scores()


if __name__ == "__main__":
    main()
