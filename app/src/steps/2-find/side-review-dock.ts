import { useState } from 'react';
import { useStore } from 'zustand';
import { clearSpineBuild } from '@/bench/three/build-spine';
import { caseStore, useCase } from '@/case-state/case-store';
import { filmPixels } from '@/case-state/film-pixels';
import type { EngineClient } from '@/engine-room/engine-client';
import type { DockSpec } from '@/guide/dock-spec';
import { renamedSide, sideReviewKey, type SideNameChange } from '@/review/side-review';
import type { FilmMarks } from '@/shapes';
import { currentStep } from '@/view-state/current-step';
import { filmOrigins } from '@/view-state/film-origins';
import { findState, type FindState } from '@/view-state/find-state';
import { fitSources } from '@/view-state/fit-sources';
import { SIDE_WORDS as W } from '@/words/side';

type Names = SideNameChange | 'original';

export function sideReviewDock(chosen: Names, choose: (value: Names) => void, approve: () => void, exclude: () => void, close: () => void): DockSpec {
  return {
    scene: 'review', focus: 'quiet', sentence: W.reviewPrompt, helper: { kind: 'words', words: [W.reviewHelp] },
    control: {
      label: W.names, chosen,
      options: [{ id: 'original', label: W.original }, { id: 'too-high', label: W.high }, { id: 'too-low', label: W.low }],
      choose: (id) => { if (id === 'original' || id === 'too-high' || id === 'too-low') choose(id); },
    },
    quiet: { label: W.back, press: close },
    actions: [{ label: W.exclude, press: exclude }],
    primary: { label: W.looksRight, press: approve },
  };
}

function renameSide(baseline: FilmMarks, current: FilmMarks, change: Names) {
  const renamed = change === 'original' ? baseline : renamedSide(baseline, change);
  if (JSON.stringify(current) === JSON.stringify(renamed)) return;
  clearSpineBuild();
  // Choices always start from the same labels, even after changing one's mind.
  const last = caseStore.getState().history.undo.at(-1);
  if (last?.after.side?.marks === current && JSON.stringify(last.before.side?.marks) === JSON.stringify(baseline)) {
    caseStore.getState().undo();
    if (change === 'original') return;
  }
  const { version } = caseStore.getState();
  caseStore.getState().apply([{ kind: 'replace-marks', marks: renamed, basedOn: version, cause: { by: 'auto-pass' } }]);
}

function leaveSideOut(engine: EngineClient) {
  clearSpineBuild();
  engine.retireFilm('side');
  filmPixels.getState().retired('side');
  fitSources.getState().forget('side');
  filmOrigins.getState().forget('side');
  caseStore.getState().apply([{ kind: 'remove-film', film: 'side' }]);
  findState.getState().approveSide('');
  findState.getState().look(null);
  if (!caseStore.getState().case.marks.some((m) => m.film === 'front' && m.vertebrae.length > 0)) {
    findState.getState().clear();
    currentStep.getState().go('films');
  }
}

/** Keep both films in view and their camera placements unchanged while
 * choosing labels. A different opening must never inherit this review. */
export function useSideReview(engine: EngineClient, find: FindState) {
  const [reviewing, setReviewing] = useState<number | null>(null);
  const source = useStore(fitSources, (s) => s.films.side);
  const opening = useStore(filmPixels, (s) => s.openings.side);
  const revision = useCase((s) => s.changedAt.side);
  const marks = useCase((s) => s.case.marks.find((m) => m.film === 'side'));
  const baseline = find.sideBaseline;
  const close = () => { setReviewing(null); };
  if (find.phase !== 'found' || find.review !== null || source?.finder !== 'trained' ||
    source.opening !== opening || !marks || !baseline) return { spec: null, entry: {}, close };

  const key = sideReviewKey(marks, revision);
  const entry = { reviewSide: () => { setReviewing(opening); }, checkedSide: find.sideLooked === key };
  if (reviewing !== opening) return { spec: null, entry, close };
  const first = marks.vertebrae[0]?.level;
  const choice = first === baseline.vertebrae[0]?.level ? 'original' : first === 'T12' ? 'too-low' : 'too-high';
  const spec = sideReviewDock(choice,
    (change) => { renameSide(baseline, marks, change); },
    () => { findState.getState().approveSide(key); close(); },
    () => { leaveSideOut(engine); close(); }, close,
  );
  return { spec, entry, close };
}
