[![ModeL4 video preview: a 3D spine with blue surgical rods. Play the demo on YouTube.](docs/images/model4-video-preview.jpg)](https://youtu.be/3M4HkQrIoiw)

[**▶ Watch the 35-second demo on YouTube**](https://youtu.be/3M4HkQrIoiw)

# ModeL4

A browser-based spine workbench I built to learn how to train an image model and run it locally. It finds vertebral outlines on a front X-ray, fits a 3D spine to them and lets you explore how a simulated load changes across rods and anchors.

> **Research and education only.** ModeL4 has no clinical validation. Do not use its measurements, implant layouts or load estimates to make decisions about care.

[Walkthrough](#walkthrough) · [Run locally](#run-locally) · [Model results](#each-attempt-on-the-same-test) · [Limitations](#limitations) · [Training code](finder-training/) · [Earlier demo on YouTube](https://youtu.be/yQ46uTyfzfo)

![ModeL4 showing colour-coded rods and screws, the three most loaded anchors and the selected T10 screw](docs/images/model4-load.jpg)

*The screw at T10 on the left of the front film ranks first in this run. Its median relative load is **71%** of the peak for anchors. Rods use a separate scale.*

## Walkthrough

Follow one sample through **Films → Find → 3D → Place**. Select any screenshot to see it at full size.

### Load the films and find the spine

Choose **Load sample X-rays**, then **Find the spine**. The public build runs the same model on the sample and on imported front X-rays. The side view stays visible for reference.

<p align="center">
  <a href="docs/images/model4-films.jpg"><img src="docs/images/model4-films.jpg" width="395" alt="Front and side X-rays loaded, with the two optional bending views empty"></a>
  <a href="docs/images/model4-scan.jpg"><img src="docs/images/model4-scan.jpg" width="395" alt="Blue cells over the front X-ray as the finder reveals groups of vertebral outlines"></a>
</p>

The first pixels come from the film. Blue highlights show the network’s response around possible vertebral centres. The app animates the outlines in groups after inference. Colour intensity does not measure confidence.

### Review the outlines and build the 3D spine

The finder proposes 17 outlines on this sample and flags three in amber for review. Check the level names against the film, then choose **Build the 3D spine**. The measurements panel shows each curve with its error band. Depth and the side curve come from published averages.

<p align="center">
  <a href="docs/images/model4-sample.png"><img src="docs/images/model4-sample.png" width="395" alt="Front film with 17 proposed outlines from T1 to L5 and three amber review marks"></a>
  <a href="docs/images/model4-measurements.jpg"><img src="docs/images/model4-measurements.jpg" width="395" alt="Fitted 3D spine with three curve measurements and their error bands"></a>
</p>

### Match a level and place the hardware

Select the front thumbnail and point to **T10** on the film. The same vertebra lights up in both views. Choose **Done**, then **Place screws and rods**. The first placement spans T6 to L2. Select the left T10 screw to inspect its size, change its diameter or length, or swap it for a hook.

<p align="center">
  <a href="docs/images/model4-linked.jpg"><img src="docs/images/model4-linked.jpg" width="395" alt="T10 highlighted in blue on both the front X-ray and the fitted 3D spine"></a>
  <a href="docs/images/model4-placement.jpg"><img src="docs/images/model4-placement.jpg" width="395" alt="Screws and rods from T6 to L2 with the T10 screw selected and its size controls open"></a>
</p>

### See where the load goes

Choose **Put it under load**. Switch from **Before** to **Rods in** to see how the simulated curve changes. Blue marks lower loads and warmer colours mark higher ones. Select **T10** in the list of anchors to open the [detail view](docs/images/model4-load.jpg).

<p align="center">
  <a href="docs/images/model4-before.jpg"><img src="docs/images/model4-before.jpg" width="395" alt="Before loading, the grey rods and screws follow the curve of the fitted spine"></a>
  <a href="docs/images/model4-rods-in.jpg"><img src="docs/images/model4-rods-in.jpg" width="395" alt="With rods in, the simulated curve is straighter and the colour map highlights T10, T9 and T11"></a>
</p>

The colour scale compares each part with others of its kind. The **strength allowance** readout compares the load on a screw with an assumed limit from published tests. The simulation does not measure tissue pressure.

### Compare placements

Choose **Compare placements**, then **Heaviest anchor** and **More placements**. The app tests a lower starting level, fewer screws and stiffer rods against the first placement. All four use the same 32 variations of the fitted spine.

![Four colour-coded placements side by side, comparing the heaviest anchor across the same 32 versions of the spine](docs/images/model4-comparison.jpg)

*Sample radiographs from [Le Navéaux et al. (2018), Figure 1, case 4](https://doi.org/10.1186/s13013-018-0169-8), © The Author(s), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The views were cropped and ModeL4 added the overlays. [Bone model and other credits](NOTICE).*

## Run locally

Install [rustup](https://rustup.rs/), Node.js 22.13 or later and pnpm 9.12.3. The repository pins the Rust toolchain and WebAssembly target. See [setup and tests](CONTRIBUTING.md#setting-up) for details.

```sh
cargo install wasm-bindgen-cli --version 0.2.130 --locked
pnpm install --frozen-lockfile
pnpm build
pnpm --filter ./app preview
```

Open the local address that Vite prints. Try the [walkthrough](#walkthrough) or load up to four correctly oriented views of one case as PNG, JPEG or supported DICOM files. A front view is enough to begin.

The browser loads the app and model from the host. Image processing runs on the device. **Saved `.spinecase` files contain the images**, including any identifying text in the pixels. Use the published sample or synthetic data for demonstrations and bug reports. See [privacy and safe hosting](SECURITY.md).

## The problem

Scoliosis is a spine that curves sideways and twists at the same time. When a child's curve gets big enough, surgeons straighten it with screws in the vertebrae and two metal rods. Someone has to decide where the rods start and stop, where each screw goes and how the rods bend. Most of that is worked out on flat X-rays, and that is hard.

| The number | What it means | From |
|---|---|---|
| **18° or 6°?** | The rounding of the upper back in 120 teenagers read 18° on the side X-ray and 6° in true 3D. The twist fools the flat picture. | [Newton 2015](https://pubmed.ncbi.nlm.nih.gov/26491134/) |
| **10°** | How far a curve must change before anyone is 95% sure it is real and not just the measuring. | [Carman 1990](https://pubmed.ncbi.nlm.nih.gov/2312528/) |
| **10 vertebrae** | How far apart 32 surgeons from 15 countries chose to start the rods on one kind of curve. Where to stop differed by up to 5. | [Wilke 2024](https://europepmc.org/article/PMC/PMC11022599), and earlier [Aubin 2007](https://pubmed.ncbi.nlm.nih.gov/16477449/) |
| **3.5° to 4.7°** | How far a careful research simulator landed from 10 real operations, on average. | [Aubin 2008](https://pubmed.ncbi.nlm.nih.gov/18794755/) |
| **69%** | Of 399 AO Spine members, the share who put "prediction algorithms" among their top research priorities. | [Morawska 2026](https://pubmed.ncbi.nlm.nih.gov/42664305/) |

So I asked a simple question. Could a free tool, in a browser tab, turn ordinary X-rays into a 3D spine, say plainly how sure it is, and show where every number came from?

## The models

Everything hangs on step 2. If the vertebrae are found in the wrong places, the 3D spine is wrong too. My first finder was built by hand, with no training, and on real films it found a bit over half of them.

### First I asked for data

I wanted paired front and side films from children with scoliosis. I contacted a group that had used 380 pairs in a study. They offered to rebuild their trained weights, but by then I had trained the first model here. The data I used for the front model came from the 609 labelled front films of [SpineWeb Dataset 16](#the-x-rays-the-finder-learned-from).

### Each attempt, on the same test

The test covers 112 of the 128 test films. Each comes from a child absent from the training set. A detection counts when its intersection over union with a labelled vertebra is at least 0.5. Each label matches at most one detection.

```mermaid
%%{init: {"xyChart": {"width": 580, "height": 380}, "themeVariables": {"xyChart": {"plotColorPalette": "#3b82f6"}}}}%%
xychart-beta
    title "Vertebrae found on the 112 test films, out of 1,904"
    x-axis ["Hand-built search", "Main network", "Full pipeline"]
    y-axis "Vertebrae found" 0 --> 1904
    bar [1067, 1738, 1768]
```

| Attempt | What it is | Found | Unmatched outlines | All 17 in order | Kept? |
|---|---|---:|---:|---:|---|
| **1. Hand-built search** | no training: edges and rules | 1,067 (56.0%) | 950 | 0 of 112 | for synthetic cases and bending films |
| **2. Main network** | one small network, taught on 433 films | 1,738 (91.3%) | 140 | 19 of 112 | as the first stage of 4 |
| **3. Weight edits, round 1** | attempt 2 with 48 of its numbers changed directly, and no new training | 1,755 (92.2%) | 168 | not measured | no |
| **4. Full pipeline** | attempt 2, then framing, a chain and a corner network | **1,768 (92.9%)** | **136** | **44 of 112** | **yes, this ships** |
| **5. Weight edits, round 2** | 16 more edits, tried on top of attempt 4 | none beat it | | 43 at most | no |

The final pipeline found **1,768 of 1,904 labelled vertebrae (92.9% recall)** and produced **136 unmatched outlines**. It recovered all 17 in order on **44 of 112 films**. The chain returned 17 outlines on every test film, even when some missed a vertebra. The count alone cannot confirm the level names.

The trained attempts used settings chosen before scoring on these films. Attempts 3, 4 and 5 each had their fingerprints recorded before evaluation. Comparing all five on the same test set limits what the results tell us about performance on a new collection. [Evaluation details and failure cases](engine/trained-finder/README.md#how-well-it-does).

Two other parts were tried and dropped along the way: a corner network of 621,368 weights, which a smaller one of 93,812 beat, and a small extra network for spotting the top and bottom vertebra.

### What ships

```mermaid
flowchart LR
    A["<b>Main network</b><br/>2,625,987 weights<br/>proposes vertebral centres"] --> B["<b>Framing</b><br/>crops to the spine<br/>and reads again"]
    B --> C["<b>Chain</b><br/>keeps up to 17 and<br/>names them T1 to L5"]
    C --> D["<b>Corner network</b><br/>93,812 weights<br/>nudges each corner"]
    %% Two empty boxes. They keep the last one clear of GitHub's zoom buttons.
    D ~~~ gap1["&nbsp;"] ~~~ gap2["&nbsp;"]
    classDef unseen fill:none,stroke:none
    class gap1,gap2 unseen
```

I trained the networks from scratch in [PyTorch](finder-training/README.md) and implemented inference in Rust. The [front weights](engine/trained-finder/weights/) are intentionally public. The browser downloads about 2.7 million parameters (10.9 MB) as part of the WebAssembly engine. The training images and original checkpoints stay outside the repository.

Framing is there because of full-length films. On 62 uncropped films, with 1,054 labelled vertebrae, the main network alone did worse than the hand-built search. These 62 are the ones whose labels could be placed with confidence, so likely the easier ones.

| On 62 full-length films | Found, of 1,054 |
|---|---:|
| Hand-built search | 766 |
| Main network alone | 726 |
| Main network with framing | 935 |
| Full pipeline | 953 |

A separate experiment uses the [Burapha Spine Dataset](https://services.informatics.buu.ac.th/spine/) to locate L1 to L5 on side views. Its weights are excluded from the repository and release engine. See [local side experiments](finder-prep/README.md#side-checkpoint-and-artificial-answers).

### How the main network learned

The main network made 120 passes over 433 films on a laptop. I checked it every five passes on 48 held-back films and kept pass 90. That development split was by film, so the same child could appear on both sides.

The chain and corner stages used a different split by child. The main network had already seen 97 of their 108 validation films. Those results measure the later stages only. The 112-film test above excludes patients seen in training. [Split details](engine/trained-finder/weights/README.md).

```mermaid
%%{init: {"xyChart": {"width": 580, "height": 380}, "themeVariables": {"xyChart": {"plotColorPalette": "#3b82f6"}}}}%%
xychart-beta
    title "Vertebrae found on the 48 held-back films, out of 816"
    x-axis "Passes over the training films" 5 --> 120
    y-axis "Vertebrae found" 600 --> 816
    line [616, 626, 733, 752, 759, 759, 758, 759, 772, 759, 790, 783, 783, 792, 773, 775, 778, 787, 779, 781, 784, 786, 784, 785]
```

```mermaid
flowchart TD
    D["SpineWeb Dataset 16<br/>609 labelled front films"] --> T["481 training films"]
    D --> X["128 test films"]
    T --> M["433 teach the main network"]
    T --> H["48 held back to choose the<br/>pass and the score threshold"]
    X --> S["112 scored<br/>children with no film in training"]
    X --> O["16 left out of the figures<br/>the child also has a film in training"]
    %% Two empty boxes. They keep the last one clear of GitHub's zoom buttons.
    X ~~~ gap1["&nbsp;"]
    X ~~~ gap2["&nbsp;"]
    classDef unseen fill:none,stroke:none
    class gap1,gap2 unseen
```

The code that did the training is in [`finder-training/`](finder-training/README.md). The films are not in this repository. Every figure, and every limit, is in [`engine/trained-finder/README.md`](engine/trained-finder/README.md).

## How it is built

```mermaid
flowchart TB
    subgraph tab["Inside your browser tab"]
        direction LR
        ui["What you see and click<br/>TypeScript, React, three.js"]
        workers["Background workers"]
        engine["The engine<br/>Rust, compiled to WebAssembly"]
        ui <--> workers <--> engine
    end
    cli["The command line<br/>cargo spine"] --> native["The same Rust, run directly"]
    native -. "same code, same answers" .- engine
```

- **Rust does the computing.** It is compiled to WebAssembly and runs in background workers, so the main thread can keep drawing.
- **The same Rust runs from the command line.** Every calculation is first tested on made-up spines whose true shape is already known.
- **TypeScript and React do everything you see and click.** [three.js](https://threejs.org/) draws the 3D spine.

## Limitations

- **No clinical validation.** The estimates and error bands cannot predict outcomes for an individual.
- **Level names are estimates.** On about 40 of the 112 test films the whole stack is named one level too high. The app says so and asks you to check where T1 is.
- **Hard films.** Braces, metalwork, soft or narrow films, and necks or hips in view cause missed vertebrae and outlines on nothing.
- **One hospital.** The finder was trained and tested on films from one hospital's collection. How it does elsewhere is not known.
- **One front film only goes so far.** Depth, the side curve and twist are then typical values from published groups of people, not measurements of this child.
- **Sizes come from tables.** A screw size in Place describes children in a published study. It is not read from this child's bones.
- **Loads are estimates in a simple model.** The load step models no muscles. Read the ranges and counts, not single figures.
- **The bones are borrowed.** The 3D spine is drawn with one adult's bone shapes, fitted to the outlines. It is not a scan of the patient.
- **You cannot yet fix an outline by hand.** The maths for the correcting tools is in the engine. The screen for them is not built.
- **A placement is not saved with the case.** Films, outlines and names are.

## Where everything comes from

I read a lot for this, and I wanted all of it to be checkable. Each source below is linked. Inside the repository, every number also records which paper it came from, where in the paper, and how much of the paper was read.

### The X-rays the finder learned from

- **The films:** SpineWeb Dataset 16, as released for the [AASCE 2019 challenge](https://aasce19.grand-challenge.org/). The folder layout the code reads is the `boostnet_labeldata` folder of [this public mirror](https://github.com/zlinzju/ke30_u7_AASCE2019).
- **The credit the dataset asks for:** Wu H, Bailey C, Rasoulinejad P, Li S (2017). [Automatic landmark estimation for adolescent idiopathic scoliosis assessment using BoostNet](https://doi.org/10.1007/978-3-319-66182-7_15). *MICCAI 2017*, pages 127 to 135.
- **More in the repository:** [what the weights are and what they were trained on](engine/trained-finder/weights/README.md), [what the labels look like](proving-ground/datasets/aasce-2019.md), and [why a trained finder was chosen](docs/decisions/a-trained-finder-for-front-films.md).

### The bones

- [BodyParts3D](https://dbarchive.biosciencedbc.jp/en/bodyparts3d/desc.html), release 4.0, the vertebrae from C7 to L5. *BodyParts3D, © The Database Center for Life Science licensed under CC Attribution 4.0 International.* Its [licence page](https://dbarchive.biosciencedbc.jp/en/bodyparts3d/lic.html).
- What was done to the shapes, which is very little: [`bone-prep/README.md`](bone-prep/README.md).

### The typical spine

A front X-ray cannot show how far each vertebra leans forward, how deep it is, or how much it is twisted. For those the app falls back on typical values, and says so. They are described in [`bone-prep/typical-spine.md`](bone-prep/typical-spine.md).

<details>
<summary><b>The seven papers they come from</b></summary>

| Source | What it gave |
|---|---|
| Burkus and others (2018). [Sagittal plane assessment of spino-pelvic complex in a Central European population with adolescent idiopathic scoliosis](https://doi.org/10.1186/s13013-018-0156-0). *Scoliosis Spinal Disord*. | how much the upper back rounds and the lower back arches in young people |
| Sullivan and others (2020). [More severe thoracic idiopathic scoliosis is associated with a greater three-dimensional loss of thoracic kyphosis](https://doi.org/10.1007/s43390-020-00149-7). *Spine Deform*. | how the upper back flattens as the curve gets bigger, in 3,032 patients |
| Newton and others (2015). [Defining the "three-dimensional sagittal plane" in thoracic adolescent idiopathic scoliosis](https://doi.org/10.2106/JBJS.O.00148). *J Bone Joint Surg Am*. | the true 3D rounding of the upper back in large curves |
| Mac-Thiong and others (2007). [Sagittal spinopelvic balance in normal children and adolescents](https://doi.org/10.1007/s00586-005-0013-8). *Eur Spine J*. | how the spine leans in 341 children without scoliosis |
| József and others (2022). [Maximal axial vertebral rotation in adolescent idiopathic scoliosis: is the apical vertebra the most rotated?](https://doi.org/10.1177/2192568220948830) *Global Spine J*. | the typical twist at the peak of a curve, by curve size |
| Pan and others (2021). [Morphologic analysis of Chinese lumbar endplate by three-dimensional computed tomography reconstructions for helping design lumbar disc prosthesis](https://doi.org/10.1097/MD.0000000000024583). *Medicine (Baltimore)*. | how deep a vertebra is compared with how wide it is |
| Busscher and others (2010). [Comparative anatomical dimensions of the complete human and porcine spine](https://doi.org/10.1007/s00586-010-1326-9). *Eur Spine J*. | how much the height of a vertebra varies from person to person |

</details>

### Measuring a curve

- Negrini and others (2018). [2016 SOSORT guidelines: orthopaedic and rehabilitation treatment of idiopathic scoliosis during growth](https://pmc.ncbi.nlm.nih.gov/articles/PMC5795289/). *Scoliosis Spinal Disord*. This is where the 10° floor for calling something a curve comes from.
- How every angle is defined, and which way is positive: [`engine/spine-readings/README.md`](engine/spine-readings/README.md).

### Screws, rods and loads

This is the big pile: 106 published sources behind Place and the load step. Each is filed under the first job it does, and most do more than one.

```mermaid
pie showData
    title What the reading was about
    "Loads in everyday life" : 21
    "Pedicle and screw sizes" : 18
    "Curve names, rod start and stop" : 14
    "How much a screw or hook holds" : 14
    "How stiff a spine is" : 11
    "Checks on a placement" : 9
    "Rod metal, thickness and bend" : 8
    "What rods are made of" : 5
    "How many screws, and hooks" : 3
    "Wear over many cycles" : 3
```

Open a heading to see its papers.

<details>
<summary><b>Naming the curve, and where the rods start and stop</b> (14)</summary>

- AO Surgery Reference. [Lenke classification](https://surgeryreference.aofoundation.org/spine/deformities/adolescent-idiopathic-scoliosis/further-reading/lenke-classification).
- Banno et al. (2023). [Preoperative Less Right Shoulder Elevation Had a Higher Risk of Postoperative Shoulder Imbalance When Main Thoracic Curve Shows Higher Correction Regardless of the Upper Instrumented Vertebra Level for Patients with Adolescent Idiopathic Scoliosis Lenke Type 1](https://europepmc.org/abstract/MED/36138576). *Asian Spine J*.
- Banno et al. (2025). [Residual T1 tilt could lead to poor self-image for patients with Lenke type 1 adolescent idiopathic scoliosis](https://europepmc.org/abstract/MED/39658742). *Spine Deform*.
- Chen et al. (2026). [Advances in fusion level selection and surgical approaches for adolescent idiopathic scoliosis based on the Lenke classification system: a narrative review](https://europepmc.org/article/PMC/PMC12870182). *BMC Surg*.
- Chen et al. (2026). [Lowest Instrumented Vertebra (LIV) Index as a Supplemental Indicator to Lastly Touched Vertebra for Selection of the Fusion Level in Main Thoracic Adolescent Idiopathic Scoliosis](https://europepmc.org/article/PMC/PMC12361177). *Global Spine J*.
- Hori et al. (2025). [Optimal Selection of Lower Instrumented Vertebra Can Minimize Distal Junctional Kyphosis After Posterior Spinal Fusion for Thoracic Adolescent Idiopathic Scoliosis](https://europepmc.org/abstract/MED/40103372). *Spine (Phila Pa 1976)*.
- Kim et al. (2021). [Selection of Fusion Level for Adolescent Idiopathic Scoliosis Surgery : Selective Fusion versus Postoperative Decompensation](https://europepmc.org/article/PMC/PMC8273784). *J Korean Neurosurg Soc*.
- Lenke et al. (2001). [Adolescent idiopathic scoliosis: a new classification to determine extent of spinal arthrodesis](https://europepmc.org/abstract/MED/11507125). *J Bone Joint Surg Am*.
- Liu et al. (2020). [Selection of the Lowest Instrumented Vertebra and Relative Odds Ratio of Distal Adding-on for Lenke Type 1A and 2A Curves in Adolescent Idiopathic Scoliosis: A Systematic Review and Meta-analysis](https://europepmc.org/article/PMC/PMC7788412). *Neurospine*.
- Ohrt-Nissen et al. (2026). [The S1-LIV angle is essential for fusion selection in thoracic adolescent idiopathic scoliosis - a dual-center machine learning study with external validation](https://europepmc.org/abstract/MED/42811138). *Eur Spine J*.
- Qin et al. (2019). [Where to stop distally in Lenke modifier C AIS with lumbar curve more than 60°: L3 or L4?](https://europepmc.org/abstract/MED/30739071). *Clin Neurol Neurosurg*.
- Studer et al. (2015). [Selective fusion in adolescent idiopathic scoliosis: a radiographic evaluation of risk factors for imbalance](https://europepmc.org/article/PMC/PMC4417731). *J Child Orthop*.
- Wang et al. (2023). [Distal Junctional Kyphosis after Posterior Spinal Fusion in Lenke 1 and 2 Adolescent Idiopathic Scoliosis-Exploring Detailed Features of the Sagittal Stable Vertebra Concept](https://europepmc.org/abstract/MED/34096362). *Global Spine J*.
- Zhao et al. (2024). [Systematic review and meta-analysis for the proximal junctional kyphosis in adolescent idiopathic scoliosis](https://europepmc.org/article/PMC/PMC11350560). *Front Pediatr*.

</details>

<details>
<summary><b>How big a pedicle is, and which screw fits it</b> (18)</summary>

- Akazawa et al. (2015). [Evaluation of pedicle screw placement by pedicle channel grade in adolescent idiopathic scoliosis: should we challenge narrow pedicles?](https://europepmc.org/abstract/MED/26124077). *J Orthop Sci*.
- Balikci et al. (2019). [Mid-length Pedicle Screws in Posterior Instrumentation of Scoliosis](https://europepmc.org/article/PMC/PMC6773991). *Asian Spine J*.
- Chiu et al. (2024). [The widths of the medial and lateral pedicle walls in adolescent idiopathic scoliosis with major thoracic curves](https://europepmc.org/abstract/MED/38408520). *Spine J*.
- Gao et al. (2017). [What is the Difference in Morphologic Features of the Thoracic Pedicle Between Patients With Adolescent Idiopathic Scoliosis and Healthy Subjects? A CT-based Case-control Study](https://europepmc.org/article/PMC/PMC5638737). *Clin Orthop Relat Res*.
- Grabala et al. (2023). [Influences of Increasing Pedicle Screw Diameter on Widening Vertebral Pedicle Size during Surgery in Spinal Deformities in Children and Adolescents without Higher Risk of Pedicle and Vertebral Breaches](https://europepmc.org/article/PMC/PMC10455094). *J Clin Med*.
- Jiang et al. (2022). [Accuracy of thoracic pedicle screw placement in adolescent idiopathic scoliosis patients using the entry point identified by new landmarks: a computed tomography study](https://europepmc.org/article/PMC/PMC9636753). *BMC Surg*.
- Katsumi et al. (2025). [Accuracy and deviation risk factors of pedicle screws in AIS surgery using intraoperative CT-based navigation: a retrospective study of 1,082 screws](https://europepmc.org/abstract/MED/40856839). *Eur Spine J*.
- Kuraishi et al. (2013). [Pedicle morphology using CT-based navigation system in adolescent idiopathic scoliosis](https://europepmc.org/article/PMC/PMC3675381). *Scoliosis*. (the meeting abstract of the same work)
- Kuraishi et al. (2013). [Pedicle morphology using computed tomography-based navigation system in adolescent idiopathic scoliosis](https://pubmed.ncbi.nlm.nih.gov/21959835/). *J Spinal Disord Tech*.
- Misenhimer et al. (1989). [Anatomic analysis of pedicle cortical and cancellous diameter as related to screw size](https://europepmc.org/abstract/MED/2718038). *Spine (Phila Pa 1976)*.
- Pluemvitayaporn et al. (2025). [Pedicle Morphology Analysis in Adolescents with Lenke Type 5 Idiopathic Scoliosis in Thai Population](https://europepmc.org/article/PMC/PMC11875695). *Asian J Neurosurg*.
- Ramanathan et al. (2026). [O-arm navigation vs. freehand screw placement in adolescent idiopathic scoliosis: A comparative analysis of screw size and reoperation rates](https://europepmc.org/article/PMC/PMC13295182). *Acta Orthop Traumatol Turc*.
- Sarwahi et al. (2017). [Pedicle Screw Safety: How Much Anterior Breach Is Safe?: A Cadaveric and CT-Based Study](https://europepmc.org/abstract/MED/28296814). *Spine (Phila Pa 1976)*.
- Sarwahi et al. (2023). [Effect of Pedicle Screw Size on Surgical Outcomes Following Surgery for 412 Adolescent Idiopathic Scoliosis Patients](https://europepmc.org/abstract/MED/37134132). *Spine (Phila Pa 1976)*.
- Sato et al. (2022). [Three-dimensional morphological analysis of the thoracic pedicle and related radiographic factors in adolescent idiopathic scoliosis](https://europepmc.org/article/PMC/PMC9450434). *BMC Musculoskelet Disord*.
- Ueno et al. (2025). [Factors causing deviation of robot-assisted pedicle screw placement for adolescent idiopathic scoliosis: why does deviation still occur even with robotics?](https://europepmc.org/abstract/MED/40299013). *Eur Spine J*.
- Upendra et al. (2010). [Pedicle morphometry in patients with adolescent idiopathic scoliosis](https://europepmc.org/article/PMC/PMC2856392). *Indian J Orthop*.
- Zheng et al. (2009). [Computed tomographic morphometry of thoracic pedicles: safety pedicle parameter measurement of the Chinese immature thoracic spine](https://europepmc.org/article/PMC/PMC2899159). *Int Orthop*.

</details>

<details>
<summary><b>How many screws, and hooks at the top</b> (3)</summary>

- Cammarata et al. (2014). [Biomechanical risk factors for proximal junctional kyphosis: a detailed numerical analysis of surgical instrumentation variables](https://europepmc.org/abstract/MED/24480964). *Spine (Phila Pa 1976)*.
- Larson et al. (2013). [Are More Screws Better? A Systematic Review of Anchor Density and Curve Correction in Adolescent Idiopathic Scoliosis](https://europepmc.org/abstract/MED/27927354). *Spine Deform*.
- Larson et al. (2024). [The Effect of Implant Density on Adolescent Idiopathic Scoliosis Fusion: Results of the Minimize Implants Maximize Outcomes Randomized Clinical Trial](https://europepmc.org/abstract/MED/37973031). *J Bone Joint Surg Am*.

</details>

<details>
<summary><b>Rods: metal, thickness and bend</b> (8)</summary>

- Abe et al. (2015). [Scoliosis corrective force estimation from the implanted rod deformation using 3D-FEM analysis](https://europepmc.org/article/PMC/PMC4331738). *Scoliosis*.
- Boissiere et al. (2023). [Rod Angulation Relationship with Thoracic Kyphosis after Adolescent Idiopathic Scoliosis Posterior Instrumentation](https://europepmc.org/abstract/MED/38255344). *Children (Basel)*.
- Borrelli et al. (2025). [Combined Rigid-Flexible Multibody Analysis Reveals Reduced Pedicle Screw Loads in Short-Segment Fixation for Decompressed Lumbar Spine Stabilization](https://europepmc.org/article/PMC/PMC12006242). *Ann Biomed Eng*.
- Cidambi et al. (2012). [Postoperative changes in spinal rod contour in adolescent idiopathic scoliosis: an in vivo deformation study](https://europepmc.org/abstract/MED/22426445). *Spine (Phila Pa 1976)*.
- Salmingo et al. (2014). [Influence of implant rod curvature on sagittal correction of scoliosis deformity](https://europepmc.org/abstract/MED/24275616). *Spine J*.
- Sia et al. (2019). [Post-implantation Deformation of Titanium Rod and Cobalt Chrome Rod in Adolescent Idiopathic Scoliosis](https://europepmc.org/article/PMC/PMC6459034). *Malays Orthop J*.
- Wang et al. (2016). [How does differential rod contouring contribute to 3-dimensional correction and affect the bone-screw forces in adolescent idiopathic scoliosis instrumentation?](https://europepmc.org/abstract/MED/27750078). *Clin Biomech (Bristol)*.
- Wilke et al. (2024). [Range of international surgical strategies for adolescent idiopathic scoliosis: Evaluation of a multi-center survey](https://europepmc.org/article/PMC/PMC11022599). *JOR Spine*.

</details>

<details>
<summary><b>Things to check on a placement</b> (9)</summary>

- Brooks et al. (2018). [In Search of the Ever-Elusive Postoperative Shoulder Balance: Is the T2 UIV the Key?](https://europepmc.org/abstract/MED/30348348). *Spine Deform*.
- Cerny et al. (2014). [The radiographic method for evaluation of axial vertebral rotation - presentation of the new method](https://doi.org/10.1186/1748-7161-9-11). *Scoliosis*.
- Cui et al. (2012). [Morphologic evaluation of the thoracic vertebrae for safe free-hand pedicle screw placement in adolescent idiopathic scoliosis: a CT-based anatomical study](https://europepmc.org/abstract/MED/21739245). *Surg Radiol Anat*.
- Etemadifar and Jamalaldini (2017). [Evaluating Accuracy of Free-hand Pedicle Screw Insertion in Adolescent Idiopathic Scoliosis Using Postoperative Multi-Slice Computed Tomography Scan](https://europepmc.org/article/PMC/PMC5353768). *Adv Biomed Res*.
- Fennell et al. (2014). [Freehand thoracic pedicle screw technique using a uniform entry point and sagittal trajectory for all levels: preliminary clinical experience](https://europepmc.org/abstract/MED/25147977). *J Neurosurg Spine*.
- Lehman et al. (2003). [Straight-forward versus anatomic trajectory technique of thoracic pedicle screw fixation: a biomechanical analysis](https://europepmc.org/abstract/MED/14501914). *Spine (Phila Pa 1976)*.
- Peng et al. (2023). [Supraspinous ligament arc tangent guided freehand thoracic pedicle screw insertion technique: high parallelism between screws and upper endplate](https://www.frontiersin.org/articles/10.3389/fsurg.2023.1219816/full). *Front Surg*.
- Takeshita et al. (2010). [New parameters to represent the position of the aorta relative to the spine for pedicle screw placement](https://europepmc.org/abstract/MED/20127493). *Eur Spine J*.
- Wei Chan et al. (2025). [The Influence of Relative Curve Correction and Upper Instrumented Vertebra (UIV) Tilt Angle on Post-operative Shoulder Balance Following Posterior Spinal Fusion (PSF) in Lenke Type 1 and 2 Adolescent Idiopathic Scoliosis (AIS) Patients](https://europepmc.org/abstract/MED/40020691). *Global Spine J*.

</details>

<details>
<summary><b>How stiff a spine is</b> (11)</summary>

- Gardner-Morse and Stokes (2004). [Structural behavior of human lumbar spinal motion segments](https://europepmc.org/abstract/MED/14706323). *J Biomech*.
- Liebsch and Wilke (2020). [Rib Presence, Anterior Rib Cage Integrity, and Segmental Length Affect the Stability of the Human Thoracic Spine: An in vitro Study](https://europepmc.org/abstract/MED/32117927). *Front Bioeng Biotechnol*.
- Mannen et al. (2018). [The rib cage stiffens the thoracic spine in a cadaveric model with body weight load under dynamic moments](https://europepmc.org/abstract/MED/29852313). *J Mech Behav Biomed Mater*.
- Petit et al. (2004). [Patient-specific mechanical properties of a flexible multi-body model of the scoliotic spine](https://europepmc.org/abstract/MED/14977223). *Med Biol Eng Comput*.
- Salmingo et al. (2012). [Corrective force analysis for scoliosis from implant rod deformation](https://pubmed.ncbi.nlm.nih.gov/22321374/). *Clin Biomech (Bristol)*.
- Salmingo et al. (2013). [Relationship of forces acting on implant rods and degree of scoliosis correction](https://pubmed.ncbi.nlm.nih.gov/23273729/). *Clin Biomech (Bristol)*.
- Stokes and Gardner-Morse (2016). [A database of lumbar spinal mechanical behavior for validation of spinal analytical models](https://europepmc.org/abstract/MED/26900035). *J Biomech*.
- Tachi et al. (2021). [Surgical Outcome Prediction Using a Four-Dimensional Planning Simulation System With Finite Element Analysis Incorporating Pre-bent Rods in Adolescent Idiopathic Scoliosis: Simulation for Spatiotemporal Anatomical Correction Technique](https://europepmc.org/abstract/MED/34712654). *Front Bioeng Biotechnol*.
- Wang et al. (2017). [Biomechanical effect of pedicle screw distribution in AIS instrumentation using a segmental translation technique: computer modeling and simulation](https://europepmc.org/abstract/MED/28428982). *Scoliosis Spinal Disord*.
- Watkins et al. (2005). [Stability provided by the sternum and rib cage in the thoracic spine](https://europepmc.org/abstract/MED/15928553). *Spine (Phila Pa 1976)*.
- Wilke et al. (2017). [In vitro analysis of the segmental flexibility of the thoracic spine](https://europepmc.org/abstract/MED/28520819). *PLoS One*.

</details>

<details>
<summary><b>What rods are made of</b> (5)</summary>

- Jeong et al. (2025). [Simulation and validation of spinal construct testing based on ASTM F1717](https://europepmc.org/abstract/MED/41383715). *Front Bioeng Biotechnol*.
- Little et al. (2013). [An FE investigation simulating intra-operative corrective forces applied to correct scoliosis deformity](https://europepmc.org/abstract/MED/23680391). *Scoliosis*.
- Ohrt-Nissen et al. (2018). [Choice of Rods in Surgical Treatment of Adolescent Idiopathic Scoliosis: What Are the Clinical Implications of Biomechanical Properties? - A Review of the Literature](https://europepmc.org/abstract/MED/29991241). *Neurospine*.
- Prasad et al. (2017). [Metallic Biomaterials: Current Challenges and Opportunities](https://europepmc.org/abstract/MED/28773240). *Materials (Basel)*.
- Song et al. (2021). [Stress distribution of different lumbar posterior pedicle screw insertion techniques: a combination study of finite element analysis and biomechanical test](https://europepmc.org/abstract/MED/34155224). *Sci Rep*.

</details>

<details>
<summary><b>How much a screw or hook holds</b> (14)</summary>

- Cheng et al. (2000). [Generalized low areal and volumetric bone mineral density in adolescent idiopathic scoliosis](https://europepmc.org/abstract/MED/10934658). *J Bone Miner Res*.
- Kang et al. (2014). [Pedicle screw "hubbing" in the immature thoracic spine: a biomechanical and micro-computed tomography evaluation](https://europepmc.org/abstract/MED/24590340). *J Pediatr Orthop*.
- Karami et al. (2015). [Biomechanical evaluation of the pedicle screw insertion depth effect on screw stability under cyclic loading and subsequent pullout](https://europepmc.org/abstract/MED/25310387). *J Spinal Disord Tech*.
- Kueny et al. (2014). [Influence of the screw augmentation technique and a diameter increase on pedicle screw fixation in the osteoporotic spine: pullout versus fatigue testing](https://europepmc.org/abstract/MED/25082759). *Eur Spine J*.
- Le Cann et al. (2015). [Pedicle Screw Fixation Study in Immature Porcine Spines to Improve Pullout Resistance during Animal Testing](https://europepmc.org/abstract/MED/26451947). *PLoS One*.
- Liljenqvist et al. (2001). [Pullout strength of pedicle screws versus pedicle and laminar hooks in the thoracic spine](https://europepmc.org/abstract/MED/11383294). *Acta Orthop Belg*.
- Sairyo et al. (1998). [Neurocentral synchondrosis fracture in immature spines associated with pedicle screw type fixation devices](https://europepmc.org/abstract/MED/9588471). *J Spinal Disord*.
- Santoni et al. (2009). [Cortical bone trajectory for lumbar pedicle screws](https://europepmc.org/abstract/MED/18790684). *Spine J*.
- Sariyilmaz et al. (2021). [Direct vertebral rotation significantly decreases the pullout strength of the pedicle screw: a biomechanical study in adult cadavers](https://europepmc.org/abstract/MED/32453125). *J Pediatr Orthop B*.
- Soshi et al. (1991). [An experimental study on transpedicular screw fixation in relation to osteoporosis of the lumbar spine](https://europepmc.org/abstract/MED/1750009). *Spine (Phila Pa 1976)*.
- Tsai et al. (2009). [Comparison and prediction of pullout strength of conical and cylindrical pedicle screws within synthetic bone](https://europepmc.org/abstract/MED/19402917). *BMC Musculoskelet Disord*.
- Weiser et al. (2017). [Insufficient stability of pedicle screws in osteoporotic vertebrae: biomechanical correlation of bone mineral density and pedicle screw fixation strength](https://europepmc.org/abstract/MED/28391382). *Eur Spine J*.
- Yilmaz et al. (2009). [The effect of dilation of immature pedicles on pullout strength of the screws: Part 2: In vivo study](https://europepmc.org/abstract/MED/19829250). *Spine (Phila Pa 1976)*.
- Yip et al. (2016). [Prognostic Value of Bone Mineral Density on Curve Progression: A Longitudinal Cohort Study of 513 Girls with Adolescent Idiopathic Scoliosis](https://europepmc.org/abstract/MED/27991528). *Sci Rep*.

</details>

<details>
<summary><b>Loads in everyday life</b> (21)</summary>

- Damm et al. (2017). [Comparison of in vivo measured loads in knee, hip and spinal implants during level walking](https://europepmc.org/abstract/MED/27914627). *J Biomech*.
- Dreischarf et al. (2015). [In vivo implant forces acting on a vertebral body replacement during upper body flexion](https://europepmc.org/abstract/MED/25640900). *J Biomech*.
- Gangnet et al. (2003). [Variability of the spine and pelvis location with respect to the gravity line: a three-dimensional stereoradiographic study using a force platform](https://europepmc.org/abstract/MED/13680185). *Surg Radiol Anat*.
- Keenan et al. (2014). [Segmental torso masses in adolescent idiopathic scoliosis](https://europepmc.org/abstract/MED/24973826). *Clin Biomech (Bristol)*.
- Keenan et al. (2015). [Gravity-induced coronal plane joint moments in adolescent idiopathic scoliosis](https://europepmc.org/abstract/MED/26681978). *Scoliosis*.
- Pearsall et al. (1996). [Segmental inertial parameters of the human trunk as determined from computed tomography](https://europepmc.org/abstract/MED/8678352). *Ann Biomed Eng*.
- Rohlmann et al. (1997). [Loads on an internal spinal fixation device during walking](https://europepmc.org/abstract/MED/8970923). *J Biomech*.
- Rohlmann et al. (2002). [Loads on an internal spinal fixation device during physical therapy](https://europepmc.org/abstract/MED/11784277). *Phys Ther*.
- Rohlmann et al. (2008). [Loads on a telemeterized vertebral body replacement measured in three patients within the first postoperative month](https://europepmc.org/abstract/MED/17983694). *Clin Biomech (Bristol)*.
- Rohlmann et al. (2008). [Loads on a telemeterized vertebral body replacement measured in two patients](https://europepmc.org/abstract/MED/18469689). *Spine (Phila Pa 1976)*.
- Rohlmann et al. (2013). [Effect of an orthosis on the loads acting on a vertebral body replacement](https://europepmc.org/abstract/MED/23623494). *Clin Biomech (Bristol)*.
- Rohlmann et al. (2013). [Lifting up and laying down a weight causes high spinal loads](https://europepmc.org/abstract/MED/23141957). *J Biomech*.
- Rohlmann et al. (2014). [Activities of everyday life with high spinal loads](https://europepmc.org/abstract/MED/24866883). *PLoS One*.
- Rohlmann et al. (2014). [How does the way a weight is carried affect spinal loads?](https://europepmc.org/abstract/MED/24559120). *Ergonomics*.
- Rohlmann et al. (2014). [In vivo measurements of the effect of whole body vibration on spinal loads](https://europepmc.org/abstract/MED/24201510). *Eur Spine J*.
- Rohlmann et al. (2014). [Loads on a vertebral body replacement during locomotion measured in vivo](https://europepmc.org/abstract/MED/24211089). *Gait Posture*.
- Rohlmann et al. (2014). [Spinal loads during cycling on an ergometer](https://europepmc.org/abstract/MED/24743577). *PLoS One*.
- Schmid et al. (2020). [Spinal Compressive Forces in Adolescent Idiopathic Scoliosis With and Without Carrying Loads: A Musculoskeletal Modeling Study](https://europepmc.org/abstract/MED/32195239). *Front Bioeng Biotechnol*.
- Tudor-Locke et al. (2008). [Revisiting "how many steps are enough?"](https://europepmc.org/abstract/MED/18562971). *Med Sci Sports Exerc*.
- Tudor-Locke et al. (2011). [How many steps/day are enough? for children and adolescents](https://europepmc.org/abstract/MED/21798014). *Int J Behav Nutr Phys Act*.
- Wilke et al. (1999). [New in vivo measurements of pressures in the intervertebral disc in daily life](https://europepmc.org/abstract/MED/10222525). *Spine (Phila Pa 1976)*.

</details>

<details>
<summary><b>Wear over many cycles</b> (3)</summary>

- Carrion and Shamsaei (2016). [Strain-based fatigue data for Ti-6Al-4V ELI under fully-reversed and mean strain loads](https://europepmc.org/abstract/MED/26952022). *Data Brief*.
- Slivka et al. (2013). [The Effect of Contouring on Fatigue Strength of Spinal Rods: Is it Okay to Re-bend and Which Materials Are Best?](https://europepmc.org/abstract/MED/27927364). *Spine Deform*.
- Vieweg et al. (2023). [Biomechanical comparison of different rod-to-rod connectors to a conventional titanium- and cobalt chromium posterior spinal fixation system](https://europepmc.org/abstract/MED/36685708). *Brain Spine*.

</details>

The repository keeps much more about each of these: who was studied, how many, what was read, and every place a printed number looked wrong and was left out. See the [placement evidence](engine/implant-layout/evidence/README.md) and the [load evidence](engine/load-bench/evidence/README.md). The rules themselves are explained in [`engine/implant-layout/README.md`](engine/implant-layout/README.md) and [`engine/load-bench/README.md`](engine/load-bench/README.md).

### Other things inside the app

- [three.js](https://github.com/mrdoob/three.js) draws the spine in 3D. MIT licence.
- [Geist and Geist Mono](https://github.com/vercel/geist-font) are the typefaces. SIL Open Font License 1.1.
- See [`NOTICE`](NOTICE) and [`third-party-licences/`](third-party-licences/) for credits. Built copies add the JavaScript and Rust dependency notices.

## Find your way around

| If you want | Open |
|---|---|
| where any piece of code lives | [`MAP.md`](MAP.md) |
| how to set it up, run it and work on it | [`CONTRIBUTING.md`](CONTRIBUTING.md) |
| how it looks, moves and speaks | [`DESIGN.md`](DESIGN.md) |
| the rules, and why they were chosen | [`docs/`](docs/README.md) |
| the engine, piece by piece | [`engine/README.md`](engine/README.md) |
| the screens | [`app/README.md`](app/README.md) |
| the code that trained the finder | [`finder-training/README.md`](finder-training/README.md) |
| how methods are scored against each other | [`proving-ground/README.md`](proving-ground/README.md) |

## Licence

ModeL4 source code is released under the [Apache License 2.0](LICENSE). Third-party materials retain their own terms. See [sample credits](app/public/sample-credits.txt) and the [available dataset terms](engine/trained-finder/weights/README.md#what-the-films-pages-say-about-use) before reusing the model or images.
