import { useId, useLayoutEffect, useRef } from 'react';
import type { FilmLayerProps } from '@/film-viewer/film-space';
import './marks.css';

/** What the find tells the light on a film: whether the films are still being searched, and word whenever that may have changed. */
export interface ReplaySignal {
  searching(): boolean;
  subscribe(listener: () => void): () => void;
}

export interface TravellingLightProps {
  /** Where the line starts and ends each sweep, in film pixels down the film: the top and bottom of its picture. */
  from: number;
  to: number;
  /** How long the trail behind the line is, and how wide the film, in film pixels. */
  height: number;
  width: number;
  signal: ReplaySignal;
}

/**
 * The stops of the design's --find-light, down the trail to the line:
 * white at these alphas. An SVG paint cannot take a CSS gradient, so they
 * are written out; the test holds them to the token.
 */
export const LIGHT_STOPS: readonly (readonly [offset: number, alpha: number])[] = [
  [0, 0],
  [1, 0.12],
];

/** The stops of the design's --find-light-mask, across the film: clear at both sides, solid across the middle. */
export const MASK_STOPS: readonly (readonly [offset: number, alpha: number])[] = [
  [0, 0],
  [0.06, 1],
  [0.94, 1],
  [1, 0],
];

/**
 * The scanner that sweeps a film while the engine searches it: a thin line
 * with a short, faint trail, top to bottom, again and again, until the
 * answer lands. Then it fades and is taken away. It lives in the film's own
 * layer, in film pixels, so it moves with the film and is clipped to its
 * picture: it never lights the black beside a film shown whole.
 *
 * The stylesheet does the sweep, the wait before it shows and the fade;
 * script only says when the search has ended (`.stopped`), and once the
 * fade is over takes the light off the page with display="none", so
 * nothing moves while nobody waits. White at a given alpha laid over a film
 * is the same sum as a screen blend, so no blend is asked for. It assumes
 * the film is shown as stored, not turned.
 */
export function TravellingLight({ from, to, height, width, signal }: TravellingLightProps & FilmLayerProps) {
  const drawn = useRef<SVGSVGElement>(null);
  // An id that is safe inside url(#…).
  const id = useId().replace(/[^A-Za-z0-9_-]/g, '');
  const trail = `travelling-light-trail-${id}`;
  const fade = `travelling-light-fade-${id}`;
  const mask = `travelling-light-mask-${id}`;

  useLayoutEffect(() => {
    const light = drawn.current;
    const scanner = light?.querySelector('.scanner');
    if (light == null || scanner == null) return;
    const away = () => {
      light.setAttribute('display', 'none');
    };
    const place = () => {
      if (signal.searching()) {
        scanner.removeEventListener('transitionend', away);
        light.classList.remove('stopped');
        light.removeAttribute('display');
      } else if (!light.classList.contains('stopped')) {
        light.classList.add('stopped');
        // Not yet shown: there is no fade to wait for.
        if (getComputedStyle(scanner).opacity === '0') away();
        else scanner.addEventListener('transitionend', away, { once: true });
      }
    };
    place();
    const leave = signal.subscribe(place);
    return () => {
      leave();
      scanner.removeEventListener('transitionend', away);
    };
  }, [signal]);

  const tall = to - from;
  return (
    <svg ref={drawn} className="light" x={0} y={from} width={width} height={tall} viewBox={`0 0 ${String(width)} ${String(tall)}`} preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <linearGradient id={trail} x1={0} y1={0} x2={0} y2={1}>
          {LIGHT_STOPS.map(([offset, alpha]) => (
            <stop key={offset} offset={offset} stopColor="#fff" stopOpacity={alpha} />
          ))}
        </linearGradient>
        <linearGradient id={fade} gradientUnits="userSpaceOnUse" x1={0} y1={0} x2={width} y2={0}>
          {/* A mask reads light as solid: white at the token's alphas is its black at those alphas. */}
          {MASK_STOPS.map(([offset, alpha]) => (
            <stop key={offset} offset={offset} stopColor="#fff" stopOpacity={alpha} />
          ))}
        </linearGradient>
        <mask id={mask} maskUnits="userSpaceOnUse" maskContentUnits="userSpaceOnUse" x={0} y={0} width={width} height={tall}>
          <rect width={width} height={tall} fill={`url(#${fade})`} />
        </mask>
      </defs>
      <g className="scanner" mask={`url(#${mask})`}>
        <g className="scan">
          <rect className="scan-trail" x={0} y={-height} width={width} height={height} fill={`url(#${trail})`} />
          <line className="scan-line" x1={0} y1={0} x2={width} y2={0} />
        </g>
      </g>
    </svg>
  );
}
