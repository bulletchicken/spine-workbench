import { LOAD_SCALE } from './load-colour';
import { PLACE_LOAD_WORDS as W, PLACE_WORDS } from '@/words/place';
import { StageCaption } from '../StageCaption';

export function PlacementCaption({ heat = false }: { heat?: boolean }) {
  return <StageCaption className="place-caption">
    {heat && <span className="comparison-scale" title={W.scale}>
      <strong>{W.relative}</strong> {W.low}<i style={{ background: LOAD_SCALE }} />{W.peak}
    </span>}
    {PLACE_WORDS.sizing}
  </StageCaption>;
}
