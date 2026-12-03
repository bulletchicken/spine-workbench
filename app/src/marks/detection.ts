// How one vertebra lands while a search's answer is shown, as plain data:
// its four pins drop a little apart, each at a first guess a few screen
// pixels off its corner, and step onto the corner once or twice, the way
// an estimate tightens. When both pins of an edge have settled, the edge
// snaps in between them: the upper endplate, the lower, then the sides.
// Once the outline is closed its fill and name come and the pins go.
//
// Every number comes from a seed (the film and the level, then the
// corner), so a replay, a test and a recording repeat exactly. These are
// data, not CSS tokens, as the pass's beats are: under reduced motion
// nothing here is shown at all, so there is nothing to shorten.

/** The detection's own numbers. Times in ms after the vertebra arrives; misses in screen pixels. */
export const DETECTION = {
  /** The four pins land within this long. */
  landWithin: 110,
  /** A guess holds for between these before its pin steps. */
  hold: [60, 80],
  /** A first guess misses its corner by between these. */
  miss: [2, 5],
  /** The share of pins that step twice: about one in four. */
  twice: 0.25,
  /** A second guess keeps between these shares of the first's miss. */
  tighten: [0.25, 0.45],
  /** An edge starts no sooner than this after the edge before it; the second side up to half of it after the first. */
  edgeAfter: 40,
} as const;

/** Where a pin stands off its corner, in screen pixels, until `until`. */
export interface Guess {
  dx: number;
  dy: number;
  until: number;
}

export interface Pin {
  /** When it appears. */
  land: number;
  /**
   * Offsets that add up to where it stands, each dropped at its `until`;
   * the first is dropped first. Once all are gone the pin is on its corner.
   */
  guesses: readonly Guess[];
}

/** An edge between two corners of the outline, drawn from the first to the second. */
export interface Edge {
  from: 0 | 1 | 2 | 3;
  to: 0 | 1 | 2 | 3;
  start: number;
}

export interface Detection {
  /** In the outline's corner order: upper left, upper right, lower right, lower left. */
  pins: readonly Pin[];
  /** The upper endplate, the lower, the left side, the right side. */
  edges: readonly Edge[];
  /** The outline is whole: the last edge has drawn. Its fill and name come now, and the pins go. */
  closed: number;
}

/** A number from 0 up to 1 that always follows from the same seed: FNV-1a into mulberry32. */
export function seeded(seed: string): () => number {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i += 1) hash = Math.imul(hash ^ seed.charCodeAt(i), 16777619);
  let state = hash >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const between = (next: () => number, [low, high]: readonly [number, number]) => low + (high - low) * next();
const hundredths = (value: number) => Math.round(value * 100) / 100;

function pinOf(seed: string): Pin {
  const next = seeded(seed);
  const land = Math.round(DETECTION.landWithin * next());
  const miss = between(next, DETECTION.miss);
  const angle = 2 * Math.PI * next();
  const first = { dx: miss * Math.cos(angle), dy: miss * Math.sin(angle) };
  const firstUntil = land + Math.round(between(next, DETECTION.hold));
  if (next() >= DETECTION.twice) return { land, guesses: [{ dx: hundredths(first.dx), dy: hundredths(first.dy), until: firstUntil }] };
  // The second guess is nearer, and a little to one side of the first.
  const keep = between(next, DETECTION.tighten);
  const turn = angle + (next() - 0.5) * 1.2;
  const second = { dx: miss * keep * Math.cos(turn), dy: miss * keep * Math.sin(turn) };
  return {
    land,
    guesses: [
      { dx: hundredths(first.dx - second.dx), dy: hundredths(first.dy - second.dy), until: firstUntil },
      { dx: hundredths(second.dx), dy: hundredths(second.dy), until: firstUntil + Math.round(between(next, DETECTION.hold)) },
    ],
  };
}

/** When a pin is on its corner. */
export function settledAt(pin: Pin): number {
  return pin.guesses.reduce((last, guess) => Math.max(last, guess.until), pin.land);
}

/** How far off its corner a pin stands at time t, in screen pixels; null before it lands. */
export function pinOffsetAt(pin: Pin, t: number): { dx: number; dy: number } | null {
  if (t < pin.land) return null;
  return pin.guesses.filter((guess) => t < guess.until).reduce((sum, guess) => ({ dx: sum.dx + guess.dx, dy: sum.dy + guess.dy }), { dx: 0, dy: 0 });
}

/**
 * One vertebra's detection. `seed` names it (`front:T7`); `edgeLasts` is
 * how long an edge takes to draw, the design's `--dur-edge`.
 */
export function detection(seed: string, edgeLasts: number): Detection {
  const pins = [0, 1, 2, 3].map((corner) => pinOf(`${seed}:${String(corner)}`));
  const settled = pins.map(settledAt);
  const at = (corner: number) => settled[corner] ?? 0;
  const top = Math.max(at(0), at(1));
  const bottom = Math.max(at(2), at(3), top + DETECTION.edgeAfter);
  const left = Math.max(at(0), at(3), bottom + DETECTION.edgeAfter);
  const right = Math.max(at(1), at(2), left + Math.round((DETECTION.edgeAfter / 2) * seeded(`${seed}:sides`)()));
  const edges: Edge[] = [
    { from: 0, to: 1, start: top },
    { from: 3, to: 2, start: bottom },
    { from: 0, to: 3, start: left },
    { from: 1, to: 2, start: right },
  ];
  return { pins, edges, closed: Math.max(...edges.map((edge) => edge.start)) + edgeLasts };
}
