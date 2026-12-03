import { joinLoop } from '@/choreography/one-loop';
import { takeKeys } from '@/building-blocks/keyboard/keyboard';
import { SYSTEM_ASKS_FOR_REDUCED } from '@/choreography/reduced-motion';
import { durationOf } from '@/choreography/timing';
import type { Stage } from '@/spine-3d/scene/stage';
import type { DrawnSpine } from '@/spine-3d/scene/drawn-spine';
import { REVEAL_RISE } from '@/spine-3d/scene/look';
import { viewBetween } from '@/spine-3d/motion/easing';
import type { FilmDriver } from '../../Stage';
import { LENGTH as MESH_LENGTH, sample } from './timeline';
import { LENGTH as POINTS_LENGTH } from './points-timeline';
import { pointsMove } from './points-move';
export const MOVE_TIMELINE: 'points' | 'mesh' = 'points';
const LENGTHS = { points: POINTS_LENGTH, mesh: MESH_LENGTH };
const LENGTH = LENGTHS[MOVE_TIMELINE];
/** The longest the move waits for the page's films to be still, in milliseconds. */
const STILL_MOST = 1000;
/** A frame that comes within this, in milliseconds, shows the films are uploaded and the shaders built. */
const IN_TIME = 34;
import './move.css';
export interface Move { set(progress: number): void; play(): void; finish(): void; cancel(): void; dispose(): void }
export interface MoveParts { stage: Stage; spine: DrawnSpine; films: FilmDriver; canvas: HTMLCanvasElement; host: HTMLElement; stageElement: HTMLElement; glow?: HTMLElement; restView?(): import('@/spine-3d/looking/view').View; arrivalParts?(): readonly HTMLElement[]; started?(): void; done(): void }
export function createMove(parts: MoveParts): Move {
  const { stage, spine, films, canvas, host, stageElement } = parts;
  const to = parts.restView?.() ?? stage.namedView('three-quarter');
  let from = stage.view(), points: ReturnType<typeof pointsMove> | null = null, begun = false;
  // The walls are read from the page once its films are still: a card still leaving or a film still
  // easing would otherwise be handed over half-way. A page that never settles is read after STILL_MOST.
  const begin = (anyway = false) => {
    if (begun) return true;
    if (!anyway && films.still?.() === false) return false;
    begun = true;
    const shown = films.opening(canvas.getBoundingClientRect());
    from = shown === null ? stage.view() : stage.viewAlong('front', shown) ?? stage.view();
    const frozen = stage.film('front')?.plane();
    if (frozen !== undefined) spine.pressOnto({ towardReader: [...frozen.towardReader], out: frozen.out });
    points = MOVE_TIMELINE === 'points' ? pointsMove(stage, spine, films, canvas, from, to) : null;
    return true;
  };
  const system = window.matchMedia(SYSTEM_ASKS_FOR_REDUCED);
  const reduced = () => system.matches || host.closest('[data-motion="reduced"]') !== null;
  const fadeHalf = durationOf(host, '--dur-fade');
  let leave: (() => void) | null = null, stopped = false, elapsed = 0;
  const cleanStyles = () => {
    stageElement.style.removeProperty('--move-film-opacity');
    parts.glow?.removeAttribute('data-forming'); parts.glow?.style.removeProperty('--move-glow');
    host.removeAttribute('data-moving'); stageElement.removeAttribute('data-forming'); stageElement.removeAttribute('data-handed');
    host.style.removeProperty('opacity');
    for (const tile of stageElement.querySelectorAll<HTMLElement>('.tile')) { tile.style.removeProperty('--move-mark'); tile.style.removeProperty('opacity'); }
    for (const caption of stageElement.querySelectorAll<HTMLElement>('.caption')) caption.style.removeProperty('opacity');
    for (const part of parts.arrivalParts?.() ?? []) { part.style.removeProperty('opacity'); part.style.removeProperty('transform'); }
  };
  const stop = () => { leave?.(); leave = null; };
  /** The canvas is on top and the page's films are held as Find left them; the canvas draws nothing yet. */
  const hold = () => {
    host.setAttribute('data-moving', ''); stageElement.setAttribute('data-forming', '');
    for (const caption of stageElement.querySelectorAll<HTMLElement>('.caption[data-place]')) caption.style.opacity = '1';
    // What arrives at the end waits unseen, also while the films settle and through the held frame.
    for (const part of parts.arrivalParts?.() ?? []) part.style.opacity = '0';
  };
  const set = (progress: number, holdFilm = false) => {
    hold();
    if (!begin()) return;
    if (points !== null) {
      const found = points.set(progress);
      stage.drawNow();
      if (holdFilm) return;
      films.set(found.trips);
      if (!stageElement.hasAttribute('data-handed')) { stageElement.setAttribute('data-handed', ''); films.handOver?.(); }
      for (const tile of stageElement.querySelectorAll<HTMLElement>('.tile[data-place]')) {
        const kind = tile.dataset.place as import('@/shapes').FilmKind;
        tile.style.opacity = found.walls.includes(kind as 'front' | 'side') ? String(found.hand) : '';
        tile.style.setProperty('--move-mark', '1');
      }
      for (const caption of stageElement.querySelectorAll<HTMLElement>('.caption[data-place]')) caption.style.opacity = String(found.caption());
      parts.glow?.setAttribute('data-forming', ''); parts.glow?.style.setProperty('--move-glow', String(found.glow));
      (parts.arrivalParts?.() ?? []).forEach((part, index) => { const arrival = found.arrival(index); part.style.opacity = String(arrival.opacity); part.style.transform = `translateY(calc(var(--rise) * ${String(arrival.rise)}))`; });
      return;
    }
    const s = sample(progress);
    films.set(s.trips);
    const view = viewBetween(from, to, s.travel);
    const turn = viewBetween(from, to, s.turn);
    stage.setView({ ...view, azimuth: turn.azimuth, elevation: turn.elevation, perspective: s.depth,
      pxPerMm: [from.pxPerMm[0] * (to.pxPerMm[0] / from.pxPerMm[0]) ** s.travel, from.pxPerMm[1] * (to.pxPerMm[1] / from.pxPerMm[1]) ** s.travel] });
    spine.set({ pose: 1, reveal: 1, fill: 1, strength: 1, tint: 0 });
    spine.setSpine({ depth: s.depth, fill: s.fill, fillFrom: 'top', revealRise: 0, cageOnFilm: 1 - s.ink, shadow: s.shadow, offset: [0, 0, 0], scale: 1, turned: [0, 0] });
    const heights = spine.levels.map((level) => spine.about(level)?.pose.centre[2] ?? 0);
    const high = Math.max(...heights), low = Math.min(...heights);
    spine.levels.forEach((level, i) => {
      const height = heights[i] ?? low;
      const at = high === low ? 0 : (high - height) / (high - low);
      const covered = Math.max(0, Math.min(1, (s.fill - at) * spine.levels.length));
      spine.set({ cage: s.open(i) * (1 - covered) }, level);
    });
    parts.glow?.setAttribute('data-forming', ''); parts.glow?.style.setProperty('--move-glow', String(s.glow));
    (parts.arrivalParts?.() ?? []).forEach((part, index) => { const arrival = s.arrival(index); part.style.opacity = String(arrival.opacity); part.style.transform = `translateY(calc(var(--rise) * ${String(arrival.rise)}))`; });
    stageElement.style.setProperty('--move-names', String(s.names));
    for (const tile of stageElement.querySelectorAll<HTMLElement>('.tile[data-place]')) {
      const kind = tile.dataset.place as import('@/shapes').FilmKind;
      tile.style.setProperty('--move-mark', String(s.marks(kind)));
    }
    for (const caption of stageElement.querySelectorAll<HTMLElement>('.caption[data-place]')) caption.style.opacity = String(s.caption(caption.dataset.place as import('@/shapes').FilmKind));
    stage.drawNow();
  };
  const finish = () => {
    if (stopped) return;
    stopped = true; stop(); points?.clear();
    spine.set({ cage: 0, pose: 1, reveal: 1, fill: 1, strength: 1, tint: 0 });
    spine.setSpine({ depth: 1, fill: 1, revealRise: REVEAL_RISE, cageOnFilm: 0, shadow: 1, offset: [0, 0, 0], turned: [0, 0], scale: 1 });
    // The resting view is read while the page's styles are still the last frame's: read after they are
    // cleaned, it would make the browser restyle the page there and then, and again for what follows.
    stage.setView(parts.restView?.() ?? stage.namedView('three-quarter')); films.finish(); cleanStyles(); stage.drawNow(); parts.done();
  };
  const skip = (event: PointerEvent) => {
    if (stopped || event.target instanceof Element && event.target.closest('.steps') !== null) return;
    event.preventDefault(); event.stopPropagation();
    const swallow = (click: MouseEvent) => { click.preventDefault(); click.stopImmediatePropagation(); document.removeEventListener('click', swallow, true); };
    document.addEventListener('click', swallow, { capture: true, once: true });
    finish();
  };
  const unkey = takeKeys('gesture', ['Enter'], (event) => { if (stopped || event.repeat) return false; finish(); return true; });
  document.addEventListener('pointerdown', skip, true);
  const changed = () => { if (!stopped) finish(); };
  window.addEventListener('resize', changed); system.addEventListener('change', changed);
  const preference = new MutationObserver(() => { if (reduced()) changed(); }); preference.observe(host.closest('[data-motion]') ?? document.documentElement, { attributes: true, attributeFilter: ['data-motion'] });
  const cancel = () => { stopped = true; stop(); points?.clear(); cleanStyles(); };
  return { set, finish, cancel, play() {
    if (stopped || leave !== null) return;
    const fading = reduced();
    const held = MOVE_TIMELINE === 'points';
    if (!fading) { hold(); if (begin()) set(0, held); else host.style.opacity = '0'; }
    // Faded, the films leave as Find left them: a tile drawn in its rail box and scaled up would thicken its outlines.
    else { host.setAttribute('data-moving', ''); stageElement.setAttribute('data-forming', ''); host.style.opacity = '0'; }
    let openingDrawn = false, handedOver = !held, waited = 0, warm = fading, warming = 0;
    if (fading) parts.started?.();
    leave = joinLoop((dt) => {
      if (!fading && !begun) { waited += dt; if (begin(waited >= STILL_MOST)) { host.style.removeProperty('opacity'); set(0, held); } return; }
      if (!fading && !handedOver) {
        // The first callback paints the opening wall with its DOM film still present.
        // Only the following frame may remove that fallback.
        if (!openingDrawn) { openingDrawn = true; set(0, true); return; }
        handedOver = true; set(0); return;
      }
      // The first frames upload the films and build the shaders, and run long. The clock, and the dock's
      // words, wait for a frame that comes in time, so the move is not made to jump; a slow machine waits
      // STILL_MOST at most. The frame drawn meanwhile is the opening one, so nothing is seen to wait.
      if (!warm) { warming += dt; if (dt > IN_TIME && warming < STILL_MOST) return; warm = true; parts.started?.(); return; }
      elapsed += dt;
      if (fading) { for (const part of parts.arrivalParts?.() ?? []) { part.style.opacity = String(Math.max(0, (elapsed - fadeHalf) / fadeHalf)); part.style.transform = 'none'; } if (elapsed >= fadeHalf) { if (elapsed - dt < fadeHalf) films.set({ front: 1, side: 1, 'bend-left': 1, 'bend-right': 1 }); films.finish(); stage.setView(to); stageElement.style.setProperty('--move-mark', '0'); stageElement.style.setProperty('--move-names', '0'); } stageElement.style.setProperty('--move-film-opacity', String(elapsed < fadeHalf ? 1 - elapsed / fadeHalf : (elapsed - fadeHalf) / fadeHalf)); if (elapsed >= fadeHalf * 2) { finish(); return; } host.style.opacity = String(Math.max(0, (elapsed - fadeHalf) / fadeHalf)); }
      else if (elapsed >= LENGTH) finish(); else set(elapsed / LENGTH);
    });
  }, dispose() { cancel(); unkey(); document.removeEventListener('pointerdown', skip, true); window.removeEventListener('resize', changed); system.removeEventListener('change', changed); preference.disconnect(); stageElement.style.removeProperty('--move-names'); } };
}
