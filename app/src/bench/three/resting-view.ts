import { namedView } from '@/spine-3d/looking/framing';
import type { ViewName } from '@/spine-3d/looking/named-views';
import type { Stage } from '@/spine-3d/scene/stage';

/** Reserve the same clear space on both sides, keeping the spine centred. With `clearOfRows`, a window 900
 *  wide or less also keeps the spine above the rows its dock stacks, as Place does (--dock-rows). */
export function restingView(stage: Stage, part: Element, name: ViewName = 'three-quarter', clearOfRows = false) {
  const css = getComputedStyle(part);
  const read = (key: string) => parseFloat(css.getPropertyValue(key)) || 0;
  const narrow = window.innerWidth <= (read('--break-narrow-w') || 900);
  const reserve = (narrow ? read('--rail-h') / 2 : read('--panel-w')) + read('--tile-gap');
  const size = stage.size(), height = Math.max(1, size.height - (narrow && clearOfRows ? read('--dock-rows') : 0));
  const view = namedView(stage.bounds(), { width: Math.max(1, size.width - 2 * reserve), height }, name);
  return { ...view, aimAt: [size.width / 2, height / 2] as const };
}
