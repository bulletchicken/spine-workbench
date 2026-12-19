import { SIDE_WORDS as S } from '@/words/side';
import { shownAt } from '@/auto-pass/find-replay';
import type { FindReplayClock } from '@/auto-pass/find-replay-clock';
import type { DockAction, DockSpec } from '@/guide/dock-spec';
import { lookLevels } from '@/review/look-levels';
import { compareLevels, type FilmMarks } from '@/shapes';
import type { FindState } from '@/view-state/find-state';
import { faultWords } from '@/words/faults';
import { FIND_WORDS as W, SCAN_WORDS } from '@/words/find';

export interface FindDockState {
  trainedSide?: boolean;
  reviewSide?: () => void;
  checkedSide?: boolean;
  find: FindState;
  films: readonly FilmMarks[];
  inPlace: number;
  replay: ReturnType<FindReplayClock['getState']>;
  /** The made-up case's four films go through the hand-built search, which takes long enough to say so. */
  slowSearch: boolean;
  laterStep: DockAction | null;
}
export interface FindActions { review: () => void; looksRight: () => void; backToFilms: () => void; tryAgain: () => void; frontAlone: () => void }

export function findDock(state: FindDockState, act: FindActions): DockSpec {
  const { find, films, replay, trainedSide = false } = state;
  const count = films.find((film) => film.film === 'front')?.vertebrae.filter((v) => compareLevels(v.level, 'T1') >= 0).length ?? 0;
  const side = films.find((f) => f.film === 'side');
  const sideCount = side?.vertebrae.length ?? 0;
  const sideOnly = count === 0 && sideCount > 0;
  // The fit needs two levels. A Side brings its own only when it has two of them.
  const tooFew = count > 0 && (films.find((film) => film.film === 'front')?.vertebrae.length ?? 0) < 2 && sideCount < 2;
  const searchedSideOnly = find.kinds.length === 1 && find.kinds[0] === 'side';
  const needed = lookLevels(films.filter((f) => !trainedSide || f.film !== 'side')).filter((entry) => !find.looked.includes(entry.level));
  const level = find.review === null ? undefined : find.reviewing[find.review];
  if (level !== undefined) {
    const entry = lookLevels(films.filter((f) => !trainedSide || f.film !== 'side')).find((entry) => entry.level === level);
    const both = entry?.on.front !== undefined && entry.on.side !== undefined;
    return {
      scene: 'review', sentence: W.needsALook(level),
      helper: { kind: 'count', count: W.reviewCount((find.review ?? 0) + 1, find.reviewing.length), spoken: W.reviewCount((find.review ?? 0) + 1, find.reviewing.length), share: ((find.review ?? 0) + 1) / find.reviewing.length, words: entry?.why === 'filled-in' ? W.filledIn : both ? W.checkOutline : W.checkOutlineOne },
      primary: { label: W.looksRight, press: act.looksRight },
    };
  }
  if (find.phase === 'failed') {
    const code = find.failure ?? 'engine-crashed';
    const alone = find.searched === 1;
    const noSpine = code === 'pass-no-spine-found';
    const filmFault = noSpine || ['pass-film-too-small', 'pass-flat-film', 'pass-too-little-usable', 'pass-strip-too-short'].includes(code);
    return {
      scene: 'failed',
      sentence: filmFault ? noSpine ? alone ? searchedSideOnly ? S.noSpine : W.noSpineFront : W.noSpineSome : alone ? searchedSideOnly ? S.notSearched : W.notSearchedFront : W.notSearchedSome : W.stopped,
      helper: { kind: 'words', words: [noSpine ? alone ? W.noSpineFrontHelp : W.noSpineSomeHelp : W.faultHelp(faultWords(code).title)] },
      ...(filmFault && alone ? {} : { quiet: { label: W.backToFilms, press: act.backToFilms } }),
      primary: filmFault ? alone ? { label: W.backToFilms, press: act.backToFilms } : { label: W.frontAlone, press: act.frontAlone } : { label: W.tryAgain, press: act.tryAgain },
    };
  }
  // The registered destination controls both the waiting and the finished dock.
  const next = state.laterStep === null ? {} : { primary: { ...state.laterStep, label: W.buildTheSpine, disabled: find.phase !== 'found' || count === 0 || tooFew } };
  if (find.phase !== 'found') {
    const plan = replay.plan;
    if (find.phase === 'replaying' && plan !== null) {
      const { shown, count } = shownAt(plan, replay.times, replay.time);
      return {
        scene: 'finding', sentence: W.finding,
        helper: {
          kind: 'levels', words: count === 0 ? W.locating : W.outlining,
          slots: plan.counted.map((key) => shown.has(key)), count: W.count(count, plan.counted.length), shown: count,
        },
        ...next,
      };
    }
    const waiting = state.slowSearch && find.searched > 1 ? `${W.searching(find.searched)} ${W.aboutFifteenSeconds}`
      : searchedSideOnly ? S.searching : W.searching(find.searched);
    return {
      scene: 'finding', sentence: W.finding,
      helper: { kind: 'words', words: [find.stage !== null ? SCAN_WORDS[find.stage] : waiting] },
      ...next,
    };
  }
  const estimated = films.find((film) => film.film === 'front')?.naming.flags.includes('estimated') ?? false;
  const words = estimated ? W.estimated : needed.length > 0 ? W.marked(needed.map((entry) => entry.level), state.inPlace) : W.allLookRight;
  const helper = sideOnly ? S.noFront : tooFew ? W.needTwo
    : trainedSide && !state.checkedSide && sideCount > 0 ? estimated ? S.both : `${words} ${S.check}`
    : words;
  return {
    scene: 'found', sentence: sideOnly ? S.found(sideCount) : `${W.found(count)}${needed.length > 0 ? ` ${W.needALook(needed.length)}` : ''}`,
    helper: !sideOnly && !tooFew && !trainedSide && needed.length > 0 ? { kind: 'look', words } : { kind: 'words', words: [helper] },
    ...(state.reviewSide === undefined ? {} : { actions: [{ label: S.review, press: state.reviewSide }] }),
    ...(needed.length > 0 ? { quiet: { label: W.review(needed.length), press: act.review } } : {}),
    ...next,
  };
}
