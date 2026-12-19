import { useMemo, type CSSProperties } from 'react';
import type { FilmKind } from '@/shapes';
import { useLayer } from '@/film-viewer/layer-slot';
import { MarksOverlay } from '@/marks/MarksOverlay';
import { THREE_WORDS } from '@/words/three';
import { MARK_WORDS } from '@/words/marks';
import { FilmScan } from './FilmScan';
import { HungFilm } from './HungFilm';
import type { StageFilm } from './Stage';
import type { Spot } from './stage-layout';
import './FilmTile.css';

interface FilmTileProps {
  onPress?: () => void;
  selected?: boolean;
  kind: FilmKind;
  spot: Spot;
  index: number;
  film: StageFilm;
  glide?: boolean;
  target: boolean;
  onPoint?: (key: string | null) => void;
}

export function FilmTile({ kind, spot, index, film, target, onPoint, glide = true, onPress, selected = false }: FilmTileProps) {
  const outlines = useLayer('outlines', MarksOverlay, { label: MARK_WORDS.outlinesOn(kind), marks: film.outlines, on: film.on, only: film.only, ...(onPoint === undefined ? {} : { onPoint }) });
  const layers = useMemo(() => [outlines], [outlines]);
  return (
    <div className="tile in" role={onPress === undefined ? undefined : 'button'} tabIndex={onPress === undefined ? undefined : 0} aria-label={onPress === undefined ? undefined : THREE_WORDS.railFilm(kind, selected)} onClick={onPress} onKeyDown={onPress === undefined ? undefined : (event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onPress(); } }} data-place={kind} data-scanning={film.scanning || undefined} data-names={film.names ? 'on' : 'off'} data-drop-target={target || undefined}
      style={{ '--i': index, '--bw': spot.width, '--bh': spot.height, '--x': spot.x, '--y': spot.y, '--s': 1, '--r': `var(--r-${spot.radius})` } as CSSProperties}>
      <div className="film"><HungFilm kind={kind} size={film.size} pixels={film.pixels} thumbnail={film.thumbnail} layers={layers} frame={film.frame} glide={glide} view={film.view} />
        {film.scanning === true && <FilmScan kind={kind} pixels={film.pixels} size={film.size} />}
      </div>
    </div>
  );
}
