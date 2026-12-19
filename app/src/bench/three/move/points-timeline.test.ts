import { expect, it } from 'vitest';
import { LENGTH, ORDER, sample, scriptFor } from './points-timeline';
import { cropPixels, cropWall, endplatePixels, fitBetweenFilms, flyWall, screenPoint, pairedWall, onWall } from './film-flight';
import { filmCamera, toFilm } from '@/spine-3d/placing/film-camera';
import { toScene } from '@/spine-3d/placing/scene-axes';
import { toCanvas } from '@/spine-3d/looking/lens';

it('finds and fills every bone in the fixed scattered order and leaves only the settled spine', () => {
  const anatomical = ['T1', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'T8', 'T9', 'T10', 'T11', 'T12', 'L1', 'L2', 'L3', 'L4', 'L5'];
  expect(new Set(ORDER).size).toBe(17);
  ORDER.forEach((level, i) => {
    const previous = ORDER[i - 1]; if (previous !== undefined) expect(Math.abs(anatomical.indexOf(level) - anatomical.indexOf(previous))).toBeGreaterThanOrEqual(3);
    expect(scriptFor(level).begins).toBe(660 + i * 66); expect(scriptFor(level).fills).toBe(2520 + i * 24);
    expect(sample(scriptFor(level).begins / LENGTH).bone(level).threads).toBe(0);
    expect(sample((scriptFor(level).begins + 840) / LENGTH).bone(level).lines).toBe(1);
    expect(sample(1).bone(level)).toMatchObject({ fill: 1, revealed: 1, lines: 1, drawing: 0, threads: 0, lift: 0 });
    // On Front alone a bone forms on its outline and has risen to the fit before its faces arrive.
    const { first, spread, rise, begins, fills } = scriptFor(level);
    expect(rise[0]).toBeGreaterThanOrEqual(spread[1]); expect(rise[0]).toBeGreaterThan(first);
    expect(begins + rise[0] + rise[1]).toBeLessThanOrEqual(fills);
  });
  expect(sample(1)).toMatchObject({ ownParts: false, hand: 1, shadow: 1, settle: 1, trips: { front: 1, side: 1, 'bend-left': 1, 'bend-right': 1 } });
  expect(sample(3440 / LENGTH).shadow).toBe(0);
  for (const p of [.8, .2, 1, 0]) expect(sample(p).bone('T9')).toEqual(sample(p).bone('T9'));
});

it('links each pole to the corresponding measured endplate, skipping levels without a side outline', () => {
  const locate = endplatePixels([
    { name: 'L1', quad: [[26, 10], [50, 18], [47, 38], [23, 30]] },
    { name: 'L2', quad: [[24, 41], [46, 40], [48, 60], [22, 61]] },
  ]);
  expect(locate('L1', true)).toEqual([38, 14]);
  expect(locate('L1', false)).toEqual([35, 34]);
  expect(locate('L2', false)).toEqual([35, 60.5]);
  expect(locate('T12', true)).toBeUndefined();
  expect(locate('L3', false)).toBeUndefined();
});

it('keeps the crop on film pixels and lands travelling wall corners exactly on the rail', () => {
  const placement = { size: { width: 100, height: 200 }, view: { quarterTurns: 0 as const, mirrored: false }, zoom: 2, pan: [-20, -40] as const };
  const frame = { x: 200, y: 50, width: 80, height: 160, placement };
  const camera = filmCamera({ mmPerPx: 1, mmPerPxVertical: null, quarterTurns: 0, imageRight: 'patient-left' }, [100, 200], [50, 100]);
  if (camera === null) throw new Error('no-camera');
  const pixels = cropPixels(frame), corners = cropWall(camera, pixels, -100);
  corners.forEach((corner, i) => { expect(toFilm(camera, corner)).toEqual(pixels[i]); });
  const view = { azimuth: 36, elevation: 12, perspective: .6, pxPerMm: [1.2, 1.2] as const, aim: [0, 0, 0] as const, aimAt: [400, 300] as const }, size = { width: 800, height: 600 };
  const projected = toCanvas(view, size, toScene(screenPoint(view, size, [33, 77], -380)));
  expect(projected.x).toBeCloseTo(33, 10); expect(projected.y).toBeCloseTo(77, 10);
  flyWall(corners, frame, view, size, 1).forEach((corner, i) => { const at = toCanvas(view, size, toScene(corner)); expect(at.x).toBeCloseTo(frame.x + (i === 1 || i === 2 ? frame.width : 0), 10); expect(at.y).toBeCloseTo(frame.y + (i >= 2 ? frame.height : 0), 10); });
});

