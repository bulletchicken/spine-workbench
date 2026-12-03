import { act, useLayoutEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { findReplay } from '@/auto-pass/find-replay-clock';
import { revealPlan } from '@/auto-pass/find-replay';
import { caseStore } from '@/case-state/case-store';
import { emptyCase } from '@/case-state/empty-case';
import { smallStory } from '@/engine-room/stand-in/small-story';
import { filmRecordFrom } from '@/open-and-save/film-record';
import { currentStep } from '@/view-state/current-step';
import { findState } from '@/view-state/find-state';
import { preferences } from '@/view-state/preferences';
import { selection } from '@/view-state/selection';
import { useFindOnStage } from './find-on-stage';

vi.mock('@/choreography/timing', () => ({ durationOnPage: () => 160, numberOnPage: (name: string) => ({ '--zoom-find': 1.3, '--zoom-find-small': 1.15, '--zoom-review': 2, '--light-h': 56, '--film-h': 1300 })[name] }));
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root: Root;
let latest: ReturnType<typeof useFindOnStage>;
let renders: number;
function Probe() { const finding = useFindOnStage(); useLayoutEffect(() => { latest = finding; renders += 1; }); return null; }

beforeEach(() => {
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => undefined, removeEventListener: () => undefined }));
  preferences.getState().setMotion('system', false);
  findReplay.getState().clear(); findState.getState().clear(); selection.getState().hover(null);
  currentStep.getState().go('find');
  const story = smallStory();
  caseStore.getState().apply([{ kind: 'open-case', case: { ...emptyCase(), films: Object.values(story.films).map((film) => filmRecordFrom(film.facts)), marks: structuredClone(story.pass.marks) } }]);
  root = createRoot(document.createElement('div')); renders = 0;
  act(() => { root.render(<Probe />); });
});
afterEach(() => { act(() => { root.unmount(); }); vi.unstubAllGlobals(); vi.useRealTimers(); });

