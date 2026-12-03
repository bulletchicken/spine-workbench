// A film standing in the same space as the bones: a flat sheet across its
// beam, black, with the film's picture on it. Where it stands across and up
// comes from the film's own camera, so every pixel is straight behind the
// anatomy that lands on it; it is never moved to suit the bones.
//
// The picture is whatever the caller already holds: a bitmap, a canvas, or
// plain numbers. Nothing is fetched and nothing is decoded here.
//
// A film is drawn only on the side its reader sees. From behind, its
// picture would be mirrored, and a mirrored film is a wrong film: so from
// behind there is nothing.

import {
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  ClampToEdgeWrapping,
  Color,
  DataTexture,
  HalfFloatType,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  NoColorSpace,
  RGBAFormat,
  RedFormat,
  ShaderMaterial,
  type Texture,
  UnsignedByteType,
  Vector2,
} from 'three';
import type { Px, FilmCamera } from '../placing/film-camera';
import { type FilmPlane, filmPlane } from '../placing/film-plane';
import { type Vec3, add, scale, sub } from '../placing/vectors';
import { FILM_BLACK, FORMATION } from './look';

/**
 * A film's picture. Numbers are one value a pixel, row by row from the top:
 * bytes from 0 to 255, or half-float bits from 0 to 1 (what the film viewer
 * holds). Four bytes a pixel are read as red, green, blue and alpha.
 */
export type FilmPixels =
  | ImageBitmap
  | HTMLCanvasElement
  | OffscreenCanvas
  | { data: Uint8Array | Uint8ClampedArray | Uint16Array; width: number; height: number };

export interface FilmWallValues {
  /** How strongly the film is shown, 0 to 1. */
  strength: number;
  /** How far the sheet stands from the patient origin toward the film's reader, mm. `null` lets the stage stand it just behind the spine. */
  out: number | null;
  /** The radius of the sheet's corners, mm. */
  corner: number;
  /**
   * A sheet hinged on one upright edge, swung flat. 1 is where the film
   * truly stands; 0 is swung a quarter turn about its hinge. Only a side
   * film beside a front one is hinged.
   */
  hinge: number;
}

export interface FilmWall {
  readonly camera: FilmCamera;
  set(values: Partial<FilmWallValues>): void;
  values(): FilmWallValues;
  /** Give the film a picture, or a new one; `null` leaves the sheet black. */
  show(pixels: FilmPixels | null): void;
  /** The sheet as it stands, hinge aside: its direction, its distance and its corners in the patient. */
  plane(): FilmPlane;
  /** Stand a cropped picture at four patient points, or return to its ordinary sheet. */
  place(corners: readonly Vec3[] | null, pixels?: readonly Px[]): void;
  /** Outlines in stored film pixels, with their current white lift, all of them at `shown` strength. */
  marks(outlines: readonly { quad: readonly Px[]; lift: number; needsLook: boolean }[], shown?: number): void;
  /** Takes the film down and frees its picture. */
  remove(): void;
}

/** What the stage looks at each frame. */
export interface FilmWallInside {
  wall: FilmWall;
  mesh: Mesh;
  /**
   * Stand the sheet `out` mm toward its reader. `corner` is the upright
   * line where it meets another film, if it does: the edge there is left
   * square, and a sheet given a direction to lie flat in is hinged on it.
   */
  stand(out: number, corner: { on: Vec3; flatToward: Vec3 | null } | null): void;
  /** The sheet's corners as drawn, in the patient. */
  corners(): readonly Vec3[];
  out(): number | null;
  /** The device pixels to a CSS pixel the stage draws at, so outlines keep their CSS widths. */
  pixelRatio(ratio: number): void;
}

