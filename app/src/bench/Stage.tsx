import { Fragment, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { cameras } from '@/film-viewer/camera/cameras';
import { fit, lookPoint, zoomOverFit } from '@/film-viewer/camera/camera';
import { comparisonLayout } from './three/comparison-layout';
import { filmSpace } from '@/film-viewer/film-space';
import type { FilmOnPage } from '@/spine-3d/looking/framing';
import type { FilmKind } from '@/shapes';
import { durationOf } from '@/choreography/timing';
import type { FilmSize } from '@/film-viewer/film-space';
import { useStore } from 'zustand';
import { usePageState } from '@/look-and-feel/page-state';
import { spineBuild } from '@/view-state/spine-build';
import type { MarkToDraw } from '@/marks/mark-to-draw';
import type { ReplaySignal } from '@/marks/TravellingLight';
import { FILM_NAMES } from '@/words/film-names';
import { THREE_WORDS } from '@/words/three';
import { STAGE_WORDS } from '@/words/stage';
import type { FilmFrame } from './film-framing';
import { FilmPlaces } from './FilmPlaces';
import { FilmTile } from './FilmTile';
import { flightFrom, fly, readLayout } from './fly-tiles';
import { motionIsReduced, useGlidingCameras } from './glide-cameras';
import { CAPTION, captionSpot, FILM_ORDER, stageLayout, type Spot, type StageLayout, RAIL_HEIGHT, RAIL_GAP } from './stage-layout';

export type Moment = 'films' | 'find' | 'three';
export interface StageFilm {
  view?: import('@/film-viewer/film-space').FilmView;
  size: FilmSize;
  pixels: Uint16Array;
  thumbnail: Uint8Array;
  outlines: readonly MarkToDraw[];
  names: boolean;
  on: string | null;
  only: string | null;
  frame: FilmFrame;
  light: { from: number; to: number; height: number } | null;
}
export interface Held { over: boolean; target: FilmKind | null }
export interface MoveFilm {
  film: StageFilm;
  /** `corner`: the tile's corner radius, px. */
  opening: { x: number; y: number; width: number; height: number; corner: number; placement: import('@/film-viewer/film-space').FilmPlacement };
  rail: { x: number; y: number; width: number; height: number; corner: number; placement: import('@/film-viewer/film-space').FilmPlacement };
}
export interface FilmDriver {
  moment: Moment;
  compared: FilmKind | null;
  separation: number;
  shown(kind: FilmKind, canvas: DOMRect): FilmOnPage | null;
  opening(canvas: DOMRect): FilmOnPage | null;
  moveFilm?(kind: 'front' | 'side', canvas: DOMRect): MoveFilm | null;
  /** False while a page film is still settling: a card leaving, a fade running on it, or a film easing or gliding in its tile. */
  still?(): boolean;
  set(trips: Readonly<Record<FilmKind, number>>): void;
  /** The walls have the films: the tiles show no outlines from here, and take their 3D ones unseen. */
  handOver?(): void;
  finish(): void;
}
export interface StageProps {
  sideControls?: ReactNode;
  compared?: FilmKind | null;
  sheetOpen?: boolean;
  onPressFilm?: (kind: FilmKind) => void;
  forming?: boolean;
  onFilmDriver?: (driver: FilmDriver | null) => void;
  moment: Moment;
  films: Readonly<Record<FilmKind, StageFilm | null>>;
  reading: readonly FilmKind[];
  held: Held;
  leaving: boolean;
  marked: boolean;
  reviewing: boolean;
  replay: ReplaySignal | null;
  onPressPlace?: (kind: FilmKind) => void;
  onPoint?: (film: FilmKind, key: string | null) => void;
}

const NO_ROOM = { top: 0, right: 0, bottom: 0, left: 0 };

interface Measures { width: number; height: number; displayHeight: number; railHeight: number; railGap: number; railBelow: number; dx: number; dy: number; narrow: boolean; tileGap: number; clear: number; maxHeight: number; caption: number }
interface Drawing {
  layout: StageLayout;
  places: Record<FilmKind, Spot>;
  moment: Moment;
  present: string;
  measures: Measures;
  compared: FilmKind | null;
  separation: number;
}

/** Only the page's fractional offset is removed; the pure layout stays in whole stage pixels. */
function onPixels(layout: StageLayout, { dx, dy }: Measures): StageLayout {
  return { displayTop: layout.displayTop - dy, spots: Object.fromEntries(FILM_ORDER.map((kind) => {
    const spot = layout.spots[kind];
    return [kind, spot === null ? null : { ...spot, x: spot.x - dx, y: spot.y - dy }];
  })) as StageLayout['spots'] };
}

function placeSpots(layout: StageLayout): Record<FilmKind, Spot> {
  return Object.fromEntries(FILM_ORDER.map((kind) => {
    const spot = layout.spots[kind];
    if (spot === null) throw new Error('a film place has no spot');
    return [kind, spot];
  })) as Record<FilmKind, Spot>;
}

/** Writes a complete resting layout, also used while a reduced-motion fade holds the old one. */
function draw(tiles: HTMLElement, drawing: Drawing): void {
  const stage = tiles.parentElement;
  if (stage === null) return;
  const display = stage.querySelector<HTMLElement>('.display');
  display?.style.setProperty('--head-y', String(drawing.layout.displayTop));
  const zone = stage.querySelector<HTMLElement>('.dropzone');
  const first = drawing.places.front;
  const last = drawing.places['bend-right'];
  for (const [name, value] of Object.entries({ '--zx': first.x, '--zy': first.y, '--zw': last.x + last.width - first.x, '--zh': first.height + CAPTION, '--tw': first.width, '--th': first.height })) zone?.style.setProperty(name, String(value));
  for (const kind of FILM_ORDER) {
    const spot = drawing.layout.spots[kind] ?? drawing.places[kind];
    const tile = tiles.querySelector<HTMLElement>(`.tile[data-place="${kind}"]`);
    for (const [name, value] of Object.entries({ '--x': spot.x, '--y': spot.y, '--bw': spot.width, '--bh': spot.height, '--s': 1 })) tile?.style.setProperty(name, String(value));
    tile?.style.setProperty('--r', `var(--r-${spot.radius})`);
    stage.querySelector<HTMLElement>(`.place[data-place="${kind}"]`)?.style.setProperty('--px', String(drawing.places[kind].x - first.x));
  }
  drawCaptions(tiles, drawing);
}

function drawCaptions(tiles: HTMLElement, drawing: Drawing): void {
  for (const kind of FILM_ORDER) {
    const at = captionSpot(drawing.layout.spots[kind] ?? drawing.places[kind]);
    const caption = tiles.querySelector<HTMLElement>(`.caption[data-place="${kind}"]`);
    caption?.style.setProperty('--cx', String(at.centreX));
    caption?.style.setProperty('--cy', String(at.top));
  }
}

function captureOpening(part: HTMLElement, drawing: Drawing) {
  const box = part.parentElement?.getBoundingClientRect();
  if (box === undefined) return null;
  return { drawing, box, films: Object.fromEntries(FILM_ORDER.map((kind) => {
    const frame = cameras.frameOf(kind), placement = cameras.placementOf(kind);
    return [kind, frame === null || placement === null ? null : { frame, placement, point: lookPoint(frame, placement), over: zoomOverFit(frame, placement) }];
  })) };
}

export function Stage({ moment, films, reading, held, leaving, marked, reviewing, replay, onPressPlace, onPoint, forming = false, onFilmDriver, compared = null, sheetOpen = false, onPressFilm, sideControls }: StageProps) {
  const tiles = useRef<HTMLDivElement>(null);
  const display = useRef<HTMLHeadingElement>(null);
  const [measures, setMeasures] = useState<Measures>({ width: 0, height: 0, displayHeight: 0, railHeight: RAIL_HEIGHT, railGap: RAIL_GAP, railBelow: 0, dx: 0, dy: 0, narrow: false, tileGap: 0, clear: 0, maxHeight: 0, caption: 0 });
  const [fontsReady, setFontsReady] = useState(false);
  const openingRef = useRef<ReturnType<typeof captureOpening> | null>(null);
  const previous = useRef<Drawing | null>(null);
  // From "Build the 3D spine" until the move is done the films get ready to be handed over: the Side
  // card and the vertebra names leave, and nothing in a tile moves.
  const building = useStore(spineBuild, (s) => s.phase === 'building') && moment === 'find' || forming && moment === 'three';
  useGlidingCameras(tiles);

  useLayoutEffect(() => {
    const stage = tiles.current?.parentElement;
    if (stage === undefined || stage === null) return undefined;
    let mounted = true;
    const measure = (width: number, height: number) => {
      const box = stage.getBoundingClientRect();
      const css = getComputedStyle(stage);
      const value = (name: string) => parseFloat(css.getPropertyValue(name)) || 0;
      const next = { width, height, narrow: window.innerWidth <= value('--break-narrow-w'), tileGap: value('--tile-gap'), clear: value('--space-24'), maxHeight: value('--tile-max-h'), caption: value('--caption-room'), railHeight: parseFloat(css.getPropertyValue('--rail-h')) || RAIL_HEIGHT, railGap: parseFloat(css.getPropertyValue('--rail-gap')) || RAIL_GAP, railBelow: window.innerWidth <= value('--break-narrow-w') ? value('--dock-rows') : 0, displayHeight: display.current?.offsetHeight ?? 0, dx: box.left - Math.floor(box.left), dy: box.top - Math.floor(box.top) };
      setMeasures((was) => Object.keys(next).every((key) => was[key as keyof Measures] === next[key as keyof Measures]) ? was : next);
    };
    measure(stage.clientWidth, stage.clientHeight);
    const observer = new ResizeObserver((entries) => {
      const box = entries[0]?.contentRect;
      if (box !== undefined) measure(box.width, box.height);
    });
    observer.observe(stage);
    // A capped frame can move by half a pixel without its content box changing size.
    const resized = () => { measure(stage.clientWidth, stage.clientHeight); };
    window.addEventListener('resize', resized);
    void document.fonts.ready.then(() => {
      if (!mounted) return;
      measure(stage.clientWidth, stage.clientHeight);
      setFontsReady(true);
    });
    return () => { mounted = false; observer.disconnect(); window.removeEventListener('resize', resized); };
  }, []);

  const present = FILM_ORDER.filter((kind) => films[kind] !== null).join(',');
  const drawing = useMemo<Drawing>(() => {
    const input = { ...measures, present: present.split(',').filter(Boolean) as FilmKind[] };
    const layout = onPixels(stageLayout({ ...input, moment }), measures);
    const comparison = compared === null ? null : comparisonLayout(measures.width, measures.height, measures.narrow ? 0 : measures.railHeight / 2 + measures.tileGap, measures.tileGap, measures.clear, measures.maxHeight, measures.caption);
    if (compared !== null && comparison !== null) layout.spots[compared] = comparison.film;
    return { compared, separation: comparison?.shift ?? 0, layout, places: placeSpots(onPixels(stageLayout({ ...input, moment: 'films' }), measures)), moment, present, measures };
  }, [measures, moment, present, compared]);

  const [findOpening, setFindOpening] = useState<{ drawing: Drawing; films: StageProps['films'] } | null>(null);
  if (moment === 'find' && (findOpening?.drawing !== drawing || findOpening.films !== films)) setFindOpening({ drawing, films });
  // Find's outlines stay on the tiles until the walls take the films. From then the tiles show none, so they
  // take their 3D outlines unseen, early in the move, rather than in the frame it ends.
  const [handedOver, setHandedOver] = useState<object | null>(null);
  const findOutlines = forming && handedOver !== findOpening;

  usePageState('films', reading.length > 0 ? 'landing' : FILM_ORDER.every((kind) => films[kind] !== null) ? 'ready' : 'empty');
  usePageState('ready', fontsReady && measures.width > 0 && measures.height > 0);
  usePageState('drag', held.over);
  usePageState('leaving', leaving);

  useLayoutEffect(() => {
    const part = tiles.current;
    if (part === null) return undefined;
    const was = previous.current;
    const changedMoment = was !== null && (was.moment !== drawing.moment || was.compared !== drawing.compared || (moment === 'find' && was.present !== drawing.present));
    const resized = was === null || was.measures !== drawing.measures;
    previous.current = drawing;
    if (forming && moment === 'three') { fly(part, new Map(), new Map()); draw(part, openingRef.current?.drawing ?? was ?? drawing); return; }
    if (changedMoment && !resized && (motionIsReduced(part) || was.moment !== drawing.moment && (moment === 'three' || was.moment === 'three'))) {
      fly(part, new Map(), new Map());
      draw(part, was);
      part.classList.add('fading');
      const timeout = window.setTimeout(() => {
        part.classList.add('still');
        draw(part, drawing);
        readLayout(part);
        part.classList.remove('still', 'fading');
      }, durationOf(part, '--dur-fade'));
      return () => { window.clearTimeout(timeout); part.classList.remove('fading'); };
    }
    const starts = new Map<HTMLElement, ReturnType<typeof flightFrom>>();
    const rests = new Map<HTMLElement, { x: number; y: number }>();
    part.classList.add('still');
    draw(part, drawing);
    if (changedMoment && !resized) for (const kind of FILM_ORDER) {
      const before = was.layout.spots[kind];
      const after = drawing.layout.spots[kind];
      const tile = part.querySelector<HTMLElement>(`.tile[data-place="${kind}"]`);
      if (before === null || after === null || tile === null || after.width === 0) continue;
      starts.set(tile, flightFrom(before, after));
      rests.set(tile, after);
    }
    if (changedMoment && !resized) drawCaptions(part, was);
    fly(part, starts, rests);
    if (changedMoment && !resized) drawCaptions(part, drawing);
    return undefined;
  }, [drawing, moment, forming]);

  useLayoutEffect(() => {
    const part = tiles.current;
    return () => { if (part !== null) fly(part, new Map(), new Map()); };
  }, []);

  // The driver reads the films as they are: a new films object (Find's outlines resting, say) must not
  // replace the driver, since a new driver starts the move again.
  const filmsNow = useRef(films);
  useLayoutEffect(() => { filmsNow.current = films; }, [films]);
  useLayoutEffect(() => {
    const part = tiles.current;
    if (part === null || onFilmDriver === undefined) return;
    if (moment === 'find') openingRef.current = captureOpening(part, drawing);
    const opening = openingRef.current;
    const stopCapture = moment === 'find' ? cameras.subscribe(() => { openingRef.current = captureOpening(part, drawing); }) : () => undefined;
    const shown = (kind: FilmKind, canvas: DOMRect): FilmOnPage | null => {
      const placement = cameras.placementOf(kind);
      const tile = part.querySelector<HTMLElement>(`.tile[data-place="${kind}"]`);
      if (placement === null || tile === null) return null;
      const box = tile.getBoundingClientRect();
      const first = filmSpace(placement).toScreen([0, 0]);
      const scale = tile.offsetWidth > 0 ? box.width / tile.offsetWidth : 1;
      return { pxPerFilmPx: placement.zoom * scale, firstPixelAt: [box.left - canvas.left + first[0] * scale, box.top - canvas.top + first[1] * scale] };
    };
    let sampledTrips: Readonly<Record<FilmKind, number>> | null = null;
    let placingCamera = false;
    const placeCamera = (kind: FilmKind) => {
      const old = opening?.films[kind], target = drawing.layout.spots[kind];
      if (placingCamera || sampledTrips === null || old == null || target === null) return;
      placingCamera = true;
      const frame = cameras.frameOf(kind);
      // In the rail a film has no card under it.
      if (frame !== null && (frame.viewport.width !== target.width || frame.viewport.height !== target.height || frame.margins.bottom !== 0)) cameras.hang(kind, { ...frame, margins: NO_ROOM, viewport: { width: target.width, height: target.height } });
      cameras.travelTo(kind, old.point, old.over ** (1 - sampledTrips[kind]), false);
      placingCamera = false;
    };
    // Viewer resizing must not replace a sampled camera with its ordinary contain fit.
    const stopSample = cameras.subscribe(placeCamera);
    // The page film's camera as it is now: the move reads it once the films are still.
    const placedNow = (kind: FilmKind) => cameras.placementOf(kind) ?? opening?.films[kind]?.placement ?? null;
    const driver: FilmDriver = {
      moment, compared, separation: drawing.separation, shown,
      moveFilm(kind, canvas) {
        const old = opening?.films[kind], before = opening?.drawing.layout.spots[kind], after = drawing.layout.spots[kind], now = filmsNow.current[kind], placement = placedNow(kind);
        if (opening === null || old == null || before == null || after === null || now === null || placement === null) return null;
        const dx = opening.box.left - canvas.left, dy = opening.box.top - canvas.top;
        // The wall carries the outlines Find showed: once Find is left its own are no longer shown.
        const film = { ...now, outlines: findOpening?.films[kind]?.outlines ?? now.outlines };
        const corner = (radius: string) => parseFloat(getComputedStyle(part).getPropertyValue(`--r-${radius}`)) || 0;
        return { film, opening: { ...before, x: before.x + dx, y: before.y + dy, corner: corner(before.radius), placement }, rail: { ...after, x: after.x + dx, y: after.y + dy, corner: corner(after.radius), placement: fit({ ...old.frame, margins: NO_ROOM, viewport: { width: after.width, height: after.height } }) } };
      },
      opening(canvas) {
        const spot = opening?.drawing.layout.spots.front, placement = placedNow('front');
        if (spot == null || opening === null || placement === null) return shown('front', canvas);
        const first = filmSpace(placement).toScreen([0, 0]);
        return { pxPerFilmPx: placement.zoom, firstPixelAt: [opening.box.left + spot.x + first[0] - canvas.left, opening.box.top + spot.y + first[1] - canvas.top] };
      },
      // Still: no card, no film easing or gliding, and nothing on Front or Side still fading (names, dimming, ground).
      still: () => part.querySelector('.tile-card, [data-settling]') === null && !FILM_ORDER.some((kind) => cameras.isGliding(kind))
        && [...part.querySelectorAll('.tile:is([data-place="front"], [data-place="side"])')].every((tile) => tile.getAnimations({ subtree: true }).every((motion) => motion.playState !== 'running')),
      set(trips) {
        if (opening === null) return;
        sampledTrips = trips;
        part.classList.add('still');
        for (const kind of FILM_ORDER) {
          const from = opening.drawing.layout.spots[kind], to = drawing.layout.spots[kind];
          const tile = part.querySelector<HTMLElement>(`.tile[data-place="${kind}"]`);
          if (from === null || to === null || tile === null || to.width <= 0) continue;
          const p = trips[kind];
          const start = flightFrom(from, to);
          for (const [key, value] of Object.entries({ '--bw': to.width, '--bh': to.height, '--x': start.x + (to.x - start.x) * p, '--y': start.y + (to.y - start.y) * p, '--s': (start.s ** (1 - p)) })) tile.style.setProperty(key, String(value));
          tile.style.setProperty('--r', `var(--r-${to.radius})`);
          placeCamera(kind);
        }
      },
      handOver() { setHandedOver(findOpening); },
      finish() { sampledTrips = null; part.classList.add('still'); draw(part, drawing); for (const kind of FILM_ORDER) cameras.fit(kind, false); readLayout(part); part.classList.remove('still'); },
    };
    onFilmDriver(driver);
    return () => { sampledTrips = null; stopSample(); stopCapture(); onFilmDriver(null); };
  }, [drawing, moment, compared, onFilmDriver, findOpening]);

  const faces = Object.fromEntries(FILM_ORDER.map((kind) => [kind, reading.includes(kind) ? 'reading' : films[kind] === null ? 'empty' : 'filled'])) as Record<FilmKind, 'empty' | 'reading' | 'filled'>;
  return (
    <>
      <h1 ref={display} className="display" style={{ '--head-y': drawing.layout.displayTop } as CSSProperties}>{STAGE_WORDS.display}</h1>
      <FilmPlaces spots={drawing.places} faces={faces} target={held.target} {...(moment === 'films' && onPressPlace !== undefined ? { onPress: onPressPlace } : {})} />
      <div ref={tiles} data-holding={forming && moment === 'three' || undefined} data-walls={forming && moment === 'three' && !findOutlines || undefined} data-building={building || undefined} data-compared={compared ?? undefined} data-sheet={sheetOpen || undefined} className={['tiles', marked && 'marked', reviewing && !building && 'reviewing'].filter(Boolean).join(' ')}>
        {FILM_ORDER.map((kind, index) => {
          const film = films[kind];
          const spot = (forming && moment === 'three' ? findOpening?.drawing.layout.spots[kind] : null) ?? drawing.layout.spots[kind] ?? drawing.places[kind];
          const caption = captionSpot(spot);
          const rail = compared === kind ? stageLayout({ ...measures, present: present.split(',') as FilmKind[], moment: 'three' }).spots[kind] : null;
          return (
            <Fragment key={kind}>
              {film !== null && <FilmTile controls={kind === 'side' && moment !== 'three' ? sideControls : undefined} away={building} kind={kind} index={index} film={moment === 'three' ? { ...film, outlines: findOutlines ? findOpening?.films[kind]?.outlines ?? film.outlines : film.outlines, names: findOutlines ? findOpening?.films[kind]?.names ?? film.names : compared === kind, on: film.on, only: null, frame: forming ? findOpening?.films[kind]?.frame ?? film.frame : { kind: 'whole' }, light: null } : film} spot={spot} {...(moment === 'three' && onPressFilm !== undefined ? { onPress: () => { onPressFilm(kind); }, selected: compared === kind } : {})} glide={moment !== 'three'} replay={replay} target={held.target === kind}
                {...((moment === 'find' && !reviewing || moment === 'three' && compared === kind) && onPoint !== undefined ? { onPoint: (key: string | null) => { onPoint(kind, key); } } : {})} />}
              {compared === kind && <button type="button" className="compare-slot" aria-label={THREE_WORDS.railSlot} onClick={() => onPressFilm?.(kind)} style={{ left: rail?.x, top: rail?.y, width: rail?.width, height: rail?.height }} />}
              {(moment !== 'three' || film !== null) && <div className="caption" data-place={kind} aria-hidden="true" data-away={moment === 'find' && film === null || undefined}
                style={{ '--i': index, '--cx': caption.centreX, '--cy': caption.top } as CSSProperties}>{FILM_NAMES[kind]}</div>}
            </Fragment>
          );
        })}
      </div>
    </>
  );
}
