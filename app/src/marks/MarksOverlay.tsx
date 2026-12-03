import { Fragment, type CSSProperties, type ReactNode } from 'react';
import type { FilmLayerProps } from '@/film-viewer/film-space';
import type { Detection } from './detection';
import type { MarkToDraw, Quad } from './mark-to-draw';
import './marks.css';

export interface MarksOverlayProps {
  /** For a screen reader: "Outlines on the Front film". */
  label: string;
  /** Every vertebra to draw, top to bottom. */
  marks: readonly MarkToDraw[];
  /** The key of the outline pointed at. */
  on: string | null;
  /** In a review: the key of the one outline in focus; the rest stand back. */
  only: string | null;
  /** The pointer came onto a shown outline (its key) or left it (`null`). */
  onPoint?: (key: string | null) => void;
}

const pointsOf = (quad: Quad) => quad.map((corner) => `${String(corner[0])},${String(corner[1])}`).join(' ');
const rightOf = (quad: Quad) => Math.max(...quad.map((corner) => corner[0]));
const middleOf = (quad: Quad) => (quad[0][1] + quad[1][1] + quad[2][1] + quad[3][1]) / 4;

/** When each of a part's animations starts, in ms after its vertebra is shown. */
const after = (...times: number[]): CSSProperties => ({ animationDelay: times.map((time) => `${String(time)}ms`).join(', ') });
/** A guess's offset is in screen pixels, so it stays the same size while the film zooms. */
const off = (dx: number, dy: number) => `translate(calc(${String(dx)}px / var(--k)), calc(${String(dy)}px / var(--k)))`;

/**
 * The parts a vertebra lands with, in one of its two passes: an edge
 * between each pair of corners, then a pin on each corner. The edges and
 * pins of the casing pass are their casings. They go once it has closed;
 * the stylesheet does every step, at the times written on each part.
 */
function landing(quad: Quad, found: Detection): ReactNode {
  return (
    <>
      {found.edges.map((edge) => (
        <line key={`edge ${String(edge.from)} ${String(edge.to)}`} className="edge" x1={quad[edge.from][0]} y1={quad[edge.from][1]} x2={quad[edge.to][0]} y2={quad[edge.to][1]} pathLength={1} style={after(edge.start, found.closed)} />
      ))}
      {found.pins.map((pin, corner) => (
        <Fragment key={`pin ${String(corner)}`}>
          {pin.guesses.reduceRight<ReactNode>(
            (inner, guess) => (
              <g className="guess" style={{ transform: off(guess.dx, guess.dy), ...after(guess.until) }}>
                {inner}
              </g>
            ),
            <circle className="pin" cx={quad[corner as 0 | 1 | 2 | 3][0]} cy={quad[corner as 0 | 1 | 2 | 3][1]} style={after(pin.land, found.closed)} />,
          )}
        </Fragment>
      ))}
    </>
  );
}

/**
 * Every outline of one film, drawn as the design system's stylesheet lays it
 * out, in film pixels: first every vertebra's fill and casing, then every
 * vertebra's line and name, so that no casing darkens a neighbour's line.
 * The two groups of a vertebra carry the same state classes, and nothing here
 * names a colour or a width. The name is always drawn; its tile's
 * `data-names` hides it on the small films.
 *
 * A vertebra shown with a detection lands as pins and edges first
 * (`.landing`); each of those parts carries only its own seeded times, and
 * its outline, fill and name wait for the time it closes. Once closed it is
 * the same outline as any other.
 *
 * Only a shown outline answers the pointer, and none while a review is on.
 * Nothing here takes focus or a press: the review walks the outlines that
 * matter by name. It assumes the film is shown as stored, not turned.
 *
 * A FilmLayer part: `useLayer('outlines', MarksOverlay, { label, marks, on, only, onPoint })`.
 */
export function MarksOverlay({ label, marks, on, only, onPoint }: MarksOverlayProps & FilmLayerProps) {
  const found = (mark: MarkToDraw) => (mark.shown ? mark.detection : undefined);
  const classes = (base: string, mark: MarkToDraw) =>
    [base, mark.shown && 'found', found(mark) !== undefined && 'landing', mark.look === 'look' && 'look', on === mark.key && 'on', only === mark.key && 'focus'].filter((each) => each !== false).join(' ');
  const answers = (mark: MarkToDraw) => onPoint !== undefined && mark.shown && only === null;
  // Until it closes, a landing outline's own line, casing and fill wait in a group that holds their times.
  const closing = (mark: MarkToDraw, shape: ReactNode) => {
    const detection = found(mark);
    return detection === undefined ? shape : <g className="closing" style={after(detection.closed)}>{shape}</g>;
  };
  return (
    <g className="marks" role="group" aria-label={label}>
      {marks.map((mark) => {
        const detection = found(mark);
        return (
          <g key={`under ${mark.key}`} className={classes('mark under', mark)} aria-hidden="true">
            {closing(mark, <polygon points={pointsOf(mark.quad)} pathLength={1} />)}
            {detection !== undefined && landing(mark.quad, detection)}
          </g>
        );
      })}
      {marks.map((mark) => {
        const detection = found(mark);
        return (
          <g key={mark.key} className={classes('mark', mark)} role="group" aria-label={mark.spoken} aria-hidden={mark.shown ? undefined : true}>
            {closing(
              mark,
              <polygon
                points={pointsOf(mark.quad)}
                pathLength={1}
                onPointerEnter={
                  answers(mark)
                    ? () => {
                        onPoint?.(mark.key);
                      }
                    : undefined
                }
                onPointerLeave={
                  answers(mark)
                    ? () => {
                        onPoint?.(null);
                      }
                    : undefined
                }
              />,
            )}
            {detection !== undefined && landing(mark.quad, detection)}
            <text x={rightOf(mark.quad)} y={middleOf(mark.quad)} style={detection === undefined ? undefined : after(detection.closed)}>
              {mark.name}
            </text>
          </g>
        );
      })}
    </g>
  );
}