const VERTEX = /* glsl */ `
attribute vec2 aSheet;
varying vec2 vAt;
varying vec2 vSheet;
void main() {
  vAt = uv;
  vSheet = aSheet;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

// The film's own values are written as they are: a film is shown as its greys, not lit.
const FRAGMENT = /* glsl */ `
uniform sampler2D uPicture;
uniform bool uHasPicture;
uniform bool uGrey;
uniform float uStrength;
uniform vec3 uBlack;
uniform vec2 uSize;
uniform float uCorner;
uniform vec2 uJoined;
uniform vec2 uMark[68];
uniform float uLift[17];
uniform float uLook[17];
uniform int uMarks;
uniform float uShown;
uniform vec2 uPixels;
uniform vec3 uAmber;
uniform float uRatio;
varying vec2 vAt;
varying vec2 vSheet;
// How far a place is inside outline i, in stored film pixels, less than nothing outside it. Outside it is
// the distance to the nearest edge, so the outline's corners are round, as the page's round joins are.
float across(int i, vec2 pixel) {
  vec2 a = uMark[i * 4], b = uMark[i * 4 + 1], c = uMark[i * 4 + 2];
  vec2 ab = b - a, bc = c - b;
  float turn = sign(ab.x * bc.y - ab.y * bc.x), inside = 1e6, outside = 1e6;
  for (int j = 0; j < 4; j++) {
    vec2 start = uMark[i * 4 + j], edge = uMark[i * 4 + (j + 1) % 4] - start, from = pixel - start;
    inside = min(inside, turn * (edge.x * from.y - edge.y * from.x) / max(length(edge), 1e-5));
    outside = min(outside, length(from - edge * clamp(dot(from, edge) / max(dot(edge, edge), 1e-10), 0.0, 1.0)));
  }
  return inside >= 0.0 ? inside : -outside;
}
// How much of this device pixel lies inside an outline, and inside a band reaching that many CSS pixels either side of its
// edge. A pixel's square crosses an edge over 1 pixel square to the grid and 1.41 on a diagonal; the page softens
// its strokes over 1.3 times that, measured against the browser's own outlines at the hand-over.
vec2 cover(int i, vec2 pixel, float reach) {
  float d = across(i, pixel);
  vec2 slope = vec2(dFdx(d), dFdy(d));
  float steep = max(length(slope), 1e-6), at = d / steep, ramp = 1.3 * (abs(slope.x) + abs(slope.y)) / steep, band = reach * uRatio;
  return vec2(clamp(0.5 + at / ramp, 0.0, 1.0), clamp(0.5 + (band - abs(at)) / ramp, 0.0, 1.0) - clamp(0.5 - (band + abs(at)) / ramp, 0.0, 1.0));
}
void main() {
  vec3 colour = uBlack;
  if (uHasPicture) {
    vec4 read = texture2D(uPicture, vAt);
    // A crop can reach past the film's own pixels: there it shows the film's black, as a tile does,
    // never its edge pixels drawn out.
    vec2 past = max(-vAt, vAt - 1.0), soft = max(fwidth(vAt), vec2(1e-6));
    float onFilm = (1.0 - smoothstep(-0.5 * soft.x, 0.5 * soft.x, past.x)) * (1.0 - smoothstep(-0.5 * soft.y, 0.5 * soft.y, past.y));
    colour = mix(uBlack, uGrey ? vec3(read.r) : mix(uBlack, read.rgb, read.a), onFilm);
  }
  // The outlines as the page draws them (components.css), so the hand-over cannot be seen: in the page's
  // paint order, every fill and casing first, then every line, with widths in CSS pixels.
  vec2 pixel = vAt * uPixels - 0.5;
  for (int i = 0; i < 17; i++) {
    if (i >= uMarks) break;
    vec2 casing = cover(i, pixel, ${(FORMATION.markCasing / 2).toFixed(3)});
    colour = mix(colour, mix(vec3(1.0), uAmber, uLook[i]), uShown * casing.x * mix(${FORMATION.markFill.toFixed(2)}, ${FORMATION.markFillLook.toFixed(2)}, uLook[i]));
    colour = mix(colour, vec3(0.0), uShown * casing.y * mix(${FORMATION.casing.toFixed(2)}, ${FORMATION.casingLook.toFixed(2)}, uLook[i]));
  }
  for (int i = 0; i < 17; i++) {
    if (i >= uMarks) break;
    vec2 line = cover(i, pixel, ${(FORMATION.markLine / 2).toFixed(3)});
    colour = mix(colour, mix(vec3(1.0), uAmber, uLook[i]), uShown * line.y * mix(${FORMATION.mark.toFixed(2)}, 1.0, uLook[i]));
    colour = mix(colour, vec3(1.0), uShown * line.x * uLift[i]);
  }
  // Rounded corners: how far inside the rounded outline this place is, in millimetres.
  // An edge that meets another film in a corner is left square: on that side the place is taken as
  // the sheet's middle, which is inside every rounding.
  vec2 at = vSheet - 0.5;
  if (uJoined.x * at.x > 0.0) at.x = 0.0;
  if (uJoined.y * at.y > 0.0) at.y = 0.0;
  vec2 fromCentre = abs(at) * uSize;
  vec2 pastCorner = fromCentre - (0.5 * uSize - uCorner);
  float outside = length(max(pastCorner, 0.0)) + min(max(pastCorner.x, pastCorner.y), 0.0) - uCorner;
  float edge = max(fwidth(outside), 1e-5);
  float inside = 1.0 - smoothstep(-edge, 0.0, outside);
  gl_FragColor = vec4(colour, uStrength * inside);
}
`;

function textureOf(pixels: FilmPixels): { texture: Texture; grey: boolean } {
  if ('data' in pixels) {
    const { data, width, height } = pixels;
    const four = data.length === width * height * 4 && !(data instanceof Uint16Array);
    const texture = new DataTexture(
      data instanceof Uint8ClampedArray ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength) : data,
      width,
      height,
      four ? RGBAFormat : RedFormat,
      data instanceof Uint16Array ? HalfFloatType : UnsignedByteType,
    );
    texture.unpackAlignment = 1;
    texture.magFilter = LinearFilter;
    // Half-float pictures are smoothed only between neighbouring pixels: smaller copies of them cannot be made everywhere.
    texture.minFilter = data instanceof Uint16Array ? LinearFilter : LinearMipmapLinearFilter;
    texture.generateMipmaps = !(data instanceof Uint16Array);
    texture.colorSpace = NoColorSpace;
    texture.needsUpdate = true;
    return { texture, grey: !four };
  }
  const texture = new CanvasTexture(pixels);
  texture.flipY = false;
  texture.colorSpace = NoColorSpace;
  texture.wrapS = ClampToEdgeWrapping;
  texture.wrapT = ClampToEdgeWrapping;
  return { texture, grey: false };
}

export function hangFilm(camera: FilmCamera, changed: () => void, removed: (wall: FilmWall) => void): FilmWallInside {
  let values: FilmWallValues = { strength: 1, out: null, corner: 8, hinge: 1 };
  let standing = filmPlane(camera, 0);
  let drawn: readonly Vec3[] = standing.corners;
  let picture: Texture | null = null;
  let placed: readonly Vec3[] | null = null;

  // The stored picture's own width and height, mm. Its spacings along a row and down a column are
  // the upright pixel's width and height, the other way about when the quarter turns are odd.
  const [su, sv] = camera.uprightMmPerPx;
  const [alongRow, downColumn] = camera.quarterTurns % 2 === 0 ? [su, sv] : [sv, su];
  const stored = [camera.size[0] * alongRow, camera.size[1] * downColumn] as const;

  const geometry = new BufferGeometry();
  const positions = new BufferAttribute(new Float32Array(12), 3);
  geometry.setAttribute('position', positions);
  geometry.setAttribute('aSheet', new BufferAttribute(new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), 2));
  // The stored picture's top-left, top-right, bottom-right and bottom-left, with its first row at the top.
  geometry.setAttribute('uv', new BufferAttribute(new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), 2));
  // Wound so that the side its reader sees is the front: from behind, a film is not drawn at all,
  // because from behind its picture would be mirrored.
  geometry.setIndex([0, 2, 1, 0, 3, 2]);

  const uniforms = {
    uMark: { value: Array.from({ length: 68 }, () => new Vector2()) },
    uLift: { value: new Float32Array(17) }, uLook: { value: new Float32Array(17) }, uMarks: { value: 0 }, uShown: { value: 1 },
    uPixels: { value: new Vector2(camera.size[0], camera.size[1]) }, uAmber: { value: new Color(FORMATION.outlineLook).convertLinearToSRGB() }, uRatio: { value: 1 },
    uPicture: { value: null as Texture | null },
    uHasPicture: { value: false },
    uGrey: { value: true },
    uStrength: { value: 1 },
    uBlack: { value: new Color(FILM_BLACK) },
    uSize: { value: new Vector2(stored[0], stored[1]) },
    uCorner: { value: values.corner },
    // Which edge of the stored picture meets another film: -1 or 1 along a row, and the same down a column; 0 for none.
    uJoined: { value: new Vector2(0, 0) },
  };
  const material = new ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms,
    transparent: true,
    // A bone pressed flat lies on this sheet: the sheet is drawn a hair further away, so the bone wins.
    polygonOffset: true,
    polygonOffsetFactor: 2,
    polygonOffsetUnits: 4,
  });
  const mesh = new Mesh(geometry, material);
  mesh.matrixAutoUpdate = false;
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;

  const inside: FilmWallInside = {
    wall: {
      camera,
      set(next) {
        values = { ...values, ...next };
        uniforms.uStrength.value = Math.min(1, Math.max(0, values.strength));
        uniforms.uCorner.value = Math.max(0, Math.min(values.corner, 0.5 * Math.min(stored[0], stored[1])));
        mesh.visible = values.strength > 0;
        changed();
      },
      values: () => ({ ...values }),
      show(pixels) {
        picture?.dispose();
        picture = null;
        if (pixels !== null) {
          const made = textureOf(pixels);
          picture = made.texture;
          uniforms.uGrey.value = made.grey;
        }
        uniforms.uPicture.value = picture;
        uniforms.uHasPicture.value = picture !== null;
        changed();
      },
      plane: () => standing,
      place(corners, pixels) {
        placed = corners;
        if (pixels !== undefined) {
          pixels.forEach((point, i) => geometry.getAttribute('uv').setXY(i, (point[0] + .5) / camera.size[0], (point[1] + .5) / camera.size[1]));
          geometry.getAttribute('uv').needsUpdate = true;
        } else {
          [0, 1, 2, 3].forEach((i) => geometry.getAttribute('uv').setXY(i, i === 1 || i === 2 ? 1 : 0, i >= 2 ? 1 : 0)); geometry.getAttribute('uv').needsUpdate = true;
        }
        changed();
      },
      marks(outlines, shown = 1) {
        uniforms.uMarks.value = Math.min(17, outlines.length); uniforms.uShown.value = Math.min(1, Math.max(0, shown));
        outlines.slice(0, 17).forEach((outline, i) => {
          outline.quad.forEach((point, j) => uniforms.uMark.value[i * 4 + j]?.set(...point));
          uniforms.uLift.value[i] = outline.lift; uniforms.uLook.value[i] = outline.needsLook ? 1 : 0;
        });
        changed();
      },
      remove() {
        picture?.dispose();
        geometry.dispose();
        material.dispose();
        mesh.removeFromParent();
        removed(inside.wall);
      },
    },
    mesh,
    stand(out, hinge) {
      standing = filmPlane(camera, out);
      const flatToward = hinge?.flatToward ?? null;
      const swing = flatToward === null ? 0 : (1 - Math.min(1, Math.max(0, values.hinge))) * (Math.PI / 2);
      drawn =
        hinge === null || flatToward === null || swing === 0
          ? standing.corners
          : standing.corners.map((corner) => {
              // The corner's distance from the hinge, along the sheet. Swinging turns that reach from the
              // sheet's own direction toward the flat one, about the upright line through the hinge.
              const from = sub(corner, hinge.on);
              const reach = Math.hypot(from[0], from[1]);
              if (reach === 0) return corner;
              const along: Vec3 = [from[0] / reach, from[1] / reach, 0];
              const swung = add(scale(along, Math.cos(swing)), scale(flatToward, Math.sin(swing)));
              return [hinge.on[0] + swung[0] * reach, hinge.on[1] + swung[1] * reach, corner[2]];
            });
      if (placed !== null) drawn = placed;
      if (drawn.length === 4) {
        const a = drawn[0], b = drawn[1], d = drawn[3];
        if (a !== undefined && b !== undefined && d !== undefined) uniforms.uSize.value.set(Math.hypot(...sub(b, a)), Math.hypot(...sub(d, a)));
      }
      drawn.forEach((corner, i) => {
        positions.setXYZ(i, corner[0], corner[1], corner[2]);
      });
      positions.needsUpdate = true;
      // The edge on the hinge: the two corners nearest it, as a side of the stored picture.
      uniforms.uJoined.value.set(0, 0);
      if (hinge !== null && placed === null) {
        const near = standing.corners.map((corner) => Math.hypot(corner[0] - hinge.on[0], corner[1] - hinge.on[1]));
        const [topLeft = 0, topRight = 0, bottomRight = 0, bottomLeft = 0] = near;
        const sides = [
          { reach: topLeft + bottomLeft, joined: [-1, 0] },
          { reach: topRight + bottomRight, joined: [1, 0] },
          { reach: topLeft + topRight, joined: [0, -1] },
          { reach: bottomLeft + bottomRight, joined: [0, 1] },
        ] as const;
        const nearest = sides.reduce((best, side) => (side.reach < best.reach ? side : best));
        uniforms.uJoined.value.set(nearest.joined[0], nearest.joined[1]);
      }
    },
    corners: () => drawn,
    out: () => values.out,
    pixelRatio(ratio) { uniforms.uRatio.value = ratio; },
  };
  return inside;
}
