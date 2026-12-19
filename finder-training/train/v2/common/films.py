"""Read-only film access; corner order everywhere is TL, TR, BR, BL.

The CSV's TL, TR, BL, BR order is converted once here. Pixel coordinates
refer to the original film, even when the returned image is resized.
"""
from dataclasses import dataclass
import csv
import hashlib
import json
from pathlib import Path
import re

import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
TRAIN = HERE.parents[1]
BASE = TRAIN.parent / "real-films/aasce-2019/boostnet_labeldata"
HELD_BACK = TRAIN.parent / "real-films/aasce-2019/test"
SPLIT_PATH = HERE / "split.json"
CORNER_ORDER = ("TL", "TR", "BR", "BL")
LEVELS = tuple([f"T{i}" for i in range(1, 13)] + [f"L{i}" for i in range(1, 6)])
SALT = "spine-v2-common-v1:"
PATIENT_RE = re.compile(r"sunhl-1th-\d+-\w+-\d+-(\d+) [A-Z]", re.IGNORECASE)
LEGACY_PATIENT_RE = re.compile(r"sunhl-1th-\d+-\w+-\d+-(\d+) [A-Z]")


def patient_id(name):
    """Patient number, independent of date/visit and capitalization."""
    m = PATIENT_RE.match(name)
    return str(int(m.group(1))) if m else None


def legacy_patient_id(name):
    """The case-sensitive parser used by trial.py's published test subset."""
    m = LEGACY_PATIENT_RE.match(name)
    return m.group(1) if m else None


def sha256(path):
    h = hashlib.sha256()
    with Path(path).open("rb") as f:
        for block in iter(lambda: f.read(1024 * 1024), b""):
            h.update(block)
    return h.hexdigest()


def _names(source):
    with (BASE / "labels" / source / "filenames.csv").open(newline="") as f:
        names = [r[0] for r in csv.reader(f)]
    if len(names) != len(set(names)):
        raise ValueError(f"Duplicate names in {source}")
    if any(Path(n).name != n for n in names):
        raise ValueError("Film names must be basenames")
    return names


def build_split():
    """Read filenames only. A patient's hash bucket is stable as data grows."""
    training, test = _names("training"), _names("test")
    known = {patient_id(n) for n in training} - {None}
    judge_patients = {
        p for p in known
        if int(hashlib.sha256((SALT + p).encode("utf-8")).hexdigest(), 16) % 4 == 0
    }
    learn = [n for n in training if patient_id(n) not in judge_patients]
    judge = [n for n in training if patient_id(n) in judge_patients]
    # Reproduce the published 112-film cohort, without silently claiming that
    # the legacy parser's lowercase exclusion has an unknown patient number.
    legacy_known = {legacy_patient_id(n) for n in training} - {None}
    unseen = [n for n in test if legacy_patient_id(n) is not None
              and legacy_patient_id(n) not in legacy_known]
    additional = [n for n in test if patient_id(n) is not None
                  and patient_id(n) not in known and n not in unseen]
    heldback = sorted(p.name for p in HELD_BACK.iterdir() if p.suffix.lower() == ".jpg")
    parts = dict(learn=learn, judge=judge, test=test, test_unseen=unseen, heldback=heldback)
    if (len(training), len(test), len(unseen), len(heldback)) != (481, 128, 112, 98):
        raise ValueError("Unexpected dataset inventory; do not silently change the frozen split")
    return dict(
        schema_version=1,
        assignment={"hash": "SHA-256", "salt": SALT,
                    "rule": "int(sha256(salt + patient_number).hexdigest(), 16) % 4 == 0 -> judge; else learn",
                    "unnumbered": "learn", "order": "source filename CSV order"},
        counts={k: len(v) for k, v in parts.items()},
        patients={"learn": sorted(known - judge_patients, key=int),
                  "judge": sorted(judge_patients, key=int)},
        anonymous_training_films=sum(patient_id(n) is None for n in training),
        test_unseen_definition="Legacy trial.py case-sensitive patient parser; exactly the published 112-film cohort.",
        additional_unseen_by_case_insensitive_parser=additional,
        test_seen_in_training=[n for n in test if patient_id(n) in known],
        source_filename_sha256={p: sha256(BASE / "labels" / p / "filenames.csv")
                                for p in ("training", "test")},
        caveat="V1 already used these training films; judge is independent of new fitting, not of v1 training.",
        **parts,
    )


def write_split():
    """Create once; an existing, different split is an error, never overwritten."""
    manifest = build_split()
    if SPLIT_PATH.exists():
        if json.loads(SPLIT_PATH.read_text()) != manifest:
            raise ValueError("Existing split differs; refusing to change it")
    else:
        with SPLIT_PATH.open("x") as f:
            json.dump(manifest, f, indent=2)
            f.write("\n")
    return manifest


