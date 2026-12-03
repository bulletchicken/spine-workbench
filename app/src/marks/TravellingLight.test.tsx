// The scanner of the find, drawn through a real layer slot and layer stack.
// What is checked is where it stands on the film, that script only starts
// and stops it (the stylesheet does the sweep and the fades), and that its
// stops are the design's.

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { act } from 'react';
import { describe, expect, it } from 'vitest';
import { find, putOnThePage } from '@/building-blocks/test-rig/on-the-page';
import { filmSpace } from '@/film-viewer/film-space';
import { LayerStack } from '@/film-viewer/LayerStack';
import { useLayer } from '@/film-viewer/layer-slot';
import { LIGHT_STOPS, MASK_STOPS, TravellingLight, type ReplaySignal } from './TravellingLight';

const read = (path: string) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8');
const TOKENS = read('../look-and-feel/tokens.css');

const space = filmSpace({ size: { width: 400, height: 800 }, view: { quarterTurns: 0, mirrored: false }, zoom: 1, pan: [0, 0] });

/** A search the test starts and ends by hand. */
function handSignal(searching = true): ReplaySignal & { go(searching: boolean): void } {
  let now = searching;
  const listeners = new Set<() => void>();
  return {
    searching: () => now,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    go(next) {
      now = next;
      act(() => {
        for (const listener of listeners) listener();
      });
    },
  };
}

function Drawn({ signal }: { signal: ReplaySignal }) {
  const layer = useLayer('light', TravellingLight, { from: 0, to: 800, height: 40, width: 400, signal });
  return <LayerStack space={space} layers={[layer]} />;
}

describe('the scanner', () => {
  it('covers the film’s picture, its trail ending at its line', () => {
    putOnThePage(<Drawn signal={handSignal()} />);
    const light = find('svg.light');
    expect([light.getAttribute('x'), light.getAttribute('y'), light.getAttribute('width'), light.getAttribute('height')]).toEqual(['0', '0', '400', '800']);
    expect(light.getAttribute('viewBox')).toBe('0 0 400 800');
    expect(light.getAttribute('preserveAspectRatio')).toBe('none');
    expect(light.parentElement?.getAttribute('data-layer')).toBe('light');
    const trail = find('rect.scan-trail');
    expect([trail.getAttribute('y'), trail.getAttribute('width'), trail.getAttribute('height')]).toEqual(['-40', '400', '40']);
    const line = find('line.scan-line');
    expect([line.getAttribute('x1'), line.getAttribute('y1'), line.getAttribute('x2'), line.getAttribute('y2')]).toEqual(['0', '0', '400', '0']);
    expect(line.parentElement?.classList.contains('scan')).toBe(true);
  });

  it('sweeps while the search runs, stops when it ends, and starts again with a new search', () => {
    const signal = handSignal();
    putOnThePage(<Drawn signal={signal} />);
    const light = find('svg.light');
    expect(light.classList.contains('stopped')).toBe(false);
    expect(light.getAttribute('display')).toBeNull();
    signal.go(false);
    expect(light.classList.contains('stopped')).toBe(true);
    // Once its fade has ended it is taken off the page, so nothing moves while nobody waits.
    act(() => { find('.scanner').dispatchEvent(new Event('transitionend')); });
    expect(light.getAttribute('display')).toBe('none');
    signal.go(true);
    expect(light.classList.contains('stopped')).toBe(false);
    expect(light.getAttribute('display')).toBeNull();
  });

  it('writes no time, colour or width of its own: the stylesheet sweeps and fades it', () => {
    putOnThePage(<Drawn signal={handSignal()} />);
    for (const each of document.querySelectorAll('.light, .light *')) {
      for (const attribute of ['style', 'stroke', 'stroke-width', 'opacity', 'transform']) expect(each.hasAttribute(attribute), `${each.tagName} ${attribute}`).toBe(false);
    }
  });

  it('is hidden from assistive technology and its gradients and mask are its own', () => {
    putOnThePage(<Drawn signal={handSignal()} />);
    expect(find('svg.light').getAttribute('aria-hidden')).toBe('true');
    const fill = /^url\(#(.+)\)$/.exec(find('rect.scan-trail').getAttribute('fill') ?? '')?.[1];
    const mask = /^url\(#(.+)\)$/.exec(find('.scanner').getAttribute('mask') ?? '')?.[1];
    expect(document.getElementById(fill ?? '')?.tagName).toBe('linearGradient');
    expect(document.getElementById(mask ?? '')?.tagName).toBe('mask');
  });
});

// ---- The stops, against the tokens ----

/** The arguments of a token's linear-gradient, split at the commas between them. */
function gradientOf(name: string): string[] {
  const value = new RegExp(`${name}:\\s*linear-gradient\\((.*)\\);`).exec(TOKENS)?.[1];
  if (value === undefined) throw new Error(`tokens.css sets no gradient ${name}`);
  const parts: string[] = [];
  let depth = 0;
  let part = '';
  for (const character of value) {
    if (character === '(') depth += 1;
    if (character === ')') depth -= 1;
    if (character === ',' && depth === 0) {
      parts.push(part.trim());
      part = '';
    } else part += character;
  }
  parts.push(part.trim());
  return parts.filter((stop) => !stop.startsWith('to '));
}

/** A colour stop as its colour, its alpha and its offset (the ends left unsaid are 0 and 1). */
function stopsOf(name: string): { colour: string; offset: number; alpha: number }[] {
  const stops = gradientOf(name);
  return stops.map((stop, i) => {
    const [, colour = '', percent] = /^(.*?\)|#[0-9a-f]+|transparent)\s*(?:([\d.]+)%)?$/i.exec(stop) ?? [];
    const rgba = /rgba\((\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\)/.exec(colour);
    const alpha = colour === 'transparent' ? 0 : rgba === null ? 1 : Number(rgba[4]);
    const base = colour === 'transparent' ? 'none' : rgba === null ? colour : `${rgba[1] ?? ''},${rgba[2] ?? ''},${rgba[3] ?? ''}`;
    const offset = percent === undefined ? (i === 0 ? 0 : 1) : Number(percent) / 100;
    return { colour: base, offset, alpha };
  });
}

describe('the scanner’s stops', () => {
  it('are --find-light’s: white at its alphas, at its offsets', () => {
    const stops = stopsOf('--find-light');
    expect(stops.every((stop) => stop.colour === '255,255,255')).toBe(true);
    expect(stops.map(({ offset, alpha }) => [offset, alpha])).toEqual(LIGHT_STOPS.map(([offset, alpha]) => [offset, alpha]));
  });

  it('are --find-light-mask’s: solid black across the middle, clear at both sides', () => {
    const stops = stopsOf('--find-light-mask');
    expect(stops.filter((stop) => stop.alpha > 0).every((stop) => stop.colour === '#000')).toBe(true);
    expect(stops.map(({ offset, alpha }) => [offset, alpha])).toEqual(MASK_STOPS.map(([offset, alpha]) => [offset, alpha]));
  });

  it('are drawn as written', () => {
    putOnThePage(<Drawn signal={handSignal()} />);
    const gradients = [...document.querySelectorAll('linearGradient')];
    const drawn = gradients.map((gradient) => [...gradient.querySelectorAll('stop')].map((stop) => [Number(stop.getAttribute('offset')), Number(stop.getAttribute('stop-opacity'))]));
    expect(drawn).toEqual([LIGHT_STOPS, MASK_STOPS].map((stops) => stops.map(([offset, alpha]) => [offset, alpha])));
  });
});
