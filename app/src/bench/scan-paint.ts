import type { ScanTarget } from '@/auto-pass/find-replay';
import type { ScanFrame } from '@/auto-pass/live-scan';
import type { Quad } from '@/marks/mark-to-draw';
import type { ChainBody, PreviewTile, Px } from '@/shapes';
import { cellAt, cornerPatch, dissolveOrder, DISSOLVE_STEPS, readEvidence, unit, type Field } from './scan-field';

const pitch = 6;
type Pen = CanvasRenderingContext2D;
const corners = ({ sup, inf }: ChainBody): Quad => [sup.a, sup.b, inf.b, inf.a];

export interface Detail {
  target: ScanTarget;
  stage: 'crop' | 'detail' | 'corners' | 'outline';
}

/** A coarser grid averages film intensities and keeps the strongest
 * response per cell, so changing cell size cannot erase a narrow peak. */
function dotSheet(field: Field, tile: PreviewTile | undefined, model: boolean, side: boolean, span: number) {
  const { width, height, bands, grey } = field;
  const map = tile && readEvidence(field, tile);
  const grid = document.createElement('canvas');
  grid.width = Math.ceil(width / span);
  grid.height = Math.ceil(height / span);
  const pen = grid.getContext('2d');
  if (pen === null) return null;
  const samples = pen.createImageData(grid.width, grid.height);
  for (let y = 0, k = 0; y < height; y += span) {
    for (let x = 0; x < width; x += span, k += 4) {
      let weight = 0, sum = 0, n = 0;
      for (let j = y; j < Math.min(y + span, height); j++) {
        for (let i = x; i < Math.min(x + span, width); i++) {
          const index = j * width + i;
          weight = Math.max(weight, map?.[index] ?? 0);
          sum += grey[index] ?? 0;
          n++;
        }
      }
      const index = y * width + x;
      const detail = bands[2]?.[index] ?? 0;
      const pooled = bands[span === 3 ? 0 : span === 2 ? 1 : 2]?.[index] ?? 0;
      const value = unit(.38 * sum / n + .68 * pooled + .34 * detail);
      // Side channels peak at 1 in local windows. A steeper curve
      // keeps separate peaks visible where those windows overlap.
      const response = model ? side ? weight * weight : Math.sqrt(weight) : .22 * weight;
      const blue = unit(2 * response);
      samples.data[k] = (96 + 100 * value) * (1 - blue) + (26 + 76 * response) * blue;
      samples.data[k + 1] = (141 + 94 * value) * (1 - blue) + (105 + 109 * response) * blue;
      samples.data[k + 2] = 199 + 56 * value + 115 * response;
      samples.data[k + 3] = 255 * unit(value * (.62 + .38 * detail) + 2.2 * response);
    }
  }
  pen.putImageData(samples, 0, 0);

  const sheet = document.createElement('canvas');
  sheet.width = width * pitch;
  sheet.height = height * pitch;
  const ctx = sheet.getContext('2d');
  const stamp = document.createElement('canvas');
  const step = span * pitch;
  stamp.width = stamp.height = step;
  const dot = stamp.getContext('2d');
  if (ctx === null || dot === null) return null;
  dot.beginPath();
  dot.arc(step / 2, step / 2, step * (span === 1 ? .39 : .34), 0, 2 * Math.PI);
  dot.fill();
  ctx.imageSmoothingEnabled = false;
  // Crop the partial cell at the right and bottom without stretching the grid.
  ctx.drawImage(grid, 0, 0, grid.width * step, grid.height * step);
  ctx.globalCompositeOperation = 'destination-in';
  ctx.fillStyle = ctx.createPattern(stamp, 'repeat') ?? '#000';
  ctx.fillRect(0, 0, sheet.width, sheet.height);
  ctx.globalCompositeOperation = 'destination-over';
  ctx.fillStyle = map ? 'rgba(5, 15, 30, .78)' : 'rgba(5, 15, 30, .86)';
  ctx.fillRect(0, 0, sheet.width, sheet.height);
  return sheet;
}

// One palette per size, shared by every level. Finer cells keep more
// of the original luminance while the provisional blue recedes.
function palette(coarse: boolean) {
  return Array.from({ length: 64 }, (_, i) => {
    const light = i / 63;
    const channels = coarse
      ? [5 + 112 * light, 32 + 162 * light, 77 + 178 * light]
      : [11 + 181 * light, 25 + 204 * light, 54 + 201 * light];
    return 'rgb(' + channels.map(Math.round).join(',') + ')';
  });
}
const coarseBlue = palette(true), fineBlue = palette(false);

/** Resolve a patch in two sampled sizes, then cut through to the viewer's
 * original image. The grid stays fixed to film pixels even when crops overlap. */
