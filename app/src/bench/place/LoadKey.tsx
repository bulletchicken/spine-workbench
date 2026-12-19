import type { ImageRight } from '@/shapes';
import { PLACE_LOAD_WORDS as W } from '@/words/place';
import { LOAD_SCALE, type peakAnchors } from './load-colour';
import { placeState } from './place-state';
import { filmSide } from './placement-view';

export function LoadKey({ peaks, facing, pressed }: { pressed: string | null; peaks: ReturnType<typeof peakAnchors>; facing: ImageRight }) {
  return <aside className="load-key glass" aria-label={W.relative}>
    <strong>{W.relative}</strong>
    <div className="load-scale"><span>{W.low}</span><i style={{ background: LOAD_SCALE }} /><span>{W.peak}</span></div>
    <p>{W.scale}</p>
    {peaks.length > 0 && <div className="peak-list" role="group" aria-label={W.highest}>
      <strong>{W.highest}</strong>
      <p>{W.film}</p>
      {peaks.map(({ anchor, index, share, colour }, rank) => {
        const id = 'anchor:' + String(index);
        return <button key={id} type="button" aria-pressed={id === pressed} onClick={() => {
          placeState.setState({ pressed: placeState.getState().pressed === id ? null : id, hovered: null, keyboard: true });
        }}>
          <span className="rank num" style={{ borderColor: colour }} aria-hidden="true">{rank + 1}</span>
          <span className="num">{anchor.level}</span>
          <span className="peak-side">{filmSide(anchor.side, facing)}</span>
          <span className="num">{W.percent(share)}</span>
        </button>;
      })}
    </div>}
  </aside>;
}
