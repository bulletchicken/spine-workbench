import { compareLevels, type FilmKind, type FilmMarks } from '@/shapes';
import type { Quad } from '@/marks/mark-to-draw';
import { fromFilmMarks } from '@/marks/from-film-marks';
import { needsALook } from '@/review/needs-a-look';

export interface ReplayTimes { lead: number; travel: number; hold: number }
export interface ScanTarget { at: number; name: string; quad: Quad }
export interface RevealPlan {
  tracks: Partial<Record<FilmKind, ScanTarget[]>>;
  at: ReadonlyMap<string, number>;
  counted: readonly string[];
  last: number;
}

/** Display the result in groups. Small score differences don't merit a
 * separate frame. Leave time to see the transition to the review group.
 * These times are for reading the results, never an inference progress bar. */
function moments(film: FilmMarks) {
  const levels = film.vertebrae.filter((v) => compareLevels(v.level, 'T1') >= 0)
    .map((v) => ({ level: v.level, score: v.confidence.score, review: needsALook(v) }))
    .sort((a, b) => Number(a.review) - Number(b.review) || b.score - a.score);
  const starts = new Map<string, number>();
  // The side landmark network returns its five sets of corners together
  // and gives no per-level ranking.
  if (film.film === 'side' && levels.every((v) => v.score === 0)) {
    for (const v of levels) starts.set(v.level, .095);
    return starts;
  }
  let first = levels[0];
  let gap = 0;
  for (const v of levels) {
    if (first !== undefined && (first.review !== v.review || first.score - v.score >= .05)) {
      gap += .055 + .21 * Math.sqrt(Math.abs(first.score - v.score));
      if (v.review !== first.review) gap += .16;
      first = v;
    }
    starts.set(v.level, gap);
  }
  const scale = Math.max(1, gap / .74);
  for (const [level, offset] of starts) starts.set(level, .19 + offset / scale);
  return starts;
}

export function revealPlan(marks: readonly FilmMarks[]): RevealPlan | null {
  const at = new Map<string, number>();
  const tracks: RevealPlan['tracks'] = {};
  const keys = new Map<FilmKind, string[]>();
  for (const film of marks) {
    const starts = moments(film);
    const outlines = fromFilmMarks(film, () => ({ look: 'found', spoken: '' }), () => false);
    const ids: string[] = [];
    tracks[film.film] = outlines.map(({ key, name, quad }) => {
      const id = `${film.film}:${key}`;
      const share = starts.get(name) ?? .19;
      ids.push(id);
      at.set(id, share);
      return { at: share, name, quad };
    }).sort((a, b) => a.at - b.at);
    if (ids.length > 0) keys.set(film.film, ids);
  }
  const counted = keys.get('front') ?? keys.get('side');
  if (!counted) return null;
  return { at, tracks, counted, last: Math.max(...at.values()) };
}

export function shownAt(plan: RevealPlan, times: ReplayTimes, time: number): { shown: ReadonlySet<string>; count: number; allShown: boolean } {
  const shown = new Set([...plan.at].filter(([, at]) => times.lead + at * times.travel <= time).map(([key]) => key));
  return { shown, count: plan.counted.filter((key) => shown.has(key)).length, allShown: shown.size === plan.at.size };
}

export function replayEnds(plan: RevealPlan, times: ReplayTimes): number { return times.lead + times.travel * plan.last + times.hold; }
