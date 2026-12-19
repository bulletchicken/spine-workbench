// Builds the engine as part of the app: `cargo chores wasm` before Vite
// starts (the quicker wasm-dev profile for `vite`, release for `vite
// build`), and again in development whenever a Rust file under engine/
// changes, followed by a full page reload.
//
// ENGINE_PREBUILT=1 skips the start-up build and uses the engine already
// in src/engine-room/wasm-build/, as the root scripts and CI do after
// building it once.

import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Plugin } from 'vite';

const REPOSITORY = fileURLToPath(new URL('../..', import.meta.url));
const ENGINE_SOURCES = fileURLToPath(new URL('../../engine', import.meta.url));
const ENGINE_OUTPUT = fileURLToPath(new URL('../src/engine-room/wasm-build/wasm_bridge_bg.wasm', import.meta.url));

// Also check prebuilt engines. A local preview and a public build can
// run in the same checkout and share the generated wasm directory.
export function checkPublicEngine(bytes: Buffer) {
  if (bytes.includes('SWSIDE01')) {
    throw new Error('Private side weights in the public engine. Rebuild with pnpm engine.');
  }
  if (['/Users/', '/home/', '\\Users\\'].some((prefix) => bytes.includes(prefix))) {
    throw new Error('Personal build path in the public engine. Rebuild with pnpm engine.');
  }
}

export function engineBuild(): Plugin {
  let profile: '--dev' | '--release' = '--release';

  let local = false;
  return {
    name: 'engine-build',
    configResolved(config) {
      profile = config.command === 'serve' ? '--dev' : '--release';
      local = profile === '--dev' || config.mode === 'films-on-this-machine';
    },
    buildStart() {
      if (process.env.ENGINE_PREBUILT === '1') {
        if (!existsSync(ENGINE_OUTPUT)) {
          this.error('engine build: ENGINE_PREBUILT=1, but there is no engine in src/engine-room/wasm-build/');
        }
      } else {
        const args = ['chores', 'wasm', profile];
        if (local) args.push('--local');
        const built = spawnSync('cargo', args, { cwd: REPOSITORY, stdio: 'inherit' });
        if (built.error !== undefined) this.error(`engine build: cannot run cargo (${built.error.message})`);
        if (built.status !== 0) this.error('engine build: `cargo chores wasm` failed');
      }
      if (!local) checkPublicEngine(readFileSync(ENGINE_OUTPUT));
    },
    configureServer(server) {
      let running = false;
      let again = false;
      const rebuild = () => {
        if (running) {
          again = true;
          return;
        }
        running = true;
        const child = spawn('cargo', ['chores', 'wasm', '--dev'], { cwd: REPOSITORY, stdio: 'inherit' });
        child.on('close', (status) => {
          running = false;
          if (status === 0) server.ws.send({ type: 'full-reload' });
          else server.config.logger.error('engine build: `cargo chores wasm --dev` failed; the page keeps the last engine');
          if (again) {
            again = false;
            rebuild();
          }
        });
      };
      server.watcher.add(ENGINE_SOURCES);
      server.watcher.on('change', (path) => {
        if (path.startsWith(ENGINE_SOURCES) && path.endsWith('.rs')) rebuild();
      });
    },
  };
}