def load_split():
    return json.loads(SPLIT_PATH.read_text())


@dataclass(frozen=True)
class FilmRef:
    name: str
    part: str
    source: str
    index: int
    patient: str | None

    @property
    def path(self):
        return (HELD_BACK if self.source == "heldback" else BASE / "data" / self.source) / self.name


@dataclass
class Film:
    ref: FilmRef
    image: np.ndarray  # H x W float32 grayscale, in [0, 1]
    size: tuple[int, int]  # ORIGINAL (width, height)
    fractions: np.ndarray | None  # 17 x 4 x 2, TL TR BR BL
    pixels: np.ndarray | None  # same labels in ORIGINAL pixels, float64


def get_films(part="learn"):
    """Return metadata only. No image or landmark file is opened."""
    split = load_split()
    if part not in ("learn", "judge", "test", "test_unseen", "heldback"):
        raise ValueError(f"Unknown part: {part}")
    source = "training" if part in ("learn", "judge") else "test" if part != "heldback" else "heldback"
    names = split["heldback"] if source == "heldback" else _names(source)
    if source != "heldback" and sha256(BASE / "labels" / source / "filenames.csv") != split["source_filename_sha256"][source]:
        raise ValueError("Filename CSV changed since split was frozen")
    indices = {n: i for i, n in enumerate(names)}
    return [FilmRef(n, part, source, indices[n], patient_id(n)) for n in split[part]]


def _authorize(ref, allow_evaluation):
    if ref.source not in ("training", "test", "heldback") or Path(ref.name).name != ref.name:
        raise ValueError("Invalid film reference")
    if ref.source != "training" and not allow_evaluation:
        raise PermissionError("Evaluation films are sealed by default; only selfcheck.py is authorized to read test_unseen here")


def _label_rows(refs, allow_evaluation=False):
    """Parse only requested rows; never retain another part's labels."""
    refs = list(refs)
    result = {}
    for ref in refs:
        _authorize(ref, allow_evaluation)
        if ref.source == "heldback":
            raise ValueError("Held-back crop transform is unknown: its 384x704 labels cannot be mapped to full films")
    for source in sorted({r.source for r in refs}):
        wanted = {r.index: r.name for r in refs if r.source == source}
        names = _names(source)
        if any(i < 0 or i >= len(names) or names[i] != name for i, name in wanted.items()):
            raise ValueError("Film reference does not match filename CSV")
        with (BASE / "labels" / source / "landmarks.csv").open(newline="") as f:
            for i, row in enumerate(csv.reader(f)):
                if i not in wanted:
                    continue
                values = np.asarray(row, dtype=np.float32)
                if values.shape != (136,) or not np.isfinite(values).all():
                    raise ValueError(f"Invalid landmarks for {wanted[i]}")
                points = np.stack([values[:68], values[68:]], axis=1).reshape(17, 4, 2)
                result[(source, wanted[i])] = points[:, [0, 1, 3, 2]].copy()
    if len(result) != len({(r.source, r.name) for r in refs}):
        raise ValueError("Missing label rows")
    return result


def read_labels(refs, *, allow_evaluation=False):
    """Labels in fractions, aligned to refs, without reading images."""
    refs = list(refs)
    rows = _label_rows(refs, allow_evaluation)
    return [rows[(r.source, r.name)].copy() for r in refs]


def iter_films(part_or_refs="learn", *, size=None, labels=True, allow_evaluation=False):
    """Stream films. size is optional (width, height), e.g. (384, 768).

    All labels use the original film frame. For resized pixels use
    film.fractions * size. Held-back images require explicit evaluation access
    and labels=False: the missing crop transform is never guessed.
    """
    refs = get_films(part_or_refs) if isinstance(part_or_refs, str) else list(part_or_refs)
    for ref in refs:
        _authorize(ref, allow_evaluation)
    rows = _label_rows(refs, allow_evaluation) if labels else {}
    for ref in refs:
        with Image.open(ref.path) as src:
            original_size = src.size
            im = src.convert("L")
            if size is not None:
                im = im.resize(size, Image.Resampling.BILINEAR)
            image = np.asarray(im, dtype=np.float32) / 255.0
        fractions = rows.get((ref.source, ref.name))
        pixels = None if fractions is None else fractions.astype(np.float64) * original_size
        yield Film(ref, image, original_size, fractions, pixels)


def load_film(ref, **kwargs):
    return next(iter_films([ref], **kwargs))


if __name__ == "__main__":
    print(json.dumps(write_split()["counts"], sort_keys=True))
