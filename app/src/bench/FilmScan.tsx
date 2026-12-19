import { useLayoutEffect, useRef } from 'react';
import { findReplay } from '@/auto-pass/find-replay-clock';
import type { ReplayTimes, RevealPlan, ScanTarget } from '@/auto-pass/find-replay';
import { liveScan, type ScanFrame } from '@/auto-pass/live-scan';
import { joinLoop } from '@/choreography/one-loop';
import { durationOf } from '@/choreography/timing';
import { cameras } from '@/film-viewer/camera/cameras';
import { screenMatrix, type FilmSize } from '@/film-viewer/film-space';
import type { FilmKind } from '@/shapes';
import { dissolveStep, scanField, unit } from './scan-field';
import { scanPainter, type Detail } from './scan-paint';

function patches(track: readonly ScanTarget[], times: ReplayTimes, time: number, crop: number, corners: number) {
  const details: Detail[] = [];
  const detail = (crop + corners) / 2;
  let next = Infinity;
  for (const target of track) {
    const at = times.lead + times.travel * target.at;
    if (time < at - crop) {
      next = Math.min(next, at - crop);
      break; // The track is sorted by arrival.
    }
    const stage = time < at - detail ? 'crop' : time < at - corners ? 'detail' : time < at ? 'corners' : 'outline';
    if (stage !== 'outline') {
      const remaining = stage === 'crop' ? detail : stage === 'detail' ? corners : 0;
      next = Math.min(next, at - remaining);
    }
    details.push({ target, stage });
  }
  return { details, next };
}

export function FilmScan({ kind, pixels, size: { width, height } }: { kind: FilmKind; pixels: Uint16Array; size: FilmSize }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const canvas = ref.current;
    if (!canvas || width <= 0 || height <= 0) return;
    const paint = scanPainter(canvas, scanField(pixels, { width, height }), kind === 'side');
    if (paint === null) return;
    const fade = durationOf(canvas, '--dur-fade'), locate = durationOf(canvas, '--dur-locate');
    const crop = durationOf(canvas, '--dur-crop'), corners = durationOf(canvas, '--dur-corners');
    let elapsed = 0, transform = '', opacity = '', next = -1;
    let lastFrame: ScanFrame | undefined, lastPlan: RevealPlan | null = null;
    let overview = false, early = false, lastSpan = 0, lastDissolve = 0;
    return joinLoop((dt, now) => {
      elapsed += dt;
      const placement = cameras.placementOf(kind);
      if (placement === null) return;
      // The viewer's origin is the centre of pixel (0,0). The canvas
      // starts at the outside edge and shares the viewer's camera.
      const matrix = 'matrix(' + screenMatrix(placement).join(',') + ') translate(-.5px,-.5px)';
      if (matrix !== transform) canvas.style.transform = transform = matrix;
      const { plan, time, times } = findReplay.getState();
      const track = plan?.tracks[kind] ?? [];
      const last = track.at(-1)?.at ?? 0;
      const finish = plan === null ? Infinity : times.lead + times.travel * last;
      const dissolve = dissolveStep(finish - time, corners, times.hold);
      const alpha = String(unit(elapsed / Math.max(1, fade)));
      if (alpha !== opacity) canvas.style.opacity = opacity = alpha;
      if (opacity === '0') return;

      // A film can finish before the other views. No continuous drawing
      // between worker updates or changes of patch resolution.
      const frame = liveScan.read(kind);
      const showOverview = frame?.overviewAt !== undefined && now - frame.overviewAt < locate;
      const showEarly = frame?.response !== undefined && frame.finishedAt !== undefined &&
        (early || (plan === null && now - frame.finishedAt >= locate));
      // Start with larger cells as the films open. Hold at the middle
      // scale until there is an actual reading to register on this film.
      const sampling = frame?.response !== undefined || frame?.edges !== undefined || plan !== null;
      const span = elapsed < 2 * fade ? 3 : elapsed < locate + fade || !sampling ? 2 : 1;
      if (frame === lastFrame && plan === lastPlan && time < next && overview === showOverview &&
        early === showEarly && span === lastSpan && dissolve === lastDissolve) return;
      lastSpan = span;
      lastDissolve = dissolve;
      lastFrame = frame;
      lastPlan = plan;
      overview = showOverview;
      early = showEarly;
      const step = patches(track, times, time, crop, corners);
      next = step.next;
      paint(frame, step.details, overview, early, span, dissolve);
    });
  }, [kind, pixels, width, height]);
  return <canvas className="film-scan" aria-hidden="true" ref={ref} style={{ width, height }} />;
}
