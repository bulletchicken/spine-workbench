import type { ChainBody, FilmKind, OutlineQuad, PreviewTile, Px, WatchFrame } from '@/shapes';

/** A bounded snapshot for the next paint. These can arrive faster than the
 * display refreshes. Never put provisional points into the case or React. */
export interface ScanFrame {
  edges?: PreviewTile;
  overview?: PreviewTile;
  overviewAt?: number;
  response?: PreviewTile;
  line?: readonly Px[];
  bodies?: readonly ChainBody[];
  corners?: readonly OutlineQuad[];
  finishedAt?: number;
}

const latest = new Map<FilmKind, ScanFrame>();
export const liveScan = {
  read: (kind: FilmKind) => latest.get(kind),
  clear: () => { latest.clear(); },
  receive(frame: WatchFrame) {
    const part = { ...latest.get(frame.film) };
    switch (frame.kind) {
      case 'evidence':
        if (frame.map === 'model-response') {
          if (frame.step === 1 && frame.steps > 1) {
            part.overview = frame.tile;
            part.overviewAt = performance.now();
          }
          part.response = frame.tile;
          break;
        }
        if (frame.map !== 'phase-edge' && frame.map !== 'gradient-edge' && frame.map !== 'ridge-heat') return;
        part.edges = frame.tile;
        break;
      case 'centre-line': part.line = frame.points; break;
      case 'strip-shape': part.line = frame.centres; break;
      case 'sweep': part.bodies = frame.tentative; break;
      case 'outlines':
        if (!frame.final) return;
        part.corners = frame.quads;
        part.finishedAt = performance.now();
        break;
      case 'chain-locked': part.bodies = frame.bodies; break;
      default: return;
    }
    latest.set(frame.film, part);
  },
};
