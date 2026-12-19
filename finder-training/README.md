# finder-training

The code that trained the front finder, as it ran. It is kept so the
numbers in `engine/trained-finder/weights/` can be traced back to the
code that made them. The films, their labels and the checkpoints are
not here, so nothing in this folder runs until you add them. No build
runs it, and the app and the engine never import it.

`train/` keeps the run's own layout. `trial.py` trained the main
network; `v2/` holds the stages built on it and the frozen pipeline.
The commands in the steps below run from `finder-training/train`.

## What is byte for byte as frozen

Before its single final test, the run froze its pipeline: it wrote down
the SHA-256 of every file the pipeline depends on. These eleven are
copied here unchanged, and each still has the SHA-256 it had then:

| File, under `train/v2/` | SHA-256 when the run was frozen |
|---|---|
| `final/evaluate.py` | `d5df317bbb3ac43f35c478f7e9aa66161a7ec9a2c061900453d13db5f49ac69e` |
| `final/predict.py` | `e9b001004cddcde95a2cce319008f547e743f218df0126aebb704642b8904c17` |
| `chain/select.py` | `0b67320b71d45c38d627549bc87a5754102526f4f72b745b9795ff7cbf368467` |
| `chain/model.json` | `f062790abba7093f6f947dbfb6bea63ebb741ee3918cf7d4021a1908fbd8518f` |
| `corners/refine.py` | `a3ab9dbb77ae2078e71609427d6cff2cb49216d10b5429b7c65e695f9ac67b24` |
| `corners/dense.py` | `1a9914be1cb3568c4b2563cc38d7523f39dcef2c7931fdd997316bf0b76b832b` |
| `fulllength/frame.py` | `647c10810c26908a54edd1786b45ea726b4b31f0044c13b2c94df026259d3503` |
| `fulllength/parameters.json` | `629a4c4e0fc2ab434ecd83d25c55eb1413e745b3a09499ff34819935d60dfcb9` |
| `common/v1.py` | `87adaa224396987b4789d9be0f38d19a19b8a0167a7c8f92e6eeb2474280dc36` |
| `common/films.py` | `992f89eafc519f0cc3182d58671a5e1c5142dfd10cbc708ce03ccf9235bfc32f` |
| `common/scoring.py` | `1da58a33353e0c4d15b20af85c3bb907c0d26c6855cc2cb3a9c3241f2b89cae0` |

To check them, from `finder-training/train/v2`:

```sh
shasum -a 256 final/evaluate.py final/predict.py chain/select.py chain/model.json corners/refine.py corners/dense.py fulllength/frame.py fulllength/parameters.json common/v1.py common/films.py common/scoring.py
```

`chain/model.json` and `fulllength/parameters.json` are also, byte for
byte, the engine's `chain-priors.json` and `framing.json`.

The same record held three files that are not here: the two
checkpoints, whose SHA-256 are in
`engine/trained-finder/weights/finder-weights.json` under `packedFrom`,
and the split, whose SHA-256 is also in `chain/model.json` as
`split_sha256`.

Four more files are copied unchanged but were not in that record:
`chain/experiment.py`, `chain/endpoints.py`, `corners/choose_model.py`
and `fulllength/experiment.py`.

## What was edited to publish it

Four lines in three files, none of them frozen. Nothing else was
changed.

- `train/trial.py`, line 4. Its header said it would never be
  committed. The line now begins
  `# A trial: can a small network trained on 481 labelled front films find`.
- `train/trial.py`, line 14. `ROOT` was the full path of a folder on the
  machine the run used. It is now worked out from where `trial.py` is,
  so it is the `finder-training` folder and `BASE` still finds the
  films:
  `ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))   # the finder-training folder`
- `train/v2/common/__init__.py`, line 1. The docstring named the folder
  on the run's machine. It now reads
  `"""Shared vertebra experiments. Imports perform no data reads."""`
- `train/v2/corners/train.py`, line 3. The docstring said to run it from
  that folder, with that folder's Python. It now reads
  `Run from finder-training/train: python -B v2/corners/train.py train`

`v1.py` writes the SHA-256 of `trial.py` into its caches, and
`corners/train.py` writes its own into each corner run's
`protocol.json`. After these edits, a new run records different ones
for these two files.

## What is not here, and why

