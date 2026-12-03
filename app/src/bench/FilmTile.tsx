import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from 'react';
import type { FilmKind } from '@/shapes';
import { useLayer } from '@/film-viewer/layer-slot';
import type { FilmLayerProps } from '@/film-viewer/film-space';
import { MarksOverlay } from '@/marks/MarksOverlay';
import { TravellingLight, type ReplaySignal } from '@/marks/TravellingLight';
import { THREE_WORDS } from '@/words/three';
import { MARK_WORDS } from '@/words/marks';
import { HungFilm } from './HungFilm';
import type { StageFilm } from './Stage';
import type { Spot } from './stage-layout';
import './FilmTile.css';

interface FilmTileProps {
  controls?: ReactNode;
  /** The card is leaving for good: it fades, but the film keeps the room above it until the tile is handed over. */
  away?: boolean;
  onPress?: () => void;
  selected?: boolean;
  kind: FilmKind;
  spot: Spot;
  index: number;
  film: StageFilm;
  replay: ReplaySignal | null;
  glide?: boolean;
  target: boolean;
  onPoint?: (key: string | null) => void;
}

function Light({ light, replay, width, ...given }: { light: StageFilm['light']; replay: ReplaySignal | null; width: number } & FilmLayerProps) {
  return light === null || replay === null ? null : <TravellingLight {...given} {...light} width={width} signal={replay} />;
}

/**
 * A card laid over the foot of the tile. It arrives with a fade and a rise and leaves with a quick fade;
 * the film is framed in the room above it, and keeps that framing while the card is away.
 */
function useCard(card: RefObject<HTMLDivElement | null>, controls: ReactNode, away: boolean) {
  const showing = controls !== undefined && controls !== null && controls !== false && !away;
  // The card's words are kept while it fades.
  const [last, setLast] = useState<ReactNode>(null);
  if (showing && last !== controls) setLast(controls);
  const [left, setLeft] = useState(!showing);
  if (showing && left) setLeft(false);
  // Measured only while shown, so a card that has gone keeps the room it had.
  const [height, setHeight] = useState(0);
  const mounted = showing || !left;
  useLayoutEffect(() => {
    const part = card.current;
    if (part === null || !mounted) return undefined;
    const measure = () => { if (!part.hasAttribute('data-leaving')) setHeight(part.offsetHeight); };
    const observer = new ResizeObserver(measure);
    observer.observe(part);
    // Gone once its own fade has run, however long the page was busy in between.
    const gone = (event: TransitionEvent) => { if (event.target === part && event.propertyName === 'opacity' && part.hasAttribute('data-leaving')) setLeft(true); };
    part.addEventListener('transitionend', gone);
    return () => { observer.disconnect(); part.removeEventListener('transitionend', gone); };
  }, [card, mounted]);
  useLayoutEffect(() => {
    const part = card.current;
    if (showing || part === null) return undefined;
    // A card that has nothing left to fade, or is not drawn at all, sends no end of transition.
    const timer = window.setTimeout(() => { if (part.getAnimations().length === 0) setLeft(true); }, 400);
    return () => { window.clearTimeout(timer); };
  }, [card, showing]);
  return { room: showing || away ? height : 0, node: !mounted ? null : showing ? controls : last, leaving: !showing };
}

export function FilmTile({ kind, spot, index, film, replay, target, onPoint, glide = true, onPress, selected = false, controls, away = false }: FilmTileProps) {
  const light = useLayer('light', Light, { light: film.light, replay, width: film.size.width });
  const outlines = useLayer('outlines', MarksOverlay, { label: MARK_WORDS.outlinesOn(kind), marks: film.outlines, on: film.on, only: film.only, ...(onPoint === undefined ? {} : { onPoint }) });
  const layers = useMemo(() => [light, outlines], [light, outlines]);
  const cardPart = useRef<HTMLDivElement>(null);
  const card = useCard(cardPart, controls, away);
  return (
    <div className="tile in" role={onPress === undefined ? undefined : 'button'} tabIndex={onPress === undefined ? undefined : 0} aria-label={onPress === undefined ? undefined : THREE_WORDS.railFilm(kind, selected)} onClick={onPress} onKeyDown={onPress === undefined ? undefined : (event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onPress(); } }} data-place={kind} data-names={film.names ? 'on' : 'off'} data-drop-target={target || undefined}
      style={{ '--i': index, '--bw': spot.width, '--bh': spot.height, '--x': spot.x, '--y': spot.y, '--s': 1, '--r': `var(--r-${spot.radius})` } as CSSProperties}>
      <div className="film"><HungFilm kind={kind} size={film.size} pixels={film.pixels} thumbnail={film.thumbnail} layers={layers} frame={film.frame} glide={glide} view={film.view} room={card.room} /></div>
      {card.node !== null && <div ref={cardPart} className="tile-card" data-leaving={card.leaving || undefined} inert={card.leaving || undefined}>{card.node}</div>}
    </div>
  );
}
