import { describe, expect, it } from 'vitest';
import { DETECTION, detection, pinOffsetAt, seeded, settledAt } from './detection';

const LEVELS = ['T1', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'T8', 'T9', 'T10', 'T11', 'T12', 'L1', 'L2', 'L3', 'L4', 'L5'];
const ALL = ['front', 'side', 'bend-left', 'bend-right'].flatMap((film) => LEVELS.map((level) => detection(`${film}:${level}`, 80)));
const PINS = ALL.flatMap((each) => each.pins);
const missOf = (offset: { dx: number; dy: number } | null) => (offset === null ? Number.NaN : Math.hypot(offset.dx, offset.dy));

describe('a vertebra landing', () => {
  it('lands the same way every time from the same film and level, and another way from another', () => {
    expect(detection('front:T7', 80)).toEqual(detection('front:T7', 80));
    expect(detection('front:T7', 80)).not.toEqual(detection('side:T7', 80));
    expect(detection('front:T7', 80)).not.toEqual(detection('front:T8', 80));
    const next = seeded('front:T7:0');
    const again = seeded('front:T7:0');
    expect([next(), next(), next()]).toEqual([again(), again(), again()]);
  });

  it('drops its four pins within 110 ms, each off its corner by 2 to 5 screen pixels', () => {
    for (const pin of PINS) {
      expect(pin.land).toBeGreaterThanOrEqual(0);
      expect(pin.land).toBeLessThanOrEqual(DETECTION.landWithin);
      expect(pinOffsetAt(pin, pin.land - 1)).toBeNull();
      expect(missOf(pinOffsetAt(pin, pin.land))).toBeGreaterThanOrEqual(DETECTION.miss[0] - 0.01);
      expect(missOf(pinOffsetAt(pin, pin.land))).toBeLessThanOrEqual(DETECTION.miss[1] + 0.01);
    }
    // They do not all land together.
    expect(new Set(ALL[0]?.pins.map((pin) => pin.land)).size).toBeGreaterThan(1);
  });

  it('steps each pin onto its corner in one jump or two, each guess held 60 to 80 ms, about one pin in four twice', () => {
    for (const pin of PINS) {
      expect([1, 2]).toContain(pin.guesses.length);
      let from = pin.land;
      let miss = missOf(pinOffsetAt(pin, pin.land));
      for (const guess of pin.guesses) {
        expect(guess.until - from).toBeGreaterThanOrEqual(DETECTION.hold[0]);
        expect(guess.until - from).toBeLessThanOrEqual(DETECTION.hold[1]);
        // Each step only tightens the estimate.
        const after = missOf(pinOffsetAt(pin, guess.until));
        expect(after).toBeLessThan(miss);
        [from, miss] = [guess.until, after];
      }
      expect(pinOffsetAt(pin, settledAt(pin))).toEqual({ dx: 0, dy: 0 });
    }
    const twice = PINS.filter((pin) => pin.guesses.length === 2).length / PINS.length;
    expect(twice).toBeGreaterThan(0.15);
    expect(twice).toBeLessThan(0.35);
  });

  it('draws the upper endplate, the lower, then the sides, each once both its pins have settled, and closes after the last', () => {
    for (const each of ALL) {
      expect(each.edges.map((edge) => [edge.from, edge.to])).toEqual([[0, 1], [3, 2], [0, 3], [1, 2]]);
      const starts = each.edges.map((edge) => edge.start);
      expect(starts).toEqual([...starts].sort((a, b) => a - b));
      for (const edge of each.edges) {
        expect(edge.start).toBeGreaterThanOrEqual(Math.max(settledAt(each.pins[edge.from] ?? { land: 0, guesses: [] }), settledAt(each.pins[edge.to] ?? { land: 0, guesses: [] })));
      }
      expect(each.closed).toBe(Math.max(...starts) + 80);
      // Quick: whole within half a second of being shown.
      expect(each.closed).toBeLessThanOrEqual(500);
    }
  });
});
