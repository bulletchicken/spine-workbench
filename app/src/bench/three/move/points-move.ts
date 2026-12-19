import type { Stage, FilmName } from '@/spine-3d/scene/stage';
import type { DrawnSpine } from '@/spine-3d/scene/drawn-spine';
import type { View } from '@/spine-3d/looking/view';
import type { Level } from '@/shapes';
import type { Px } from '@/spine-3d/placing/film-camera';
import { viewBetween } from '@/spine-3d/motion/easing';
import { toCanvas } from '@/spine-3d/looking/lens';
import { toScene } from '@/spine-3d/placing/scene-axes';
import { type Vec3, add, mix, scale } from '@/spine-3d/placing/vectors';
import { filmPlane } from '@/spine-3d/placing/film-plane';
import type { FilmWall, FilmWallValues } from '@/spine-3d/scene/film-wall';
import type { FilmDriver, MoveFilm } from '../../Stage';
import { cropPixels, cropWall, endplatePixels, fitBetweenFilms, flyWall, pairedWall, onWall } from './film-flight';
import { sample, scriptFor } from './points-timeline';

const ROOM = { pairedAzimuth: 26, singleAzimuth: 36, elevation: 12, scale: .95, perspective: .6, drop: 4, singleLead: .42, behind: 30, corner: 1.5 } as const;

export function pointsMove(stage: Stage, spine: DrawnSpine, films: FilmDriver, canvas: HTMLCanvasElement, from: View, to: View) {
  const box = canvas.getBoundingClientRect();
  const walls: { name: FilmName; wall: FilmWall; source: MoveFilm; endplate: ReturnType<typeof endplatePixels>; pixels: ReturnType<typeof cropPixels>; railPixels: ReturnType<typeof cropPixels>; corners: Vec3[]; out: number; saved: FilmWallValues }[] = [];
  for (const name of ['front', 'side'] as const) {
    const wall = stage.film(name), source = films.moveFilm?.(name, box);
    if (wall == null || source == null) continue;
    walls.push({ name, wall, source, endplate: endplatePixels(source.film.outlines), pixels: cropPixels(source.opening), railPixels: cropPixels(source.rail), corners: [], out: wall.plane().out, saved: wall.values() });
  }
  const front = walls.find(({ name }) => name === 'front'), side = walls.find(({ name }) => name === 'side');
  const bounds = stage.bounds();
  const back = front?.wall.plane().towardReader;
  if (front !== undefined && back !== undefined) {
    // A single wall stands thirty millimetres behind the fitted bones.
    front.out = Math.min(...[bounds.low[2], bounds.high[2]].map((x) => x * back[0])) - ROOM.behind;
  }
  const paired = front !== undefined && side !== undefined;
  for (const entry of walls) {
    entry.corners = cropWall(entry.wall.camera, entry.pixels, entry.out);
    entry.wall.show({ data: entry.source.film.pixels, width: entry.source.film.size.width, height: entry.source.film.size.height });
    entry.wall.set({ out: entry.out });
  }
  for (const level of spine.levels) spine.formation.script(level, scriptFor(level));
  // Front alone: each bone forms flat on its outline, then rises square out of the film to the fit.
  // With Side as well a bone cannot lie on both films; it forms where their threads cross.
  spine.formation.press(front !== undefined && side === undefined ? filmPlane(front.wall.camera, front.out) : null);
  if (!paired) spine.formation.threads(walls.map(({ wall, out }) => filmPlane(wall.camera, out)));
  const frontCentre = front === undefined ? from.aim : toScene(front.corners.reduce<Vec3>((sum, point) => add(sum, scale(point, .25)), [0, 0, 0]));
  const standingView: View = paired ? {
    ...to, aimAt: [stage.size().width * .5, stage.size().height * .47],
    azimuth: from.azimuth + ROOM.pairedAzimuth, elevation: 9, perspective: .7,
    pxPerMm: [to.pxPerMm[0] * .86, to.pxPerMm[1] * .86],
  } : { ...from, aim: mix(frontCentre, to.aim, ROOM.singleLead), azimuth: from.azimuth - ROOM.singleAzimuth, elevation: ROOM.elevation, perspective: ROOM.perspective, pxPerMm: [from.pxPerMm[0] * ROOM.scale, from.pxPerMm[1] * ROOM.scale] };
  const { view: book, gap } = paired
    ? fitBetweenFilms(standingView, stage.size(), spine.formation.extent(standingView, stage.size()))
    : { view: standingView, gap: 0 };
  const saved = front === undefined || paired ? null : { x: front.source.opening.x + front.source.opening.width / 2, y: front.source.opening.y + front.source.opening.height / 2 };
  const openingAnchor = saved === null ? { x: 0, y: 0 } : toCanvas(from, stage.size(), book.aim);
  return {
    set(progress: number) {
      const s = sample(progress), standing = viewBetween(from, book, s.stand);
      if (saved !== null) {
        stage.setView({ ...standing, aimAt: [0, 0] });
        const at = stage.toCanvas(book.aim);
        standing.aimAt = [openingAnchor.x + (saved.x - openingAnchor.x) * s.stand - at.x, openingAnchor.y + (saved.y + ROOM.drop - openingAnchor.y) * s.stand - at.y];
      }
      const view = viewBetween(standing, to, s.settle); stage.setView(view);
      spine.set({ pose: 1, reveal: 1, fill: 1, strength: 1, tint: 0, cage: 0 });
      spine.setSpine({ depth: 1, fill: 1, revealRise: 0, cageOnFilm: 0, shadow: s.shadow, offset: [0, 0, 0], turned: [0, 0], scale: 1 });
      for (const level of spine.levels) { const bone = s.bone(level); spine.set({ fill: bone.fill > 0 ? 1 : 0, edgeFill: bone.fill >= 1 ? -1 : bone.fill }, level); }
      spine.formation.time(s.t, s.ownParts);
      const planes = walls.map((entry) => {
        const { source, wall, name } = entry, travel = s.trips[name];
        const face = paired ? pairedWall(name, view, stage.size(), source.opening, s.stand, gap) : entry.corners;
        const corners = travel > 0 ? flyWall(face, source.rail, view, stage.size(), travel) : face;
        const crop = paired ? s.stand : travel;
        const pixels = entry.pixels.map((pixel, i): Px => {
          const target = entry.railPixels[i] ?? pixel;
          return [pixel[0] + (target[0] - pixel[0]) * crop, pixel[1] + (target[1] - pixel[1]) * crop];
        });
        wall.place(corners, pixels);
        wall.set({ strength: s.ownParts ? 1 - s.hand : 0, hinge: 1, corner: ROOM.corner });
        // Find's reveal clock has been cleared. These are the accepted case outlines.
        wall.marks(source.film.outlines.map((mark) => ({ quad: mark.quad, lift: s.bone(mark.name as Level).lift, needsLook: mark.look === 'look' })));
        const project = (level: Level, upper: boolean) => {
          const pixel = entry.endplate(level, upper);
          return pixel === undefined ? null : onWall(pixel, pixels, corners);
        };
        return { ...filmPlane(wall.camera, entry.out), project };
      });
      if (paired) spine.formation.threads(planes);
      return { ...s, walls: walls.map(({ name }) => name) };
    },
    clear() {
      spine.formation.time(0, false); spine.formation.threads([]); spine.formation.press(null); spine.set({ edgeFill: -1 });
      for (const { wall, saved } of walls) { wall.set(saved); wall.place(null); wall.marks([]); wall.show(null); }
    },
  };
}