describe('Find on the stage', () => {
  it('shows no outlines while idle, searching or failed, keeps the whole film, and scans only the films searched', () => {
    for (const phase of ['idle', 'searching', 'failed'] as const) {
      act(() => { findState.setState({ phase, kinds: phase === 'idle' ? [] : ['front', 'bend-left'] }); });
      expect(Object.values(latest.films).every((film) => film.outlines.every((m) => !m.shown))).toBe(true);
      expect(latest.films.front?.frame).toEqual({ kind: 'whole' });
      expect(latest.onPoint).toBeUndefined();
      expect(latest.replay === null).toBe(phase === 'idle');
      expect(latest.replay?.searching()).toBe(phase === 'idle' ? undefined : phase === 'searching');
      const front = caseStore.getState().case.films.find((film) => film.kind === 'front')?.image.height ?? Number.NaN;
      expect(latest.films.front?.light).toEqual(phase === 'idle' ? null : { from: 0, to: front, height: front * 56 / 1300 });
      expect(latest.films.side?.light).toBeNull();
      expect(latest.films['bend-left']?.light === null).toBe(phase === 'idle');
    }
  });
  it('scans a film searched for the first time, before it has any marks', () => {
    act(() => { caseStore.getState().apply([{ kind: 'open-case', case: { ...caseStore.getState().case, marks: [] } }]); findState.setState({ phase: 'searching', kinds: ['front'] }); });
    expect(latest.films.front).toMatchObject({ outlines: [], names: true, frame: { kind: 'whole' } });
    expect(latest.films.front?.light).not.toBeNull();
    expect(latest.films.side).toBeUndefined();
  });
  it('lands the outlines with the replay clock as pins and edges, without rendering between arrivals', () => {
    const plan = revealPlan(caseStore.getState().case.marks, {}, { height: 56, edge: 60, filmHeight: 1300 });
    if (plan === null) throw new Error('no plan');
    const times = { lead: 240, travel: 2000, hold: 560 };
    act(() => { findState.setState({ phase: 'searching', kinds: ['front', 'side'] }); });
    const scanner = latest.replay;
    act(() => { findState.getState().replaying(); findReplay.getState().start(plan, times); });
    expect(latest.films.front?.outlines.some((m) => m.shown)).toBe(false);
    expect(latest.films.front?.frame).toMatchObject({ kind: 'spine', names: true, most: 1.3 });
    expect(latest.films['bend-left']?.frame).toMatchObject({ kind: 'spine', names: false, most: 1.15 });
    // The scanner stays, stopped, so it can fade.
    expect(latest.replay).toBe(scanner);
    expect(latest.replay?.searching()).toBe(false);
    expect(latest.films.front?.light).not.toBeNull();
    const before = renders;
    act(() => { findReplay.getState().advance(100); });
    expect(renders).toBe(before);
    const second = [...plan.at].filter(([key]) => key.startsWith('front:')).map(([, at]) => at).sort((a, b) => a - b)[1] ?? Number.NaN;
    act(() => { findReplay.getState().advance(times.lead + times.travel * second - 100 + 1); });
    const shown = latest.films.front?.outlines.filter((m) => m.shown) ?? [];
    expect(shown).toHaveLength(2);
    expect(latest.films.side?.outlines.filter((m) => m.shown)).toHaveLength(2);
    // Each lands as a detection seeded by its film and level: the same on every render.
    expect(shown.every((m) => m.detection !== undefined)).toBe(true);
    expect(latest.films.front?.outlines.filter((m) => !m.shown).every((m) => m.detection === undefined)).toBe(true);
    expect(shown[0]?.detection).toEqual(latest.films.front?.outlines[0]?.detection);
    expect(shown[0]?.detection).not.toEqual(latest.films.side?.outlines[0]?.detection);
    act(() => { currentStep.getState().go('films'); });
    expect(latest.films.front?.light).toBeNull();
    expect(latest.replay).toBeNull();
    expect(latest.films.front?.frame.kind).toBe('whole');
    expect(latest.films.front?.outlines.every((m) => m.detection === undefined)).toBe(true);
    act(() => { currentStep.getState().go('find'); });
    act(() => { findReplay.getState().advance(10000); });
    // The pulse waits for the find to end, when every outline has closed.
    expect(latest.marked).toBe(false);
    act(() => { findState.getState().found(); });
    expect(latest.marked).toBe(true);
    expect(Object.values(latest.films).every((film) => film.outlines.every((m) => m.shown))).toBe(true);
    expect(latest.replay).toBeNull();
    expect(latest.films.front?.light).toBeNull();
    // Until the clock is cleared, the landed outlines keep their detections, so the last pins finish fading.
    expect(latest.films.front?.outlines.every((m) => m.detection !== undefined)).toBe(true);
    act(() => { findReplay.getState().clear(); });
    expect(latest.films.front?.outlines.every((m) => m.detection === undefined)).toBe(true);
  });
  it('lights the same name across films, and review focuses it without a hover', () => {
    act(() => { findState.getState().found(); });
    const first = latest.films.front?.outlines[0]; if (first === undefined) throw new Error('no outline');
    act(() => { latest.onPoint?.('front', first.key); });
    for (const film of Object.values(latest.films)) expect(film.outlines.find((m) => m.key === film.on)?.name).toBe(first.name);
    act(() => { selection.getState().hover(null); findState.getState().openReview(['L5']); });
    expect(latest.reviewing).toBe(true);
    expect(latest.onPoint).toBeUndefined();
    for (const film of Object.values(latest.films)) { expect(film.on).toBeNull(); expect(film.outlines.find((m) => m.key === film.only)?.name).toBe('L5'); }
    expect(latest.films.front?.frame).toMatchObject({ kind: 'vertebra', over: 2, names: true });
    expect(latest.films.side?.frame).toMatchObject({ kind: 'vertebra', over: 2, names: true });
    expect(latest.films['bend-left']?.frame.kind).toBe('spine');
    const saved = JSON.stringify(caseStore.getState().case);
    act(() => { findState.getState().lookedAt('L5'); });
    for (const film of Object.values(latest.films)) expect(film.outlines.find((m) => m.name === 'L5')?.look).toBe('found');
    expect(JSON.stringify(caseStore.getState().case)).toBe(saved);
    act(() => { findState.getState().look(null); });
    expect(latest.films.front?.frame.kind).toBe('spine');
    act(() => { currentStep.getState().go('films'); });
    expect(latest.films.front?.frame.kind).toBe('whole');
  });
  it('fades before landing the camera under reduced motion, with the same reveals, no scanner and no pins', async () => {
    vi.useFakeTimers();
    const frame = document.createElement('div'); frame.className = 'frame';
    const stage = document.createElement('main'); stage.className = 'stage';
    const tiles = document.createElement('div'); tiles.className = 'tiles';
    frame.append(stage); stage.append(tiles); document.body.append(frame);
    const plan = revealPlan(caseStore.getState().case.marks, {}, { height: 200, edge: 60, filmHeight: 1300 }); if (plan === null) throw new Error('no plan');
    act(() => { preferences.getState().setMotion('reduced', false); findState.getState().replaying(); findReplay.getState().start(plan, { lead: 700, travel: 4400, hold: 560 }); findReplay.getState().advance(2900); });
    expect(tiles.classList.contains('fading')).toBe(true);
    expect(latest.films.front?.frame.kind).toBe('whole');
    await act(async () => { await vi.advanceTimersByTimeAsync(160); });
    expect(tiles.classList.contains('fading')).toBe(false);
    expect(latest.films.front?.frame.kind).toBe('spine');
    expect(latest.replay).toBeNull();
    expect(latest.films.front?.light).toBeNull();
    expect(latest.films.front?.outlines.filter((m) => m.shown)).toHaveLength(2);
    // No pins and no edges: each outline fades in.
    expect(latest.films.front?.outlines.every((m) => m.detection === undefined)).toBe(true);
    frame.remove();
  });
});