- **The films and their labels.** They are real X-rays, and no real
  film goes into this repository. Where to get them is below.
- **The split**, the list of which film went into which part. It names
  films. `v2/common/films.py` builds it again from the dataset by a
  fixed rule.
- **The checkpoints.** Their SHA-256 are in
  `engine/trained-finder/weights/finder-weights.json`.
- **What the scripts wrote**: caches, scores, results for each film,
  logs and pictures. Many of them name films. `.gitignore` keeps them
  out of git if you run the code here.
- **Experiments that did not ship**, such as a learned head for the two
  ends of the chain. `chain/endpoints.py` is here only because
  `chain/select.py` imports it when `model.json` names an endpoint
  file. The shipped `model.json` does not, so it never runs.
- **The scripts that wrote the run's reports**, and its self-checks.
- **The separate re-score**: the second reading and scoring of the
  test films, with its own code.
- **The side finder's training code.** This folder is the front
  finder's alone.

## What you need

- Python 3.12.12 with torch 2.15.0, NumPy 2.5.4 and Pillow 13.0.0
  (`requirements.txt`). These are the versions the run used. Others
  are not checked.
- The films: SpineWeb Dataset 16, as released for the
  [AASCE 2019 challenge](https://aasce19.grand-challenge.org/). The
  code reads two folders of
  [this public mirror](https://github.com/zlinzju/ke30_u7_AASCE2019):
  `boostnet_labeldata/`, the 481 training and 128 test films with their
  labels, and `test/`, 98 more films without labels. Clone it so that
  they sit at `finder-training/real-films/aasce-2019/boostnet_labeldata/`
  and `finder-training/real-films/aasce-2019/test/`. `.gitignore` keeps
  `real-films/` out of git. `v2/common/films.py` stops unless it counts
  exactly the run's films.
- For step 6, the `mps` device: torch's way to Apple's GPU.
  `v2/final/evaluate.py` asks for it by name, so as written that step
  runs only on a Mac that has it. The other scripts use it when they
  find it and the CPU when not. The run used it.

The films' source asks that any publication resulting from any use of
the films cite:

> Wu, H., Bailey, C., Rasoulinejad, P., and Li, S. (2017). Automatic
> landmark estimation for adolescent idiopathic scoliosis assessment
> using BoostNet. Medical Image Computing and Computer Assisted
> Intervention (MICCAI 2017), pages 127 to 135.
> https://doi.org/10.1007/978-3-319-66182-7_15

What the films' pages say about their use is in
`engine/trained-finder/weights/README.md`.

## The run's own names

- **v1**: the main network on its own, as `trial.py` trained it.
  `v2/common/v1.py` runs it.
- **v2**: the whole pipeline, v1 with frame, chain and corners around
  it (`v2/final/predict.py`).
- **learn** and **judge**: the two parts of the 481 training films used
  for the stages after v1. A fixed hash of each child's number puts
  about one child in four, with all of that child's films, in judge:
  373 films from 174 children in learn, 108 from 46 other children in
  judge. Every stage is fitted and tuned on learn, then scored on
  judge. v1 had already trained on most judge films, so judge judges
  the later stages, not the network.
- **test** and **test_unseen**: the release's 128 test films, and the
  112 of them from children with no film among the 481.
- **heldback**: the 98 films of the mirror's `test/` folder. Not the 48
  training films `trial.py` holds back to choose its checkpoint.
- **frame** (`v2/fulllength/`): when the spine looks small on the film,
  as on a full-length film, crop to it and run v1 again on the crop.
- **chain** (`v2/chain/`): from v1's peaks, pick at most 17 outlines,
  one for each level from T1 to L5, in order, using priors fitted on
  learn.
- **corners** (`v2/corners/`): a second small network that moves each
  outline's four corners, reading a patch cut from the full-size film.

## The steps, in order

Each step writes beside its own code. The flags are those of each
script's own argument parser.

### 1. Train the main network

```sh
python -B trial.py train
```

The defaults are the run's: 120 passes over the films, 8 at a time, a
learning rate peaking at 0.002, a look at the held-back films every 5
passes, and the output in `runs/trial-1`. It reads all 481 training
films and holds back 48, chosen with a fixed seed. It keeps the
checkpoint, with its score threshold, that scored the highest F1 on
those 48; F1 weighs vertebrae found against vertebrae missed and
outlines that match nothing. It writes `runs/trial-1/best.pt` and
`runs/trial-1/log.txt`. `--out` is relative to the folder you run it
from, and step 2 reads `train/runs/trial-1/best.pt`, so run it from
`finder-training/train`.

`trial.py` also has a `test` command, which no later step needs:

```sh
python -B trial.py test
```

It scores `runs/trial-1` on the 128 test films beside the hand-built
finder, and writes `runs/trial-1/test.json`. It needs the hand-built
finder's answers, which are not in the repository:
`finder-training/preview/audit/pass-<i>.json`, one file for each test
film, where `<i>` counts from 0 in the order of
`boostnet_labeldata/labels/test/filenames.csv`. Each holds what the
engine's command line printed for `pass front=<film>`, with the engine
as it was then. A separate helper wrote them; it is not here either.

### 2. Build the split and the caches

```sh
python -B v2/common/films.py
python -B v2/common/v1.py prepare --device auto --batch-size 2 --threads 3
```

`films.py` writes `v2/common/split.json`. It reads the two
`filenames.csv` lists and the names of the files in `test/`, not the
films. It will not overwrite a different split.

`prepare` writes the split too, if it is missing. It then runs v1, from
`runs/trial-1/best.pt`, on every learn and judge film, caches the peaks
and outlines in `v2/common/cache/learn.json` and `cache/judge.json`,
and scores judge into `v2/common/judge_scores.json`. `--batch-size 2`
and `--threads 3` are the defaults, and `--threads` must be 1 to 3;
`--device` defaults to `cpu`. It carries on an unfinished cache, and
refuses a cache made with other code, another checkpoint or another
split unless given `--refresh`.

Steps 3, 4 and 5 build on step 2 and do not read one another's output,
so their order among themselves does not matter.

### 3. Fit the chain priors

```sh
python -B v2/chain/experiment.py tune
python -B v2/chain/experiment.py evaluate --part learn
python -B v2/chain/experiment.py evaluate --part judge
```

`tune` uses learn alone. It fits the priors to learn's labels, then
tries the chain's weights on learn's cached peaks, keeping each change
that raises a fixed score of vertebrae found, outlines that match
nothing and whole chains in order. It writes `v2/chain/model.json`,
replacing the one here, with `tuning.json` and `learn_overlaps.npz`.

`evaluate` writes `learn_scores.json` and `learn_predictions.json`, or
the judge ones. In the run, the experiment with a learned head for the
chain's two ends ran between `tune` and the first `evaluate`. It is not
here, and it left `model.json` as `tune` wrote it.

### 4. Train the corner network and choose it

```sh
python -B v2/corners/train.py train --architecture regressor --epochs 40 --device auto --batch-size 64
python -B v2/corners/train.py train --architecture dense --epochs 40 --device auto --batch-size 64
python -B v2/corners/choose_model.py
python -B v2/corners/train.py evaluate --device auto --batch-size 64
```

Both kinds of corner network are trained, because `choose_model.py`
compares them; the dense one shipped. Training reads learn alone and
sets aside the films of about one child in five, by a fixed hash, to
tune on. Each run writes `v2/corners/run/` or `v2/corners/run_dense/`:
the candidate checkpoint, its record and its history. If some blend
passes its checks on the tuning films, it also writes
`v2/corners/best.pt` (regressor) or `best_dense.pt` (dense). The flags
shown are the defaults except `--architecture regressor`, and the seed
is 20261112.

`choose_model.py` takes no flags and uses learn alone. For each kind it
finds the largest blend, the share of the network's move that is kept,
at which no learn vertebra found before is lost or matched to another,
and halves it. It keeps the kind with the smaller median corner error
on the tuning films. It writes `v2/corners/best.pt`, now carrying its
kind and blend, and `selection.json`.

`evaluate` scores that `best.pt` on judge and writes
`judge_result.json`, which step 6 checks against. It exits with an
error if a judge vertebra found before is lost or matched to another,
or if the CPU and the device differ by more than 0.05 pixels.

The run trained the regressor with an earlier `train.py` that knew only
that kind. Read side by side, the two differ only in the lines that
choose between the kinds. This was not checked by running it again.

### 5. Choose the framing settings

```sh
python -B v2/fulllength/experiment.py tune
python -B v2/fulllength/experiment.py judge
```

The training films are cropped to the spine, so `tune` makes films that
look full-length: 48 evenly spaced learn films, each shrunk to 0.45 and
0.60 of its size on a plain canvas. It tries three proposal thresholds
by three margins and keeps the pair with the highest F1 on those films.
It starts from the
`parameters.json` here and keeps its `xmargin`; the rest it works out
from learn's cache. It writes `v2/fulllength/parameters.json`,
replacing the one here, with `tuning.json` and
`learn_synthetic_first.json`.

`judge` writes `cropped_judge.json`, `judge_scores.json` and, for judge
films shrunk to 0.45, 0.6 and 0.75, `judge_synthetic_<scale>_first.json`
and `judge_synthetic_<scale>_framed.json`. Step 6 reads the `_first`
files and `judge_scores.json`. It stops with an error if framing
changes any score on the judge films as they are, already cropped to
the spine.

`--device` defaults to `auto`. A third command, `real`, looks at the 98
heldback films without labels. It needs `real_baseline.json`, which a
probe script that is not here wrote, and nothing later reads what it
writes.

### 6. Judge, freeze and the single test

```sh
cp runs/trial-1/best.pt v2/final/best.pt
cp v2/corners/best.pt v2/final/corners.pt
python -B v2/final/evaluate.py judge
python -B v2/final/evaluate.py synthetic_judge
python -B v2/final/evaluate.py freeze
python -B v2/final/evaluate.py test
```

No script copies the two checkpoints into `v2/final/`. In the run they
were exact copies, with the same SHA-256.

- `judge` runs v1, then each stage alone and all together, on judge. It
  writes `judge_predictions.json`, `judge_scores.json` and
  `judge_per_film.json`. It stops unless v1's and the chain's counts
  equal the run's, which are written in the code, and the corners match
  step 4's `judge_result.json`.
- `synthetic_judge` does the same on judge films shrunk to 0.45, 0.6
  and 0.75, and checks the framing counts against step 5. It writes
  `synthetic_<scale>_predictions.json` and `synthetic_scores.json`.
- `freeze` writes `freeze.json`: the SHA-256 of fourteen files, which
  are the code and settings in the table above, both checkpoints and
  the split. It will not overwrite one.
- `test` runs once. It stops unless every file still has its frozen
  SHA-256. It writes `test_started.json` before anything else, and will
  not start while that file exists, so a test that stops partway cannot
  run again until you remove it by hand. On the 128 test films it runs
  v1 and v2 and reads the hand-built finder's saved answers. On the 62
  heldback films whose labels were trusted it runs all three. Then it
  scores them. The figures for 112 films in
  `engine/trained-finder/README.md` are its `test_unseen112` part.

`test` needs four things that are not in the repository, so as it
stands it cannot run from this folder:

- the hand-built finder's answers on the test films,
  `finder-training/preview/audit/pass-<i>.json`, as for `trial.py test`;
- a build of the engine's command line as it was then, at
  `finder-training/preview/spine-after`, which it runs on each heldback
  film as `spine-after pass front=<film>`;
- `v2/crops98/crops.json`, made by other scripts and by eye. For each
  heldback film it holds where a separate set of labels, drawn on a
  cropped copy, falls on the full film, and whether that placing was
  trusted. It names films;
- that separate set of labels, at
  `finder-training/real-films/aasce-2019-98-labels/files/`, one
  `<film>_corner.pts` file for each film. Where they came from is not
  recorded in this code.

## How it joins `finder-prep/`

With the two checkpoints at `finder-training/train/v2/final/best.pt`
and `finder-training/train/v2/final/corners.pt`, `finder-training/train`
is the training-folder argument of both scripts in `finder-prep/`.
From the repository root:

```sh
python finder-prep/pack_weights.py finder-training/train engine/trained-finder/weights
spine make-up straight --seed 7 --tier t2 --out <folder>
python finder-prep/make_known_answers.py finder-training/train \
    <folder>/straight-7-t2/front.png engine/trained-finder/tests/known-answers
```

(`spine` is the engine's command line, which `cargo spine` runs.) They
read the two checkpoints, the code and the two settings files. Neither
needs the films. What they write: `finder-prep/README.md`.
