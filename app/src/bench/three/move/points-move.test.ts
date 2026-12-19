import { expect, it, vi } from 'vitest';
import type { Stage } from '@/spine-3d/scene/stage';
import type { DrawnSpine } from '@/spine-3d/scene/drawn-spine';
import type { FilmWall } from '@/spine-3d/scene/film-wall';
import { filmCamera, type FilmCamera, type Px } from '@/spine-3d/placing/film-camera';
import { filmPlane } from '@/spine-3d/placing/film-plane';
import { viewAlongFilm } from '@/spine-3d/looking/framing';
import { toCanvas } from '@/spine-3d/looking/lens';
import type { View } from '@/spine-3d/looking/view';
import { toScene } from '@/spine-3d/placing/scene-axes';
import type { Vec3 } from '@/spine-3d/placing/vectors';
import type { FilmDriver, MoveFilm } from '../../Stage';
import { cropPixels } from './film-flight';
import { LENGTH } from './points-timeline';
import { pointsMove } from './points-move';

const size = { width: 1280, height: 800 };
const front = filmCamera({ mmPerPx: 1, mmPerPxVertical: null, quarterTurns: 0, imageRight: 'patient-left' }, [100, 200], [50, 100]);
// Side has its own scale and height on its film, and Find shows it at its own zoom and pan.
const side = filmCamera({ mmPerPx: .8, mmPerPxVertical: null, quarterTurns: 0, imageRight: 'anterior' }, [120, 220], [60, 90]);

function film(camera: FilmCamera, x: number, zoom: number, pan: Px): MoveFilm {
  const filmSize = { width: camera.size[0], height: camera.size[1] }, placement = { size: filmSize, view: { quarterTurns: 0 as const, mirrored: false }, zoom, pan };
  return { film: { size: filmSize, pixels: new Uint16Array(filmSize.width * filmSize.height), thumbnail: new Uint8Array(), outlines: [], names: false, on: null, only: null, frame: { kind: 'whole' } }, opening: { x, y: 100, width: 280, height: 560, placement }, rail: { x: 40, y: 200 + x / 4, width: 66, height: 132, placement: { ...placement, zoom: zoom / 4 } } };
}

it('hands off both crops to their walls, keeps the fitted spine between them and lands on the rail', () => {
  if (front === null || side === null) throw new Error('no-camera');
  const sources = { front: film(front, 500, 2.8, [0, 0]), side: film(side, 800, 2.2, [-10, -30]) };
  const from = viewAlongFilm(front, { pxPerFilmPx: 2.8, firstPixelAt: [501.4, 101.4] });
  const rest: View = { azimuth: 34, elevation: 14, perspective: 1, pxPerMm: [1, 1], aim: [0, 170, 0], aimAt: [640, 400] };
  const placed: Record<string, { corners: readonly Vec3[]; pixels: readonly Px[] }> = {};
  const wall = (name: 'front' | 'side', camera: FilmCamera) => ({ camera, plane: () => filmPlane(camera, -30), values: () => ({ strength: 0, out: null, corner: 8, hinge: 1 }), set: vi.fn(), show: vi.fn(), marks: vi.fn(),
    place: (corners: readonly Vec3[] | null, pixels: readonly Px[]) => { placed[name] = { corners: corners ?? [], pixels }; } }) as unknown as FilmWall;
  const walls = { front: wall('front', front), side: wall('side', side) };
  let view = from;
  const stage = { size: () => size, bounds: () => ({ low: [-40, 0, -20], high: [40, 400, 20] }), film: (name: 'front' | 'side') => walls[name], setView: (next: View) => { view = next; }, toCanvas: (point: Vec3) => toCanvas(view, size, point) } as unknown as Stage;
  const spine = { levels: ['T1'], formation: { extent: () => [540, 740], script: vi.fn(), press: vi.fn(), threads: vi.fn(), time: vi.fn() }, set: vi.fn(), setSpine: vi.fn() } as unknown as DrawnSpine;
  const films = { moveFilm: (name: string) => name === 'front' || name === 'side' ? sources[name] : null } as unknown as FilmDriver;
  const canvas = { getBoundingClientRect: () => ({ x: 0, y: 0, width: size.width, height: size.height }) } as unknown as HTMLCanvasElement;
  const move = pointsMove(stage, spine, films, canvas, from, rest);

  const names = ['front', 'side'] as const;
  function expectHandoff(where: 'opening' | 'rail') {
    for (const name of names) {
      const target = sources[name][where];
      const { x, y, width, height } = target;
      const pixels = cropPixels(target);
      expect(placed[name]?.pixels).toHaveLength(4);
      placed[name]?.pixels.forEach(([u, v], i) => {
        expect(u).toBeCloseTo(pixels[i]?.[0] ?? NaN, 6);
        expect(v).toBeCloseTo(pixels[i]?.[1] ?? NaN, 6);
      });
      expect(placed[name]?.corners).toHaveLength(4);
      placed[name]?.corners.forEach((corner, i) => {
        const at = toCanvas(view, size, toScene(corner));
        expect(Math.abs(at.x - (x + (i === 1 || i === 2 ? width : 0)))).toBeLessThanOrEqual(.5);
        expect(Math.abs(at.y - (y + (i >= 2 ? height : 0)))).toBeLessThanOrEqual(.5);
      });
    }
  }
  move.set(0);
  expectHandoff('opening');
  for (const ms of [80, 320, 640, 900, 2450, 3000]) {
    move.set(ms / LENGTH);
    const xs = (name: string) => placed[name]?.corners.map((p) => toCanvas(view, size, toScene(p)).x) ?? [];
    expect(Math.max(...xs('front'))).toBeLessThan(Math.min(...xs('side')));
    expect(placed.front?.corners).toHaveLength(4);
    expect(placed.side?.corners).toHaveLength(4);
  }
  move.set(1);
  expectHandoff('rail');
  move.clear();
  expect(placed.front?.corners).toHaveLength(0);
  expect(placed.side?.corners).toHaveLength(0);
});
