import type { Px } from '@/shapes';
import { fitZoom, LOOK_HEIGHT, type CameraFrame } from '@/film-viewer/camera/camera';

export interface Box { left: number; top: number; right: number; bottom: number }

export type FilmFrame =
  | { kind: 'whole' }
  | { kind: 'spine'; box: Box; names: boolean; most: number }
  | { kind: 'vertebra'; centre: Px; names: boolean; over: number };

/** Clear space on each side of the spine, in screen pixels. */
export const SPINE_ROOM = 24;

/** Screen pixels from the look spot down to the middle of the room the margins leave. */
function belowLook({ viewport, margins }: CameraFrame): number {
  return (margins.top + viewport.height - margins.bottom) / 2 - LOOK_HEIGHT * viewport.height;
}

/** The spine box as large as `most` times the fit allows, in the middle of the room inside the margins. */
export function spineFraming(camera: CameraFrame, box: Box, nameRoom: number, most: number): { point: Px; over: number } {
  const fit = fitZoom(camera), { viewport, margins } = camera;
  const across = viewport.width - margins.left - margins.right - 2 * SPINE_ROOM, down = viewport.height - margins.top - margins.bottom - 2 * SPINE_ROOM;
  const zoom = Math.max(fit, Math.min(most * fit, across / (box.right - box.left + 2 * nameRoom), down / (box.bottom - box.top)));
  return {
    point: [(box.left + box.right) / 2 + nameRoom, (box.top + box.bottom) / 2 - belowLook(camera) / zoom],
    over: zoom / fit,
  };
}

export function vertebraFraming(camera: CameraFrame, centre: Px, nameRoom: number, over: number): { point: Px; over: number } {
  return { point: [centre[0] + nameRoom, centre[1] - belowLook(camera) / (over * fitZoom(camera))], over };
}