function openPatch(ctx: Pen, field: Field, quad: Quad, stage: Detail['stage']) {
  const { x, y, half, turn } = cornerPatch(quad);
  const cos = Math.cos(turn), sin = Math.sin(turn);
  const [x0, y0] = cellAt(field, [x - half * 1.8, y - half * 1.8]);
  const [x1, y1] = cellAt(field, [x + half * 1.8, y + half * 1.8]);
  const { sx, sy, width, height, bands, grey } = field;
  const span = stage === 'crop' ? 3 : stage === 'detail' ? 2 : 1;
  const left = Math.max(0, x0 - x0 % span), top = Math.max(0, y0 - y0 % span);
  for (let j = top; j <= Math.min(y1, height - 1); j += span) {
    for (let i = left; i <= Math.min(x1, width - 1); i += span) {
      const dx = (i + span / 2) * sx - .5 - x, dy = (j + span / 2) * sy - .5 - y;
      const distance = Math.max(Math.abs(dx * cos + dy * sin), Math.abs(dy * cos - dx * sin)) / half;
      const index = j * width + i;
      const detail = bands[2]?.[index] ?? 0;
      if (distance > .85 + .6 * detail) continue;
      if (span > 1) {
        const value = unit(1.32 * (grey[index] ?? 0) + .32 * detail - .18);
        ctx.fillStyle = (span === 3 ? coarseBlue : fineBlue)[Math.round(63 * value)] ?? '#000';
      }
      ctx.globalAlpha = unit((span === 1 ? 1.45 : 1.1) + .55 * detail - distance);
      const block = span * pitch - (span > 1 ? 1 : 0);
      ctx.fillRect(i * pitch, j * pitch, block, block);
    }
  }
  ctx.globalAlpha = 1;
}

function points(ctx: Pen, field: Field, ink: string, positions: readonly Px[], size: number) {
  const r = size / 2;
  for (const [x, y] of positions) {
    const u = (x + .5) * pitch / field.sx, v = (y + .5) * pitch / field.sy;
    ctx.fillStyle = 'rgba(5, 13, 19, .86)';
    ctx.fillRect(u - r - 1, v - r - 1, size + 2, size + 2);
    ctx.fillStyle = ink;
    ctx.fillRect(u - r, v - r, size, size);
  }
}

// Clear whole runs of cells, including the backing between the dots.
// The overlay is registered to the viewer at the same pitch as dotSheet.
function clearCells(ctx: Pen, order: Uint8Array, width: number, through: number) {
  for (let row = 0; row < order.length; row += width) {
    const top = row / width * pitch;
    let start = 0;
    for (let x = 0; x <= width; x++) {
      if (x < width && (order[row + x] ?? 0) <= through) continue;
      if (x > start) ctx.clearRect(start * pitch, top, (x - start) * pitch, pitch);
      start = x + 1;
    }
  }
}

export function scanPainter(canvas: HTMLCanvasElement, field: Field, side: boolean) {
  const ctx = canvas.getContext('2d');
  if (ctx === null) return null;
  canvas.width = field.width * pitch;
  canvas.height = field.height * pitch;
  const ink = getComputedStyle(canvas).getPropertyValue('--scan-point').trim();
  let sheet: HTMLCanvasElement | null = null;
  let source: PreviewTile | undefined;
  let previousSpan = 0;
  let order: Uint8Array | undefined;
  return (frame: ScanFrame | undefined, details: readonly Detail[], overview: boolean, early: boolean, span: number, dissolve: number) => {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (dissolve === DISSOLVE_STEPS) return;
    if (!dissolve) order = undefined;
    const tile = (overview && frame?.overview) || frame?.response || frame?.edges;
    if (sheet === null || source !== tile || previousSpan !== span) {
      source = tile;
      previousSpan = span;
      sheet = dotSheet(field, tile, frame?.response !== undefined, side, span);
    }
    if (!sheet) return;
    ctx.drawImage(sheet, 0, 0);
    if (dissolve) {
      // All patches have reached their corners. Only erase the outer
      // field, before drawing the landmark points on top.
      order ??= dissolveOrder(field, details.map(({ target }) => target.quad));
      clearCells(ctx, order, field.width, dissolve);
    }
    if (!frame?.response && !details.length) {
      // The geometric finder supplies an edge map and a sampled path.
      if (frame?.bodies) for (const body of frame.bodies) points(ctx, field, ink, corners(body), 4);
      else if (frame?.line) {
        const stride = Math.max(1, Math.ceil(frame.line.length / 80));
        points(ctx, field, ink, frame.line.filter((_, i) => i % stride === 0), 3);
      }
    }
    // A trained film can finish while the geometric finder is still
    // processing the other two. Keep its real corners available in place.
    const pending = early ? frame?.corners?.filter(({ level }) =>
      !details.some(({ target }) => target.name === level) && !frame.bodies?.some((b) => b.level === level && b.inferred)) : undefined;
    // Draw the coarse crops first so adjacent, finished levels stay sharp.
    for (const { target, stage } of details) {
      if (stage !== 'crop' && stage !== 'detail') continue;
      const body = frame?.bodies?.find((b) => b.level === target.name);
      openPatch(ctx, field, body ? corners(body) : target.quad, stage);
    }
    ctx.globalCompositeOperation = 'destination-out';
    if (pending) {
      ctx.globalAlpha = .68;
      for (const quad of pending) {
        for (const pt of quad.corners) {
          const [i, j] = cellAt(field, pt);
          ctx.fillRect((i - 1) * pitch, (j - 1) * pitch, 3 * pitch, 3 * pitch);
        }
      }
      ctx.globalAlpha = 1;
    }
    for (const { target, stage } of details) {
      if (stage === 'corners' || stage === 'outline') openPatch(ctx, field, target.quad, stage);
    }
    ctx.globalCompositeOperation = 'source-over';
    if (pending) for (const quad of pending) points(ctx, field, ink, quad.corners, 3.5);
    for (const { target, stage } of details) {
      if (stage === 'outline') continue;
      const body = frame?.bodies?.find((b) => b.level === target.name);
      if (stage === 'corners' || early) points(ctx, field, ink, target.quad, stage === 'corners' ? 6.5 : 4);
      else if (body && !body.inferred) points(ctx, field, ink, corners(body), stage === 'detail' ? 5 : 3.5);
    }
  };
}
