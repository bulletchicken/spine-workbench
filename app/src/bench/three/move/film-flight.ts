import { filmSpace } from '@/film-viewer/film-space';
import type { FilmCamera, Px } from '@/spine-3d/placing/film-camera';
import { fromFilm } from '@/spine-3d/placing/film-camera';
import { eyeDistance } from '@/spine-3d/looking/lens';
import { type View, type CanvasSize, viewAxes } from '@/spine-3d/looking/view';
import { toPatient, toScene } from '@/spine-3d/placing/scene-axes';
import { type Vec3, add, dot, mix, scale, sub } from '@/spine-3d/placing/vectors';
import type { MarkToDraw } from '@/marks/mark-to-draw';
import type { MoveFilm } from '../../Stage';

const FILM_SINK = 380;

export function cropPixels(frame: MoveFilm['opening']): Px[] {
  const space = filmSpace(frame.placement);
  return [[0, 0], [frame.width, 0], [frame.width, frame.height], [0, frame.height]].map(([x = 0, y = 0]) => space.toFilm([x, y]));
}
export function cropWall(camera: FilmCamera, pixels: readonly Px[], out: number): Vec3[] {
  return pixels.map((pixel) => fromFilm(camera, pixel, out));
}
/** Inverse projection onto a plane parallel to the screen at a known depth. */
export function screenPoint(view: View, size: CanvasSize, pixel: Px, depth: number): Vec3 {
  const axes = viewAxes(view.azimuth, view.elevation), distance = eyeDistance(view, size);
  const grown = distance === null ? 1 : (distance - depth) / distance;
  return toPatient(add(add(add(view.aim, scale(axes.right, (pixel[0] - view.aimAt[0]) / view.pxPerMm[0] * grown)), scale(axes.up, -(pixel[1] - view.aimAt[1]) / view.pxPerMm[1] * grown)), scale(axes.toViewer, depth)));
}
export function flyWall(corners: readonly Vec3[], rail: MoveFilm['rail'], view: View, size: CanvasSize, progress: number): Vec3[] {
  const axes = viewAxes(view.azimuth, view.elevation);
  const near = corners.reduce((sum, point) => sum + dot(sub(toScene(point), view.aim), axes.toViewer), 0) / Math.max(1, corners.length);
  return corners.map((point, i) => {
    const x = i === 1 || i === 2 ? rail.width : 0, y = i >= 2 ? rail.height : 0;
    return mix(point, screenPoint(view, size, [rail.x + x, rail.y + y], near - FILM_SINK), progress);
  });
}

/** Centre the projected curve once before the build. Allow a small
 * margin on each side of the furthest points, including the processes.
 * Only a narrow screen or a very wide curve needs a smaller scale. */
export function fitBetweenFilms(view: View, size: CanvasSize, [left, right]: readonly [number, number]) {
  const width = Math.max(0, right - left);
  const room = size.width * .18;
  const padding = Math.min(size.width * .028, size.height * .02);
  const scale = Math.min(1, 2 * (room - padding) / Math.max(1, width));
  const offset = (left + right) / 2 - view.aimAt[0];
  const centred: View = {
    ...view,
    aimAt: [size.width / 2 - offset * scale, view.aimAt[1]],
    pxPerMm: [view.pxPerMm[0] * scale, view.pxPerMm[1] * scale],
  };
  const gap = Math.min(room, Math.max(size.height * .107, width / 2 * scale + padding));
  return { view: centred, gap };
}

/** Keep the two source images on their original sides, with room for the fit between them.
 * Set the frame in screen space, then unproject the near and far edges individually. */
export function pairedWall(name: 'front' | 'side', view: View, size: CanvasSize, opening: MoveFilm['opening'], stand: number, gap: number): Vec3[] {
  const direction = name === 'front' ? -1 : 1;
  const h = Math.min(size.height * .78, size.width * .72);
  const w = Math.min(h * .42, size.width * .46 - gap);
  return [0, 1, 2, 3].map((i) => {
    const right = i === 1 || i === 2, outer = (name === 'side') === right;
    const x = size.width / 2 + direction * (gap + (outer ? w : 0));
    const y = size.height * .47 + (i >= 2 ? 1 : -1) * h * (outer ? .5 : .43);
    const startX = opening.x + (right ? opening.width : 0), startY = opening.y + (i >= 2 ? opening.height : 0);
    return screenPoint(view, size, [startX + (x - startX) * stand, startY + (y - startY) * stand], -30 - (outer ? 0 : stand * 125));
  });
}

/** The fitted spine can have more levels than the source image. Only
 * an actual outline can anchor a thread on a paired wall. */
export function endplatePixels(outlines: readonly Pick<MarkToDraw, 'name' | 'quad'>[]) {
  const middle = (a: Px, b: Px): Px => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const ends = new Map(outlines.map(({ name, quad: [a, b, c, d] }) =>
    [name, { upper: middle(a, b), lower: middle(c, d) }] as const));
  return (level: string, upper: boolean) => ends.get(level)?.[upper ? 'upper' : 'lower'];
}

/** Undo the film crop and interpolate on the same two triangles as FilmWall's UVs. */
export function onWall(pixel: Px, pixels: readonly Px[], corners: readonly Vec3[]): Vec3 | null {
  const [a, b, , d] = pixels, [tl, tr, br, bl] = corners;
  if (!a || !b || !d || !tl || !tr || !br || !bl) return null;
  const x = pixel[0] - a[0], y = pixel[1] - a[1], ux = b[0] - a[0], uy = b[1] - a[1], vx = d[0] - a[0], vy = d[1] - a[1];
  const determinant = ux * vy - uy * vx;
  if (Math.abs(determinant) < 1e-8) return null;
  const u = (x * vy - y * vx) / determinant, v = (y * ux - x * uy) / determinant;
  if (u < 0 || u > 1 || v < 0 || v > 1) return null;
  return add(mix(tl, br, Math.min(u, v)), scale(sub(u > v ? tr : bl, tl), Math.abs(u - v)));
}
