# Security and privacy

## Report a problem privately

Use [GitHub’s private vulnerability report form](https://github.com/bulletchicken/spine-workbench/security/advisories/new).
Include the commit or release, browser, steps to reproduce, expected behaviour
and observed impact. Reproduce the problem with the published sample or a
generated fixture. Keep patient data, credentials, case files, private
weights and unredacted screenshots out of reports, logs and public issues.

For a suspected disclosure, describe where it occurred and what kind of
data was involved. If a credential was exposed, [revoke or rotate it promptly](https://docs.github.com/en/code-security/secret-scanning/working-with-secret-scanning-and-push-protection/remediating-a-leaked-secret).
A later commit cannot revoke an exposed credential or remove earlier copies.

## What stays local

ModeL4 is an educational project. The production app loads static files
and the engine from its own origin. It processes films in browser workers.
The host can see ordinary requests for site assets. The app has no service
for uploading films, training on them or storing cases on a server.

Saved `.spinecase` files contain the images. Names, dates and identifiers
can be visible in the pixels even after metadata is removed. Protect these
files, screenshots, browser traces and any copies in synced folders.

The [front model](engine/trained-finder/weights/README.md) is public. Anyone
who can load the app also has its compiled weights. The training images,
original checkpoints, optional side weights and local samples stay outside
the public build. Never expose a development server or local preview to
untrusted clients. Local builds can contain those samples and side weights.

## Publish a static build

1. Use a clean checkout and the [pinned tools](CONTRIBUTING.md#setting-up).
   Run `pnpm install --frozen-lockfile`, `pnpm build` and
   `pnpm --filter ./proving-ground browser` with Playwright installed.
2. Serve only `app/dist/` over HTTPS. Keep the notices, licence files and
   sample credits. Never deploy the workspace, a development server or
   `app/films-on-this-machine/dist/`.
3. Apply the response headers in the generated `app/dist/_headers` to
   **every file**. If the host ignores this file, configure equivalent
   headers directly. Check the actual responses for the page and each
   worker. The page’s meta tag alone cannot govern a [worker script](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy#csp_in_workers).
4. Serve WebAssembly as `application/wasm` and scripts as JavaScript.
   Verify the published sample, Find, 3D and case export on the hosted
   build. Check the browser network panel for unexpected requests.

The [build checks](proving-ground/in-the-browser/no-network/) cover the
local production preview. A hosting provider can change headers, inject
scripts or serve stale files. Recheck after changing the host or its settings.
