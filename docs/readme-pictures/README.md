# readme-pictures

The nine pictures in the root `README.md`, each drawn twice:
`<name>-light.svg` for GitHub's light theme and `<name>-dark.svg` for
its dark one. The README picks between them with a `<picture>` element.

One script draws all eighteen, with nothing but Python 3:

```sh
python3 docs/readme-pictures/make_pictures.py
```

Run it from the repository root, by hand; no build runs it. Every word
and number a picture shows sits near the top of `make_pictures.py`, and
each number is also written in the root README, so change the two
together. The same input always gives the same bytes.
