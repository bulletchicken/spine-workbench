import { afterEach, describe, expect, it, vi } from 'vitest';
import { findReplay } from '@/auto-pass/find-replay-clock';
import { liveScan } from '@/auto-pass/live-scan';
import { putOnThePage } from '@/building-blocks/test-rig/on-the-page';
import type { FrameStep } from '@/choreography/one-loop';
import { cameras } from '@/film-viewer/camera/cameras';
import type { FilmPlacement } from '@/film-viewer/film-space';
import type { Quad } from '@/marks/mark-to-draw';
import type { PreviewTile } from '@/shapes';
import { FilmScan } from './FilmScan';

const { steps, paint } = vi.hoisted(() => ({ steps: new Set<FrameStep>(), paint: vi.fn() }));
vi.mock('@/choreography/one-loop', () => ({
  joinLoop(step: FrameStep) { steps.add(step); return () => { steps.delete(step); }; },
}));
vi.mock('@/choreography/timing', () => ({
  durationOf: (_part: Element, name: string) => ({ '--dur-locate': 500, '--dur-fade': 160, '--dur-crop': 600, '--dur-corners': 210 })[name],
}));
vi.mock('./scan-paint', () => ({ scanPainter: () => paint }));

const frame: FilmPlacement = { size: { width: 40, height: 60 }, view: { quarterTurns: 0, mirrored: false }, zoom: 2, pan: [8, 10] };
const quad: Quad = [[2, 2], [8, 2], [8, 6], [2, 6]];
const tile: PreviewTile = { width: 1, height: 1, data: new Uint8Array([135]), origin: [5, 4], stepAcross: [1, 0], stepDown: [0, 1], encoding: 'unit' };
const tick = (ms: number, now = performance.now()) => {
  findReplay.getState().advance(ms);
  for (const step of steps) step(ms, now);
};
const mount = () => putOnThePage(<FilmScan kind="front" pixels={new Uint16Array(2400)} size={frame.size} />);
afterEach(() => {
  liveScan.clear();
  findReplay.getState().clear();
  paint.mockClear();
  vi.restoreAllMocks();
});

describe('the finder preview', () => {
  it('updates the film transform through a held response and releases the loop on exit', () => {
    const camera = vi.spyOn(cameras, 'placementOf').mockReturnValue(frame);
    const page = mount();
    const canvas = page.host.querySelector('canvas');
    tick(100);
    expect(paint).toHaveBeenCalledOnce();
    expect(canvas?.style.transform).toContain('matrix(2,0,0,2,9,11)');
    camera.mockReturnValue({ ...frame, pan: [14, 17] });
    tick(100);
    expect(canvas?.style.transform).toContain('matrix(2,0,0,2,15,18)');
    expect(paint).toHaveBeenCalledOnce();
    page.takeDown();
    expect(steps.size).toBe(0);
  });

  it('shows the real crop and finished points while waiting for a slower partner', () => {
    vi.spyOn(cameras, 'placementOf').mockReturnValue(frame);
    mount();
    const evidence = { kind: 'evidence', stage: 'evidence', film: 'front', map: 'model-response', final: true, scaleMm: null, steps: 2 } as const;
    liveScan.receive({ ...evidence, step: 1, tile });
    liveScan.receive({ ...evidence, step: 2, tile: { ...tile, origin: [1, 2] } });
    liveScan.receive({ kind: 'outlines', stage: 'confidence', film: 'front', final: true, quads: [{ level: 'T1', corners: quad }] });
    const received = performance.now();
    tick(50, received);
    expect(paint).toHaveBeenLastCalledWith(liveScan.read('front'), [], true, false, 3, 0);
    tick(50, received + 550);
    expect(paint).toHaveBeenLastCalledWith(liveScan.read('front'), [], false, true, 3, 0);
    tick(50, received + 1000);
    expect(paint).toHaveBeenCalledTimes(2);
    expect(findReplay.getState().revealed).toBe(0);
  });

  it('steps down the dot size and holds the middle grid until evidence arrives', () => {
    vi.spyOn(cameras, 'placementOf').mockReturnValue(frame);
    mount();
    tick(300);
    expect(paint).toHaveBeenLastCalledWith(undefined, [], false, false, 3, 0);
    tick(20);
    expect(paint).toHaveBeenLastCalledWith(undefined, [], false, false, 2, 0);
    tick(900);
    expect(paint).toHaveBeenCalledTimes(2);
    liveScan.receive({ kind: 'evidence', stage: 'evidence', film: 'front', map: 'model-response', final: true, scaleMm: null, steps: 1, step: 1, tile });
    tick(16);
    expect(paint).toHaveBeenLastCalledWith(liveScan.read('front'), [], false, false, 1, 0);
  });

  it('opens two sizes of pixels before the original film, the corners and the outline', () => {
    vi.spyOn(cameras, 'placementOf').mockReturnValue(frame);
    const { host } = mount();
    const target = { at: .5, name: 'T1', quad };
    findReplay.getState().start({ at: new Map([['front:42', .5]]), tracks: { front: [target] }, last: .5, counted: ['front:42'] },
      { lead: 700, travel: 1200, hold: 320 });
    tick(670);
    expect(paint).toHaveBeenLastCalledWith(undefined, [], false, false, 1, 0);
    tick(30);
    expect(paint).toHaveBeenLastCalledWith(undefined, [{ target, stage: 'crop' }], false, false, 1, 0);
    tick(194);
    expect(paint).toHaveBeenCalledTimes(2);
    tick(1);
    expect(paint).toHaveBeenLastCalledWith(undefined, [{ target, stage: 'detail' }], false, false, 1, 0);
    tick(195);
    expect(paint).toHaveBeenLastCalledWith(undefined, [{ target, stage: 'corners' }], false, false, 1, 0);
    expect(findReplay.getState().allShown).toBe(false);
    // The grid breaks up around the final corners, while the canvas
    // stays fully opaque. Held beats do not request another paint.
    tick(50);
    expect(paint).toHaveBeenLastCalledWith(undefined, [{ target, stage: 'corners' }], false, false, 1, 1);
    const calls = paint.mock.calls.length;
    tick(20);
    expect(paint).toHaveBeenCalledTimes(calls);
    tick(140);
    expect(paint).toHaveBeenLastCalledWith(undefined, [{ target, stage: 'outline' }], false, false, 1, 4);
    expect(findReplay.getState().allShown).toBe(true);
    tick(160);
    expect(paint).toHaveBeenLastCalledWith(undefined, [{ target, stage: 'outline' }], false, false, 1, 8);
    expect(host.querySelector('canvas')?.style.opacity).toBe('1');
    tick(160);
    expect(paint).toHaveBeenLastCalledWith(undefined, [{ target, stage: 'outline' }], false, false, 1, 11);
    expect(host.querySelector('canvas')?.style.opacity).toBe('1');
  });
});
