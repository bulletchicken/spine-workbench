import { halfFloatValues } from '@/film-viewer/gpu/half-float';
import type { FilmSize } from '@/film-viewer/film-space';
import type { PreviewTile, Px } from '@/shapes';
import type { Quad } from '@/marks/mark-to-draw';

export const unit = (n: number) => Math.min(1, Math.max(0, n));
/** A small multi-resolution representation of the open film. Sample each
 * cell at four locations, then pool neighbours at three receptive fields. */
export function scanField(pixels: Uint16Array, size: FilmSize) {
  const step = Math.max(1, Math.max(size.width, size.height) / 192);
  const width = Math.max(1, Math.round(size.width / step)), height = Math.max(1, Math.round(size.height / step));
  const sx = size.width / width, sy = size.height / height;
  const grey = new Float32Array(width * height), values = halfFloatValues();
  const at = (x: number, y: number) => values[pixels[Math.floor(y * sy) * size.width + Math.floor(x * sx)] ?? 0] ?? 0;
  for (let y = 0, i = 0; y < height; y++) {
    for (let x = 0; x < width; x++, i++) {
      grey[i] = (at(x + .25, y + .25) + at(x + .75, y + .25) + at(x + .25, y + .75) + at(x + .75, y + .75)) / 4;
    }
  }
  const bands = [4, 2, 1].map((span) => {
    const band = new Float32Array(grey.length);
    for (let y = 0; y < height; y += span) {
      for (let x = 0; x < width; x += span) {
        let sum = 0, n = 0;
        const endX = Math.min(x + span, width), endY = Math.min(y + span, height);
        for (let j = y; j < endY; j++) for (let i = x; i < endX; i++) {
          sum += grey[j * width + i] ?? 0;
          n++;
        }
        const a = (i: number, j: number) => grey[Math.max(0, Math.min(height - 1, j)) * width + Math.max(0, Math.min(width - 1, i))] ?? 0;
        const dx = a(x + span, y) - a(x - span, y), dy = a(x, y + span) - a(x, y - span);
        const response = unit(.48 * sum / n + .63 * Math.sqrt(Math.min(1, 3 * Math.hypot(dx, dy))));
        for (let j = y; j < endY; j++) band.fill(response, j * width + x, j * width + endX);
      }
    }
    return band;
  });
  return { width, height, sx, sy, bands, grey };
}

export type Field = ReturnType<typeof scanField>;

/** Read the worker's samples in film coordinates. A preview can be cropped,
 * downsampled, rotated or reversed with respect to the displayed film. */
export function readEvidence(field: Field, tile: PreviewTile) {
  const [ox, oy] = tile.origin, [ax, ay] = tile.stepAcross, [bx, by] = tile.stepDown;
  const det = ax * by - ay * bx;
  const evidence = new Float32Array(field.width * field.height);
  if (!det || tile.encoding === 'signed-pair') return evidence;
  for (let i = 0; i < evidence.length; i++) {
    const x = (i % field.width + .5) * field.sx - .5 - ox;
    const y = (Math.floor(i / field.width) + .5) * field.sy - .5 - oy;
    const col = Math.round((x * by - y * bx) / det), row = Math.round((y * ax - x * ay) / det);
    if (col >= 0 && row >= 0 && col < tile.width && row < tile.height)
      evidence[i] = (tile.data[row * tile.width + col] ?? 0) / 255;
  }
  // A crop can have finer spacing than the display. Keep its peaks
  // even when no display cell centre lands on the winning sample.
  for (let row = 0; row < tile.height; row++) {
    for (let col = 0; col < tile.width; col++) {
      const value = tile.data[row * tile.width + col];
      if (!value) continue;
      const x = Math.floor((ox + col * ax + row * bx + .5) / field.sx);
      const y = Math.floor((oy + col * ay + row * by + .5) / field.sy);
      if (x < 0 || y < 0 || x >= field.width || y >= field.height) continue;
      const index = y * field.width + x;
      evidence[index] = Math.max(evidence[index] ?? 0, value / 255);
    }
  }
  return evidence;
}

/** Same square as the front corner pass (trained-finder/corners/patch).
 * Other finders use the same framing for the enlarged detail in the UI. */
export function cornerPatch([a, b, c, d]: Quad) {
  const dx = (b[0] - a[0] + c[0] - d[0]) / 2, dy = (b[1] - a[1] + c[1] - d[1]) / 2;
  const x = (a[0] + b[0] + c[0] + d[0]) / 4, y = (a[1] + b[1] + c[1] + d[1]) / 4;
  const half = .85 * Math.max(4, Math.hypot(dx, dy));
  return { x, y, half, turn: Math.atan2(dy, dx) };
}

export function cellAt(field: Field, [x, y]: Px) {
  return [Math.floor((x + .5) / field.sx), Math.floor((y + .5) / field.sy)] as const;
}

// The last corner samples and the existing hold leave room for eleven
// distinct changes, with one beat of clear film before the labels arrive.
export const DISSOLVE_STEPS = 11;

export function dissolveStep(untilOutline: number, corners: number, hold: number) {
  const elapsed = corners - untilOutline;
  const progress = unit(elapsed / Math.max(1, corners + hold));
  return Math.min(DISSOLVE_STEPS, Math.floor(progress * (DISSOLVE_STEPS + 1)));
}

/** Each cell leaves once. Distance is relative to the film edge so a
 * short or off-centre detection still clears the whole picture. */
export function dissolveOrder(field: Field, outlines: readonly Quad[]) {
  const { width, height, sx, sy } = field;
  const patches = outlines.map(cornerPatch);
  const order = new Uint8Array(width * height);
  // Stable across frames and camera moves. Only the exit order varies.
  const scatter = (x: number, y: number) => {
    let n = Math.imul(x + 1, 374761393) ^ Math.imul(y + 1, 668265263);
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296 - .5;
  };
  // Keep most 3 by 3 blocks intact, with shared timing across neighbouring
  // blocks and a few individual specks that come away early or late.
  const block = 3;
  for (let j = 0; j < height; j += block) {
    for (let i = 0; i < width; i += block) {
      const endX = Math.min(width, i + block), endY = Math.min(height, j + block);
      const x = (i + endX) / 2 * sx, y = (j + endY) / 2 * sy;
      const edge = Math.min(x, width * sx - x, y, height * sy - y);
      let inside = Infinity;
      for (const patch of patches) {
        const dx = x - .5 - patch.x, dy = y - .5 - patch.y;
        inside = Math.min(inside, Math.sqrt(dx * dx + dy * dy) - patch.half);
      }
      // A searched film can have no retained outlines of its own.
      if (!patches.length) inside = Math.hypot(x - width * sx / 2, y - height * sy / 2);
      const distance = Math.max(0, inside);
      const chunk = scatter(Math.floor((i + 1) / 9), Math.floor((j + 4) / 9));
      const piece = scatter(i / block, j / block);
      const progress = distance / (distance + edge) + .45 * chunk + .32 * piece;
      for (let v = j; v < endY; v++) {
        for (let u = i; u < endX; u++) {
          const speck = scatter(u, v);
          const offset = Math.abs(speck) > .44 ? .33 * speck : 0;
          order[v * width + u] = 1 + Math.round(unit(progress + offset) * (DISSOLVE_STEPS - 1));
        }
      }
    }
  }
  return order;
}
