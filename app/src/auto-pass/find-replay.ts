import type { FilmKind, FilmMarks } from '@/shapes';
import type { FilmSize } from '@/film-viewer/film-space';
import { seeded } from '@/marks/detection';
import { fromFilmMarks } from '@/marks/from-film-marks';

/** After the answer lands: the wait before the first vertebra's run, the run down the spine, and the hold after it. */
export interface ReplayTimes { lead: number; travel: number; hold: number }
/**
 * The design's measures, in film pixels on a film `filmHeight` tall: the run
 * starts `edge` above the highest outline and ends as far below the lowest.
 * `height` is the scanner's trail, which the stage draws; the plan needs only the run.
 */
export interface LightMeasures { height: number; edge: number; filmHeight: number }
export interface RevealPlan {
  /** When each outline is shown, as a share of the run: `film:id`. */
  at: ReadonlyMap<string, number>;
  counted: readonly string[];
  last: number;
}

/** A level lands up to this share of the gap to its nearer neighbour early or late: about 35 ms at 110 ms a level. */
export const WOBBLE = 0.3;

/**
 * When each level lands. The answer alone sets the order; no kind of watch
 * frame is needed. Front's run sets the times, or Side's when Front has no
 * outlines: a level lands where its middle is on the run down the spine,
 * nudged a little early or late by a seed of its own (its name), never
 * past a neighbour. A level on another film lands with Front's of the same
 * name, or where it is on its own run.
 */
export function revealPlan(marks: readonly FilmMarks[], sizes: Partial<Record<FilmKind, FilmSize>>, light: LightMeasures): RevealPlan | null {
  const films = marks.map((film) => ({
    kind: film.film,
    outlines: fromFilmMarks(film, () => ({ look: 'found', spoken: '' }), () => false)
      .map((m) => ({ key: `${film.film}:${m.key}`, name: m.name, y: m.quad.reduce((sum, p) => sum + p[1], 0) / 4 })),
  }));
  const lead = films.find((film) => film.kind === 'front' && film.outlines.length > 0) ?? films.find((film) => film.kind === 'side' && film.outlines.length > 0);
  if (lead === undefined || lead.outlines.length === 0) return null;
  const shareOn = (film: (typeof films)[number]) => {
    const scale = (sizes[film.kind]?.height ?? light.filmHeight) / light.filmHeight;
    const ys = film.outlines.map((m) => m.y);
    const from = Math.min(...ys) - light.edge * scale;
    const to = Math.max(...ys) + light.edge * scale;
    return (y: number) => (to === from ? 0.5 : (y - from) / (to - from));
  };
  const onLead = shareOn(lead);
  const plain = lead.outlines.map((m) => ({ name: m.name, share: onLead(m.y) })).sort((p, q) => p.share - q.share);
  const shares = new Map(plain.map(({ name, share }, i) => {
    const room = Math.min(share - (plain[i - 1]?.share ?? 0), (plain[i + 1]?.share ?? 1) - share);
    return [name, share + (seeded(name)() * 2 - 1) * WOBBLE * room];
  }));
  const at = new Map<string, number>();
  for (const film of films) {
    if (film.outlines.length === 0) continue;
    const own = shareOn(film);
    for (const m of film.outlines) at.set(m.key, shares.get(m.name) ?? own(m.y));
  }
  return { at, counted: lead.outlines.map((m) => m.key), last: Math.max(...at.values()) };
}

export function shownAt(plan: RevealPlan, times: ReplayTimes, time: number): { shown: ReadonlySet<string>; count: number; allShown: boolean } {
  const share = (time - times.lead) / times.travel;
  const shown = new Set([...plan.at].filter(([, at]) => time >= times.lead && at <= share).map(([key]) => key));
  return { shown, count: plan.counted.filter((key) => shown.has(key)).length, allShown: shown.size === plan.at.size };
}

export function replayEnds(plan: RevealPlan, times: ReplayTimes): number { return times.lead + times.travel * plan.last + times.hold; }
