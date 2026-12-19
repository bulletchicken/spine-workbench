import { afterEach, expect, it } from 'vitest';
import { liveScan } from '@/auto-pass/live-scan';
import type { Quad } from '@/marks/mark-to-draw';
import { floatToHalf } from '@/film-viewer/gpu/half-float';
import { scanField, cornerPatch, readEvidence, dissolveOrder, dissolveStep, DISSOLVE_STEPS } from './scan-field';

afterEach(() => { liveScan.clear(); });

it('pools the actual film at multiple scales and preserves local detail', () => {
  const size = { width: 40, height: 60 };
  const pixels = new Uint16Array(40 * 60);
  expect(scanField(pixels, size).bands[0]?.some(Boolean)).toBe(false);
  for (const column of [10, 26]) {
    for (let i = 0; i < pixels.length; i++) pixels[i] = i % 40 < column ? 0 : floatToHalf(.8);
    const field = scanField(pixels, size);
    expect(field.bands).toHaveLength(3);
    expect(field.bands[2]?.[column - 1]).toBeGreaterThan(0);
    expect(field.bands[2]?.[column - 2]).toBe(0);
  }
  const large = scanField(new Uint16Array(1600 * 200), { width: 1600, height: 200 });
  expect(large.grey).toHaveLength(192 * 24);
});

it('registers cropped and turned worker samples in the film, including peaks between display cells', () => {
  const field = scanField(new Uint16Array(384 * 768), { width: 384, height: 768 });
  const values = readEvidence(field, {
    width: 2, height: 3, origin: [42, 100], stepAcross: [0, -1], stepDown: [1, 0],
    encoding: 'unit', data: new Uint8Array([100, 230, 60, 12, 255, 20]),
  });
  expect(values[25 * field.width + 10]).toBeCloseTo(100 / 255);
  expect(values[24 * field.width + 10]).toBeCloseTo(230 / 255);
  expect(values[25 * field.width + 11]).toBe(1);
  expect(values.filter(Boolean)).toHaveLength(4);
});

it('keeps side padding outside the film and scales up coarse previews', () => {
  const field = scanField(new Uint16Array(80), { width: 8, height: 10 });
  const values = readEvidence(field, {
    width: 2, height: 1, origin: [-3, 3], stepAcross: [4, 0], stepDown: [0, 4],
    encoding: 'unit', data: new Uint8Array([255, 60]),
  });
  expect(Math.max(...values)).toBeCloseTo(60 / 255);
  expect(values.filter(Boolean)).toHaveLength(12);
});

it('centres the corner crop at the four-point mean and turns it along the endplates', () => {
  expect(cornerPatch([[12, 5], [12, 15], [6, 15], [6, 5]])).toEqual({ x: 9, y: 10, half: 8.5, turn: Math.PI / 2 });
  expect(cornerPatch([[1, 1], [1, 1], [1, 1], [1, 1]]).half).toBeCloseTo(3.4);
});

it('retains the overview and the latest response separately from other film evidence', () => {
  const overview = { width: 1, height: 1, origin: [0, 0], stepAcross: [1, 0], stepDown: [0, 1], encoding: 'unit', data: new Uint8Array([96]) } satisfies import('@/shapes').PreviewTile;
  const crop = { ...overview, data: new Uint8Array([240]) };
  const frame = { kind: 'evidence', stage: 'evidence', film: 'front', map: 'model-response', step: 1, steps: 2, final: false, scaleMm: null, tile: overview } as const;
  liveScan.receive(frame);
  const first = liveScan.read('front');
  liveScan.receive({ ...frame, step: 2, final: true, tile: crop });
  expect(first?.response).toBe(overview);
  expect(liveScan.read('front')).toMatchObject({ overview, response: crop });
  expect(liveScan.read('front')?.overviewAt).toBeTypeOf('number');
  expect(liveScan.read('side')).toBeUndefined();
});

it('holds only the latest provisional geometry per film and drops it between visits', () => {
  liveScan.receive({ kind: 'centre-line', stage: 'centre-line', film: 'side', refined: false, points: [[1, 3]] });
  liveScan.receive({ kind: 'centre-line', stage: 'centre-line', film: 'front', refined: false, points: [[2, 5]] });
  liveScan.receive({ kind: 'centre-line', stage: 'centre-line', film: 'side', refined: true, points: [[3, 4]] });
  expect(liveScan.read('front')?.line).toEqual([[2, 5]]);
  expect(liveScan.read('side')?.line).toEqual([[3, 4]]);
  liveScan.clear();
  expect(liveScan.read('front')).toBeUndefined();
  expect(liveScan.read('side')).toBeUndefined();
});

it('clears whole cells from each curved section out to the perimeter without reshuffling', () => {
  const field = scanField(new Uint16Array(240 * 360), { width: 240, height: 360 });
  const box = (x: number, y: number): Quad => [[x - 8, y - 4], [x + 8, y - 4], [x + 8, y + 4], [x - 8, y + 4]];
  const outlines = [box(70, 95), box(160, 260)];
  const order = dissolveOrder(field, outlines);
  expect(order).toEqual(dissolveOrder(field, [...outlines].reverse()));
  const at = (x: number, y: number) => order[Math.floor(y / field.sy) * field.width + Math.floor(x / field.sx)] ?? 0;
  expect(at(70, 95)).toBeLessThan(at(160, 95));
  expect(at(160, 260)).toBeLessThan(at(70, 260));
  expect(at(70, 95)).toBeLessThan(at(0, 95));
  expect(at(160, 260)).toBeLessThan(at(239, 260));
  expect(Math.min(...order)).toBe(1);
  expect(Math.max(...order)).toBe(DISSOLVE_STEPS);
  expect(new Set(order).size).toBe(DISSOLVE_STEPS);
  // Most touching cells leave together, with some broken edges in both directions.
  for (const stride of [1, field.width]) {
    let together = 0, pairs = 0;
    for (let i = stride; i < order.length; i++) {
      if (stride === 1 && i % field.width === 0) continue;
      if (order[i] === order[i - stride]) together++;
      pairs++;
    }
    expect(together / pairs).toBeGreaterThan(.5);
    expect(together / pairs).toBeLessThan(.9);
  }
});

it('clears a film without its own outlines from the centre, even at tiny sizes', () => {
  const field = scanField(new Uint16Array(80 * 60), { width: 80, height: 60 });
  const order = dissolveOrder(field, []);
  expect(order[30 * 80 + 40]).toBeLessThan(order[0] ?? 0);
  expect(dissolveOrder(scanField(new Uint16Array(1), { width: 1, height: 1 }), [])[0]).toBeGreaterThan(0);
});

it('steps out in one direction and clears the last cells before labels appear', () => {
  const beats = Array.from({ length: 601 }, (_, i) => dissolveStep(280 - i, 210, 320));
  expect([...new Set(beats)]).toEqual(Array.from({ length: DISSOLVE_STEPS + 1 }, (_, i) => i));
  expect(beats).toEqual([...beats].sort((a, b) => a - b));
  expect(dissolveStep(Infinity, 210, 320)).toBe(0);
  expect(dissolveStep(-300, 210, 320)).toBe(DISSOLVE_STEPS);
});
