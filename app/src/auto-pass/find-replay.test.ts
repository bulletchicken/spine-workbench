import { describe, expect, it } from 'vitest';
import { smallStory } from '@/engine-room/stand-in/small-story';
import { TEMPLATE_LEVELS, type FilmKind, type FilmMarks, type Level } from '@/shapes';
import { replayEnds, revealPlan, shownAt, WOBBLE } from './find-replay';

// The design's run: 240 after the answer lands, 2000 down the spine, then the hold.
const times = { lead: 240, travel: 2000, hold: 560 };
const light = { height: 56, edge: 60, filmHeight: 1300 };
function marks(kind: FilmKind, levels: readonly Level[], height = 1300): FilmMarks {
  const base = smallStory().pass.marks.find((film) => film.film === kind);
  const v = base?.vertebrae[0];
  if (base === undefined || v === undefined) throw new Error('missing outline');
  return { ...base, vertebrae: levels.map((level, id) => {
    const top = (100 + id * 60) * height / 1300;
    const point = (x: number, y: number) => ({ at: [x, y] as [number, number], source: 'auto' as const, pinned: false, inferred: false });
    return { ...v, id, level, marks: { kind: 'bending' as const, lines: { sup: [point(10, top), point(30, top)] as [ReturnType<typeof point>, ReturnType<typeof point>], inf: [point(10, top + 20), point(30, top + 20)] as [ReturnType<typeof point>, ReturnType<typeof point>] } } };
  }) };
}
const SEVENTEEN = TEMPLATE_LEVELS.standard.filter((level) => level !== 'C7');

describe('when the returned outlines land', () => {
  it('lands seventeen levels top to bottom, each near its place on the run, and counts only Front', () => {
    const plan = revealPlan([marks('front', SEVENTEEN), marks('side', SEVENTEEN)], { front: { width: 650, height: 1300 }, side: { width: 650, height: 1300 } }, light);
    if (plan === null) throw new Error('missing plan');
    expect(plan.counted).toHaveLength(17);
    const shares = SEVENTEEN.map((_, i) => plan.at.get(`front:${String(i)}`) ?? Number.NaN);
    // A middle on the run is (60 + 60 i) / 1080; each lands within 30% of a gap (60 / 1080) of it.
    shares.forEach((share, i) => {
      expect(Math.abs(share - (60 + 60 * i) / 1080)).toBeLessThanOrEqual(WOBBLE * 60 / 1080 + 1e-9);
      expect(plan.at.get(`side:${String(i)}`)).toBe(share);
    });
    expect(shares).toEqual([...shares].sort((a, b) => a - b));
    // Not a metronome: the gaps differ.
    const gaps = shares.slice(1).map((share, i) => share - (shares[i] ?? 0));
    expect(Math.max(...gaps) - Math.min(...gaps)).toBeGreaterThan(0.01);
    expect(shownAt(plan, times, 0).count).toBe(0);
    expect(shownAt(plan, times, 239).shown.size).toBe(0);
    const last = 240 + 2000 * plan.last;
    expect(shownAt(plan, times, last - 0.001).allShown).toBe(false);
    expect(shownAt(plan, times, last + 0.001)).toMatchObject({ count: 17, allShown: true });
    expect(replayEnds(plan, times)).toBe(last + 560);
  });

  it('takes about two seconds from the first level to the last, at about 110 ms a level', () => {
    const plan = revealPlan([marks('front', SEVENTEEN)], {}, light);
    if (plan === null) throw new Error('missing plan');
    const at = [...plan.at.values()].map((share) => times.lead + times.travel * share);
    const run = Math.max(...at) - Math.min(...at);
    expect(run).toBeGreaterThan(1600);
    expect(run).toBeLessThan(2100);
    expect(run / 16).toBeGreaterThan(100);
    expect(run / 16).toBeLessThan(130);
    // The whole find after the answer, to the dock's sentence: well under the old 5.7 s.
    expect(replayEnds(plan, times)).toBeLessThan(3000);
  });

  it('lands the same way every time', () => {
    const one = revealPlan([marks('front', SEVENTEEN)], {}, light);
    const two = revealPlan([marks('front', SEVENTEEN)], {}, light);
    expect([...(one?.at ?? [])]).toEqual([...(two?.at ?? [])]);
  });

  it('puts a single outline near the middle of its run, on a film of any height', () => {
    const at = revealPlan([marks('front', ['T1'], 3900)], { front: { width: 1000, height: 3900 } }, light)?.at.get('front:0') ?? Number.NaN;
    expect(Math.abs(at - 0.5)).toBeLessThanOrEqual(WOBBLE * 0.5);
  });

  it('uses a partner outline’s own place when Front has no name for it, leaving C7 out', () => {
    const plan = revealPlan([marks('front', ['T1']), marks('side', ['C7', 'T1', 'T2'])], {}, light);
    expect(plan?.at.has('side:0')).toBe(false);
    expect(plan?.at.get('side:1')).toBe(plan?.at.get('front:0'));
    expect(plan?.at.get('side:2')).toBeCloseTo(2 / 3);
    expect(plan?.last).toBeCloseTo(2 / 3);
    expect(revealPlan([marks('front', ['C7'])], {}, light)).toBeNull();
    expect(revealPlan([marks('side', ['L1', 'L2', 'L3', 'L4', 'L5'])], {}, light)?.counted).toHaveLength(5);
    expect(revealPlan([marks('bend-left', ['T1'])], {}, light)).toBeNull();
  });
});
