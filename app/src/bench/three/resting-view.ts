import { namedView } from '@/spine-3d/looking/framing';
import type { ViewName } from '@/spine-3d/looking/named-views';
import type { Spine3DHandle } from '@/spine-3d/view/Spine3D';
import type { Stage } from '@/spine-3d/scene/stage';

/** Reserve the same clear space on both sides, keeping the spine centred. */
export function restingView(stage: Stage, part: Element, name: ViewName = 'three-quarter') {
  const css = getComputedStyle(part);
  const read = (key: string) => parseFloat(css.getPropertyValue(key)) || 0;
  const narrow = window.innerWidth <= (read('--break-narrow-w') || 900);
  const reserve = (narrow ? read('--rail-h') / 2 : read('--panel-w')) + read('--tile-gap');
  const size = stage.size();
  const view = namedView(stage.bounds(), { width: Math.max(1, size.width - 2 * reserve), height: size.height }, name);
  return { ...view, aimAt: [size.width / 2, size.height / 2] as const };
}

/** A fitted camera uses explicit canvas coordinates. Keep the relative zoom
 * and rotation on resize, and move its aim to the new canvas centre. */
export function followViewport(on: Spine3DHandle, stage: Stage, surface: Element, name: ViewName = 'three-quarter') {
  let size = stage.size(), fitted = restingView(stage, surface, name);
  return stage.onDrawn(() => {
    const next = stage.size();
    if (next.width === size.width && next.height === size.height) return;
    const from = stage.view(), to = restingView(stage, surface, name);
    const across = from.pxPerMm[0] / fitted.pxPerMm[0], up = from.pxPerMm[1] / fitted.pxPerMm[1];
    size = next; fitted = to;
    on.lookFrom({ ...from, aimAt: to.aimAt, pxPerMm: [to.pxPerMm[0] * across, to.pxPerMm[1] * up] }, { animate: false });
  });
}
