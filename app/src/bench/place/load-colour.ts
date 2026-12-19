import { Color, SRGBColorSpace } from 'three';
import type { ImplantLayout, PartResult } from '@/shapes';
import { anchorLoad } from './load-view';

// The engine normalises per part family and version across all the stops
// and layouts in this run. Keep this scale fixed across those views.
const STOPS = ['#213ec9', '#0783ee', '#00b6ae', '#f2b72e', '#e83f16'];
export const LOAD_SCALE = 'linear-gradient(90deg, ' + STOPS.join(', ') + ')';
const colours = STOPS.map((colour) => new Color(colour));

export function loadColour(share: number): Color {
  const at = Math.max(0, Math.min(1, share)) * (colours.length - 1);
  const index = Math.floor(at);
  const low = colours[index] ?? new Color();
  const high = colours[index + 1] ?? low;
  return low.clone().convertLinearToSRGB().lerp(high.clone().convertLinearToSRGB(), at - index).convertSRGBToLinear();
}

export function peakAnchors(layout: ImplantLayout, parts: readonly PartResult[]) {
  return layout.anchors.flatMap((anchor, index) => {
    const load = anchor.kind === 'none' ? undefined : anchorLoad(parts, anchor);
    if (load === undefined || !(load.share.p50 > 0)) return [];
    const share = load.share.p50;
    return [{ anchor, index, share, colour: loadColour(share).getStyle(SRGBColorSpace) }];
  }).sort((a, b) => b.share - a.share).slice(0, 3);
}
