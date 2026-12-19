import { expect, it, vi } from 'vitest';
import { sideReviewDock } from './side-review-dock';

it('keeps both directions, the original labels and a way back in the side review', () => {
  const rename = vi.fn(), approve = vi.fn(), exclude = vi.fn(), close = vi.fn();
  const review = sideReviewDock('too-high', rename, approve, exclude, close);
  expect(review.control?.chosen).toBe('too-high');
  expect(review.control?.options.map((o) => o.id)).toEqual(['original', 'too-high', 'too-low']);
  review.control?.choose('too-low');
  review.control?.choose('original');
  review.control?.choose('unknown');
  expect(rename.mock.calls).toEqual([['too-low'], ['original']]);
  review.primary?.press();
  review.actions?.[0]?.press();
  review.quiet?.press();
  for (const action of [approve, exclude, close]) expect(action).toHaveBeenCalledOnce();
});