it('frames the actual curve with equal clearance and scales down only on narrow screens', () => {
  const view = { azimuth: 26, elevation: 9, perspective: .7, pxPerMm: [1.2, 1.2] as const, aim: [0, 0, 0] as const, aimAt: [720, 390] as const };
  const size = { width: 1440, height: 800 };
  const framed = fitBetweenFilms(view, size, [640, 840]);
  expect(framed.view.aimAt).toEqual([700, 390]);
  expect(framed.view.pxPerMm).toEqual(view.pxPerMm);
  expect(framed.gap).toBe(116);
  expect(fitBetweenFilms(view, size, [690, 760]).gap).toBeLessThan(framed.gap);

  const phone = fitBetweenFilms(view, { ...size, width: 360 }, [640, 840]);
  expect(phone.gap).toBeCloseTo(.18 * 360);
  const half = 100 * phone.view.pxPerMm[0] / view.pxPerMm[0];
  expect(half).toBeLessThan(phone.gap);
  expect(phone.view.pxPerMm[1]).toBe(phone.view.pxPerMm[0]);
  expect(phone.view.aimAt[0] + half * .2).toBeCloseTo(180);
});

it.each([[1440, 900], [375, 720], [844, 390]])('keeps the side film on the right at %i × %i and registers the threads on both triangles', (width, height) => {
  const view = { azimuth: -36, elevation: 9, perspective: .7, pxPerMm: [1.2, 1.2] as const, aim: [10, 0, 0] as const, aimAt: [width / 2, height / 2] as const };
  const size = { width, height };
  const spineWidth = Math.min(width * .32, height * .23);
  const { gap } = fitBetweenFilms(view, size, [(width - spineWidth) / 2, (width + spineWidth) / 2]);
  for (const name of ['front', 'side'] as const) {
    const opening = { x: name === 'front' ? width * .1 : width * .54, y: height * .1, width: width * .36, height: height * .7, placement: { size, view: { quarterTurns: 0 as const, mirrored: false }, zoom: 1, pan: [0, 0] as const } };
    for (const progress of [0, .25, .5, .75, 1]) {
      const corners = pairedWall(name, view, size, opening, progress, gap);
      for (const point of corners) {
        const { x, y } = toCanvas(view, size, toScene(point));
        expect(x).toBeGreaterThan(name === 'front' ? 0 : width / 2);
        expect(x).toBeLessThan(name === 'front' ? width / 2 : width);
        expect(y).toBeGreaterThan(0);
        expect(y).toBeLessThan(height);
      }
      if (progress === 1) {
        const innerEdge = Math.min(...corners.map((point) =>
          Math.abs(toCanvas(view, size, toScene(point)).x - width / 2)));
        expect(innerEdge).toBeLessThanOrEqual(height * .14);
        expect(innerEdge).toBeGreaterThan(spineWidth / 2);
      }
      const pixels = [[30, 70], [30, 170], [230, 170], [230, 70]] as const;
      pixels.forEach((pixel, i) => {
        const projected = onWall(pixel, pixels, corners);
        expect(projected).not.toBeNull();
        projected?.forEach((v, j) => { expect(v).toBeCloseTo(corners[i]?.[j] ?? NaN); });
      });
      expect(onWall([40, 400], pixels, corners)).toBeNull();
    }
  }
});
