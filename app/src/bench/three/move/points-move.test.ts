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
import { type Vec3, length, sub } from '@/spine-3d/placing/vectors';
import type { FilmDriver, MoveFilm } from '../../Stage';
import { LENGTH } from './points-timeline';
import { pointsMove } from './points-move';

const size = { width: 1280, height: 800 };
const front = filmCamera({ mmPerPx: 1, mmPerPxVertical: null, quarterTurns: 0, imageRight: 'patient-left' }, [100, 200], [50, 100]);
// Side has its own scale and height on its film, and Find shows it at its own zoom and pan.
const side = filmCamera({ mmPerPx: .8, mmPerPxVertical: null, quarterTurns: 0, imageRight: 'anterior' }, [120, 220], [60, 90]);

function film(camera: FilmCamera, x: number, zoom: number, pan: Px): MoveFilm {
  const filmSize = { width: camera.size[0], height: camera.size[1] }, placement = { size: filmSize, view: { quarterTurns: 0 as const, mirrored: false }, zoom, pan };
  return { film: { size: filmSize, pixels: new Uint16Array(filmSize.width * filmSize.height), thumbnail: new Uint8Array(), outlines: [], names: false, on: null, only: null, frame: { kind: 'whole' }, light: null }, opening: { x, y: 100, width: 280, height: 560, corner: 20, placement }, rail: { x: 40, y: 200 + x / 4, width: 66, height: 132, corner: 10, placement: { ...placement, zoom: zoom / 4 } } };
}

it('stands both walls on their Find rectangles and keeps Side level with Front through the swing', () => {
  if (front === null || side === null) throw new Error('no-camera');
  const sources = { front: film(front, 500, 2.8, [0, 0]), side: film(side, 800, 2.2, [-10, -30]) };
  const from = viewAlongFilm(front, { pxPerFilmPx: 2.8, firstPixelAt: [501.4, 101.4] });
  const rest: View = { azimuth: 34, elevation: 14, perspective: 1, pxPerMm: [1, 1], aim: [0, 170, 0], aimAt: [640, 400] };
  const placed: Record<string, { corners: readonly Vec3[]; pixels: readonly Px[] }> = {};
  const sets = { front: vi.fn(), side: vi.fn() };
  const wall = (name: 'front' | 'side', camera: FilmCamera) => ({ camera, plane: () => filmPlane(camera, -30), values: () => ({ strength: 0, out: null, corner: 8, hinge: 1 }), set: sets[name], show: vi.fn(), marks: vi.fn(),
    place: (corners: readonly Vec3[] | null, pixels: readonly Px[]) => { placed[name] = { corners: corners ?? [], pixels }; } }) as unknown as FilmWall;
  const walls = { front: wall('front', front), side: wall('side', side) };
  let view = from;
  const stage = { size: () => size, bounds: () => ({ low: [-40, 0, -20], high: [40, 400, 20] }), film: (name: 'front' | 'side') => walls[name], setView: (next: View) => { view = next; }, toCanvas: (point: Vec3) => toCanvas(view, size, point) } as unknown as Stage;
  const spine = { levels: ['T1'], formation: { script: vi.fn(), press: vi.fn(), threads: vi.fn(), time: vi.fn() }, set: vi.fn(), setSpine: vi.fn() } as unknown as DrawnSpine;
  const films = { moveFilm: (name: string) => name === 'front' || name === 'side' ? sources[name] : null } as unknown as FilmDriver;
  const canvas = { getBoundingClientRect: () => ({ x: 0, y: 0, width: size.width, height: size.height }) } as unknown as HTMLCanvasElement;
  const move = pointsMove(stage, spine, films, canvas, from, rest);

  move.set(0);
  for (const name of ['front', 'side'] as const) {
    const { x, y, width, height } = sources[name].opening;
    expect(placed[name]?.corners).toHaveLength(4);
    placed[name]?.corners.forEach((corner, i) => {
      const at = toCanvas(view, size, toScene(corner));
      expect(Math.abs(at.x - (x + (i === 1 || i === 2 ? width : 0)))).toBeLessThanOrEqual(.5);
      expect(Math.abs(at.y - (y + (i >= 2 ? height : 0)))).toBeLessThanOrEqual(.5);
    });
  }
  // The Side wall starts on the crop its tile showed, so the hand-over changes nothing on screen.
  const shownSide = placed.side?.pixels;
  // Each sheet starts with its tile's rounding, 20 px on the page.
  const rounding = (name: 'front' | 'side') => (sets[name].mock.lastCall?.[0] as { corner: number }).corner;
  expect(rounding('front') * from.pxPerMm[0]).toBeCloseTo(20, 6);
  expect(rounding('side') * from.pxPerMm[0]).toBeCloseTo(20, 6);

  for (const ms of [0, 80, 200, 320, 480, 640, 900]) {
    move.set(ms / LENGTH);
    const [f, s] = [placed.front?.corners ?? [], placed.side?.corners ?? []];
    for (const i of [0, 1, 2, 3]) expect(s[i]?.[2]).toBeCloseTo(f[i < 2 ? 0 : 3]?.[2] ?? NaN, 6);
  }
  expect(rounding('side')).toBeCloseTo(1.5, 6);
  // Once swung, the picture has re-registered: Side's rows at Front's heights, an even zoom of what it showed.
  const registered = placed.side?.pixels ?? [];
  expect(registered).not.toEqual(shownSide);
  const [a, b, c] = registered;
  const [sa, sb, sc] = shownSide ?? [];
  if (a === undefined || b === undefined || c === undefined || sa === undefined || sb === undefined || sc === undefined) throw new Error('no-crop');
  expect((b[0] - a[0]) / (c[1] - a[1])).toBeCloseTo((sb[0] - sa[0]) / (sc[1] - sa[1]), 10);
  expect((a[0] + b[0]) / 2).toBeCloseTo((sa[0] + sb[0]) / 2, 10);
  // Landed on the rail, each sheet has the rail tile's rounding, 10 px on the page, so the rail film takes over unseen.
  move.set(4000 / LENGTH);
  for (const name of ['front', 'side'] as const) {
    const [top, right] = placed[name]?.corners ?? [];
    if (top === undefined || right === undefined) throw new Error('no-corners');
    expect(rounding(name) * sources[name].rail.width / length(sub(right, top))).toBeCloseTo(10, 6);
  }
});
