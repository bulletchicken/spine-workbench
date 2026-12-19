// Copy only the named notices. Vite adds licences for the packages it
// actually bundled. The engine carries its own list from the Rust build.
import { readFileSync } from 'node:fs';
import type { Plugin } from 'vite';

export function releaseNotices(): Plugin {
  return {
    name: 'release-notices',
    apply: 'build',
    generateBundle() {
      const copy = (fileName: string, from = fileName) => {
        const source = readFileSync(new URL(from, new URL('../../', import.meta.url)));
        this.emitFile({ type: 'asset', fileName, source });
      };
      copy('LICENSE.txt', 'LICENSE');
      copy('NOTICE.txt', 'NOTICE');
      copy('third-party-licences/bodyparts3d-CC-BY-4.0.txt');
      copy('third-party-licences/geist-OFL.txt');
      copy('third-party-licences/geist-mono-OFL.txt');
      copy('third-party-licences/three-MIT.txt');
      copy('third-party-licences/engine.txt', 'app/src/engine-room/wasm-build/engine-licences.txt');
    },
  };
}
