import { describe, expect, it } from 'vitest';
import { smallStory } from '@/engine-room/stand-in/small-story';
import { TEMPLATE_LEVELS, type FilmKind, type FilmMarks, type Level } from '@/shapes';
import { replayEnds, revealPlan, shownAt } from './find-replay';

const times = { lead: 500, travel: 2960, hold: 320 };
function marks(kind: FilmKind, levels: readonly Level[], height = 1300): FilmMarks {
  const base = smallStory().pass.marks.find((film) => film.film === kind);
  const v = base?.vertebrae[0];
  if (base === undefined || v === undefined) throw new Error('missing outline');
  return { ...base, vertebrae: levels.map((level, id) => {
    const top = (100 + id * 60) * height / 1300;
    const point = (x: number, y: number) => ({ at: [x, y] as [number, number], source: 'auto' as const, pinned: false, inferred: false });
    return { ...v, confidence: { ...v.confidence }, id, level, marks: { kind: 'bending' as const, lines: { sup: [point(10, top), point(30, top)] as [ReturnType<typeof point>, ReturnType<typeof point>], inf: [point(10, top + 20), point(30, top + 20)] as [ReturnType<typeof point>, ReturnType<typeof point>] } } };
  }) };
}

describe('replaying the returned outlines', () => {
  it('reveals equal scores in one batch and counts only Front, in anatomical order', () => {
    const levels = TEMPLATE_LEVELS.standard.filter((level) => level !== 'C7');
    const front = marks('front', levels);
    const side = marks('side', ['L1', 'L2', 'L3', 'L4', 'L5']);
    for (const v of side.vertebrae) v.confidence.score = 0;
    const plan = revealPlan([front, side]);
    if (plan === null) throw new Error('missing plan');
    expect(plan.counted).toEqual(levels.map((_, i) => `front:${String(i)}`));
    const last = times.lead + times.travel * plan.last;
    const before = shownAt(plan, times, last - 1);
    expect(before.count).toBe(0);
    expect([...before.shown]).toEqual(side.vertebrae.map((v) => `side:${String(v.id)}`));
    expect(shownAt(plan, times, last)).toMatchObject({ count: 17, allShown: true });
    expect(replayEnds(plan, times)).toBe(last + times.hold);
    expect(shownAt(plan, { ...times, travel: 0 }, times.lead)).toMatchObject({ count: 17, allShown: true });
  });
  it('does not sequence neighbouring scores, and holds before outlines that need review', () => {
    const film = marks('front', ['T1', 'T2', 'T3', 'T4', 'T5']);
    film.vertebrae.forEach((v, i) => {
      v.confidence.score = [.65, .92, .78, .9, .76][i] ?? 0;
      v.confidence.band = i === 0 ? 'low' : 'medium';
    });
    const plan = revealPlan([film]);
    if (!plan) throw new Error('no plan');
    const [low = 0, top = 0, next = 0, alsoTop = 0, alsoNext = 0] = [...plan.at.values()];
    expect(top).toBe(alsoTop);
    expect(next).toBe(alsoNext);
    expect(next).toBeGreaterThan(top);
    expect(low - next).toBeGreaterThan(next - top);
    expect(low).toBe(plan.last);
    expect([...shownAt(plan, times, times.lead + times.travel * top).shown]).toEqual(['front:1', 'front:3']);
  });
  it('keeps the single outline in the original film coordinates', () => {
    const plan = revealPlan([marks('front', ['T1'], 3900)]);
    expect(plan?.tracks.front?.[0]).toMatchObject({ name: 'T1', quad: [[10, 300], [30, 300], [30, 320], [10, 320]] });
  });
  it('uses the partner’s own scores and leaves C7 out', () => {
    const side = marks('side', ['C7', 'T1', 'T2']);
    for (const v of side.vertebrae) if (v.level === 'T2') v.confidence.score = .22;
    const plan = revealPlan([marks('front', ['T1']), side]);
    expect(plan?.at.has('side:0')).toBe(false);
    expect(plan?.at.get('side:1')).toBeLessThan(plan?.at.get('side:2') ?? 0);
    expect(plan?.last).toBe(plan?.at.get('side:2'));
    expect(revealPlan([marks('front', ['C7'])])).toBeNull();
    expect(revealPlan([marks('side', ['L1', 'L2', 'L3', 'L4', 'L5'])])?.counted).toHaveLength(5);
    expect(revealPlan([marks('bend-left', ['T1'])])).toBeNull();
  });
  it('starts with the strongest level even when that level is at the boundary', () => {
    const film = marks('front', ['T1', 'T2', 'T3']);
    film.vertebrae.forEach((v, i) => { v.confidence.score = [.8, .2, .95][i] ?? 0; });
    const plan = revealPlan([film]);
    expect(plan?.tracks.front?.map((pt) => pt.name)).toEqual(['T3', 'T1', 'T2']);
  });
});
