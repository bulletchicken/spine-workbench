# finder-prep

The two scripts that turn the trained finder's training run into what
the engine compiles in and tests against. They are run by hand, when
the weights change or the made-up film changes; no build runs them.
Their output is committed in `engine/trained-finder/`.

## What they need

- Python 3 with torch, numpy and Pillow.
- The training folder: the run that trained the finder, holding its
  frozen checkpoints and pipeline. Its code is `finder-training/train`;
  its two checkpoints are not in this repository, and nor are the films
  it was trained on. `finder-training/README.md` says where the
  checkpoints go. Both scripts take the folder's path as their first
  argument and only read from it.

What the weights are and what they were trained on:
`engine/trained-finder/weights/README.md`.

## pack_weights.py

```sh
python finder-prep/pack_weights.py finder-training/train engine/trained-finder/weights
```

Reads the two frozen checkpoints, the main network's and the corner
network's, and writes:

| File | Holds |
|---|---|
| `finder-weights.bin` | every tensor as little-endian float32, end to end |
| `finder-weights.json` | each tensor's name, shape and place in the `.bin`, the score threshold, the corner blend, and the SHA-256 of every file written and of the two checkpoints |
| `chain-priors.json` | the chain's priors, byte for byte as trained |
| `framing.json` | the framing settings, byte for byte as trained |

The main network's batch norms are folded into the convolutions before
them, in float64, and rounded to float32 once: the engine then runs one
convolution where training ran a convolution and a normalisation. The
corner network uses group norm, which depends on the picture and cannot
be folded, so its tensors are written as they are. It prints the number
of tensors and bytes written.

## make_known_answers.py

```sh
spine make-up straight --seed 7 --tier t2 --out <folder>
python finder-prep/make_known_answers.py finder-training/train \
    <folder>/straight-7-t2/front.png engine/trained-finder/tests/known-answers
```

(`spine` is the engine's command line, which `cargo spine` runs.)

Runs the training run's own Python pipeline on one made-up front film
and records what every stage gave: the two pictures the network was
shown, its maps, the peaks, the frame, the chain's picks and the
settled corners. The engine's port must give the same, stage by stage.
Only a made-up film is ever used.

The made-up film is a 16-bit PNG and the network reads 8-bit pictures,
so this script keeps each value's top eight bits. That rule belongs to
these fixtures alone: it is not how the engine reads a deep film.

It writes `manifest.json`, `pipeline.json`, `chain-cases.json` and the
`.bin` arrays; `engine/trained-finder/tests/known-answers/README.md`
says what each holds and why the `*_u8.bin` files stay out of git. It
prints the frame, the number of peaks on each reading and the length
of the chain.

## When to run them

- **New weights:** run both. The known answers come from the weights,
  so they change too.
- **A change to the made-up film generator** that changes the film's
  bytes: run `make_known_answers.py`. The crate's tests check the film's
  SHA-256 first and fail until you do.

## Side checkpoint and artificial answers

These separate commands read an explicitly supplied reference directory.
They never open a film or run data preparation. No build invokes Python.
The front commands and their outputs stay unchanged.

```sh
python -I -B finder-prep/pack_side_weights.py \
    --model-dir <reference-folder> \
    --out engine/trained-finder/weights/on-this-machine/side-finder.bin
python -I -B finder-prep/make_side_known_answers.py \
    --model-dir <reference-folder> --kind synthetic \
    --out engine/trained-finder/tests/side-known-answers/synthetic.json
python -I -B finder-prep/make_side_known_answers.py \
    --model-dir <reference-folder> --kind trained \
    --out engine/trained-finder/tests/side-known-answers/trained.json
python -I -B finder-prep/check_side_preparation.py
```

Use Python with torch 2.15.0, NumPy 2.5.4 and Pillow 13.0.0. The
reference modules load by resolved file paths under isolated Python.
Their fixed hashes are checked before execution. `predict.py` is
hashed for provenance; only `model.py` and `prepare_data.py` are
imported. The latter supplies its in-memory resize function.

The packer accepts only the fixed exported checkpoint selected as
`control`, checks its SHA-256 before safe CPU `weights_only` loading,
then validates the full schema and every state tensor. The 16 BN
blocks fold in float64 and round once to float32. The two head
convolutions keep their weight and bias. Recognised batch counters
are validated and omitted. Unknown or nonfinite tensors are refused.

The optional packet starts with `SWSIDE01`, a little-endian u32 JSON
length, strict JSON and little-endian float32 payload. Its 36 tensors
hold 2,550,972 values in 10,203,888 payload bytes. Tensor offsets are
byte offsets from the payload. The packet stays in the ignored
`on-this-machine` folder. No placeholder or checkpoint is committed.
For a native experiment, set `MODEL4_LOCAL_SIDE=1` for that command.
The local development server and the `films-on-this-machine` preview
opt in to this packet. Normal browser releases always leave it out.

The side model was trained on lateral views in the 400-patient
[Burapha Spine Dataset](https://services.informatics.buu.ac.th/spine/).
Please credit the dataset when presenting work using that model.
The provider's terms apply. The packet is outside the public release.

Both answers use generated bytes. The synthetic answer uses a 128 by
128 input and a single seed-17 weight stream in packet order; zero
biases consume no random values. BN is identity. The trained answer
uses a 512 by 384 input and the original unfused checkpoint in CPU
evaluation mode, with three threads. Both inputs use seed 20261113,
and centring happens exactly once in the reference forward call.
The synthetic answer also pins Pillow's small resize byte arrays.
See `engine/trained-finder/tests/side-known-answers/README.md`.

Each command writes only its named output, replacing it atomically
through a temporary sibling which is removed on failure. Outputs
inside the reference directory or through symlinks are refused.
The checks use temporary synthetic states and the committed
synthetic answer, so they need neither the checkpoint nor a dataset.
