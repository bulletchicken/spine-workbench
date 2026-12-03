import { expect, it } from 'vitest';
import { createFindReplay } from './find-replay-clock';
import { replayEnds, type RevealPlan } from './find-replay';

it('reveals outlines at their moments and stops after the hold', () => {
  const c = createFindReplay();
  const plan: RevealPlan = { at: new Map([['front:1', 0.1], ['front:2', 0.5], ['front:3', 0.9]]), counted: ['front:1', 'front:2', 'front:3'], last: 0.9 };
  const times = { lead: 240, travel: 2000, hold: 560 };
  c.getState().advance(1000);
  expect(c.getState().time).toBe(0);
  c.getState().start(plan, times);
  c.getState().advance(240);
  expect(c.getState().revealed).toBe(0);
  let last = 240;
  for (const [share, count] of [[0.1, 1], [0.5, 2], [0.9, 3]] as const) {
    const time = 240 + share * 2000;
    c.getState().advance(time - last);
    last = time;
    expect(c.getState().revealed).toBe(count);
  }
  expect(c.getState().allShown).toBe(true);
  c.getState().pause();
  c.getState().advance(500);
  expect(c.getState().time).toBe(last);
  c.getState().start(plan, times);
  c.getState().advance(100000);
  expect(c.getState()).toMatchObject({ playing: false, time: replayEnds(plan, times), revealed: 3 });
  c.getState().clear();
  expect(c.getState()).toMatchObject({ plan: null, time: 0, revealed: 0, allShown: false });
});
