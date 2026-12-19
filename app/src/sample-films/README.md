# Public demo

The two PNGs in `le-naveaux/` open through the same engine as an import.
The radiographs are inlined for offline use. Attribution ships in `sample-credits.txt`.

Front and side radiographs

Le Navéaux F, Larson AN, Labelle H, et al. Significant variability in
surgeons’ preferred correction maneuvers and instrumentation strategies
when planning adolescent idiopathic scoliosis surgery. Scoliosis 13, 21
(2018). Figure 1, case 4. © The Author(s) 2018.
https://doi.org/10.1186/s13013-018-0169-8

Cropped from the published figure to isolate the front and side views.
The moving dots, outlines and 3D reconstruction are added by ModeL4.
Creative Commons Attribution 4.0 International (CC BY 4.0)
https://creativecommons.org/licenses/by/4.0/

## Fitting both views

A fresh checkout shows both films and uses the front film to fit the spine.
The label “Side · Reference” means the side detector was absent at build time.
For a two-view fit, [prepare the side weights](../../../finder-prep/README.md#side-checkpoint-and-artificial-answers)
at `engine/trained-finder/weights/on-this-machine/side-finder.bin`, then use
`pnpm dev` or `pnpm --filter ./app films-on-this-machine` on your computer.
These local builds embed the weights in the WebAssembly anyone with access
to the preview can download. Keep the preview private. A normal `pnpm build`
always omits the side weights.

## Sample films on this machine

`on-this-machine/` is ignored by git. It may hold up to six front X-ray films named
`sample-film-1.jpg` through `sample-film-6.jpg` (JPEG or PNG), with no metadata.
Keep these files out of version control. The screen shows only a sample number, never a file name.

`pnpm build` excludes these films, even when the folder holds them. `pnpm dev` includes them,
and when there are any it opens on the real engine, because the stand-in cannot read them.
`?engine=stand-in`, a `?scene` or the `?gallery` keep the stand-in, which offers only the made-up case.

`pnpm --filter ./app films-on-this-machine` deliberately builds with the films into the separate,
ignored `app/films-on-this-machine/dist/` folder and serves it on this computer. That copy uses the real
engine and the same content policy response header as `pnpm --filter ./app preview`.
Never publish it. The ordinary production output stays in `app/dist/`.

The sample control goes through the local films in number order, then round again; the four-film
made-up case is not among them. With no local films it offers the published pair. Your own films replace
the sample before they are taken in. Film bytes are inlined in the app's script; opening a sample
needs no request.

## One real case

A local `on-this-machine/case/` folder may hold `front.png`, `side.png`, `bend-left.png`
and `bend-right.png` (each also accepts `.jpg` or `.jpeg`). Only `front` is required.
It is offered first as “Load sample X-rays”, before the numbered front films. Each film goes straight to its named place and uses the ordinary finders and fit.
Without this folder the sample control is unchanged. These files are inlined only in development
and the deliberate machine build, never in an ordinary production build.

An optional `case/case.json` may contain:

```json
{
  "sideFaces": "left",
  "credit": "Source name — licence and attribution"
}
```

`sideFaces` is `"left"` or `"right"`, the side of the picture the patient faces in the side film.
It supplies the facing direction without a prompt. The default is left.
`credit` is one line shown unchanged after “Films: ” in the stage caption, or in Place’s sheet
notes. A licence’s credit line belongs in `credit`. The credit leaves when these films are
replaced or the case is started over. Neither field is required; never put film names in `credit`.
