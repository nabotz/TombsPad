// Bake each Cinzel 600 inscription into the stone surface. The same glyph mask
// darkens the grain in the cut and lowers its height so the bevel reacts to light.

import * as THREE from 'three';
import { createSlateGrain, SLATE_GRAIN_SIZE } from '../../render/scene/slateGrain.js';
import { STONE_ROUGHNESS, STONE_SLATE } from './stoneMaterial.js';
import type { FaceRect } from './tombstone.js';
import { TOMBSTONE_BODY_HEIGHT, TOMBSTONE_BODY_WIDTH } from './tombstoneGeometry.js';

const ELLIPSIS = '\u2026';

/**
 * Fit `text` into `maxWidth` (same units as `measure`). Returns `text` unchanged when it
 * fits; otherwise the longest prefix (trailing spaces trimmed) followed by `…` that fits
 * (Requirement 14.3). Returns `…` alone when no prefix fits beside it, and `''` when even
 * `…` does not fit or `maxWidth` is not a positive number. `measure` must grow with the
 * string length. Splits on code points, so surrogate pairs are never cut.
 */
export function fitLabel(text: string, maxWidth: number, measure: (s: string) => number): string {
  if (!(maxWidth > 0)) return '';
  if (measure(text) <= maxWidth) return text;
  if (!(measure(ELLIPSIS) <= maxWidth)) return '';

  const chars = Array.from(text);
  const label = (n: number): string => chars.slice(0, n).join('').trimEnd() + ELLIPSIS;

  // Largest n in [0, chars.length - 1] whose label fits; n = 0 ('…') is known to fit.
  let lo = 0;
  let hi = chars.length - 1;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (measure(label(mid)) <= maxWidth) lo = mid;
    else hi = mid - 1;
  }
  return label(lo);
}

let warnedFontFailure = false;

function warnFontFailureOnce(reason: unknown): void {
  if (warnedFontFailure) return;
  warnedFontFailure = true;
  console.warn('TombsPad HUD: Cinzel failed to load; engraving uses the serif fallback.', reason);
}

/** Resolve true when Cinzel 600 is ready, false (after one warning) when it is not. */
async function loadCinzel(fontPx: number): Promise<boolean> {
  try {
    const faces = await document.fonts.load(`600 ${fontPx}px Cinzel`);
    if (faces.length > 0) return true;
    warnFontFailureOnce('no Cinzel 600 face matched');
  } catch (err) {
    warnFontFailureOnce(err);
  }
  return false;
}

const FACE_WIDTH = 512;
const FACE_HEIGHT = 704;
const FIELD_SIZE = 32;

function mineralField(seed: number): (x: number, y: number) => number {
  const field = new Float32Array(FIELD_SIZE * FIELD_SIZE);
  for (let i = 0; i < field.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    field[i] = seed / 0x100000000;
  }

  const at = (x: number, y: number) => field[(y % FIELD_SIZE) * FIELD_SIZE + (x % FIELD_SIZE)] ?? 0;
  return (x, y) => {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const dx = x - xi;
    const dy = y - yi;
    const u = dx * dx * (3 - 2 * dx);
    const v = dy * dy * (3 - 2 * dy);
    return THREE.MathUtils.lerp(
      THREE.MathUtils.lerp(at(xi, yi), at(xi + 1, yi), u),
      THREE.MathUtils.lerp(at(xi, yi + 1), at(xi + 1, yi + 1), u),
      v,
    );
  };
}

function faceTexture(
  pixels: Uint8Array<ArrayBuffer>,
  format: THREE.PixelFormat,
  colorSpace: THREE.ColorSpace,
) {
  const texture = new THREE.DataTexture(pixels, FACE_WIDTH, FACE_HEIGHT, format);
  texture.colorSpace = colorSpace;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

/** Bake a worn slate face and its inscription into one albedo and one linear height map. */
export function createCarvedSlate(
  name: string,
  title: FaceRect,
  seed: number,
): { material: THREE.MeshStandardMaterial; dispose(): void } {
  const color = new Uint8Array(FACE_WIDTH * FACE_HEIGHT * 4);
  const height = new Uint8Array(FACE_WIDTH * FACE_HEIGHT);
  const slate = createSlateGrain();
  const mineral = mineralField(seed);
  const slateR = STONE_SLATE >> 16;
  const slateG = (STONE_SLATE >> 8) & 255;
  const slateB = STONE_SLATE & 255;
  for (let y = 0; y < FACE_HEIGHT; y++) {
    const v = (y + 0.5) / FACE_HEIGHT;
    for (let x = 0; x < FACE_WIDTH; x++) {
      const u = (x + 0.5) / FACE_WIDTH;
      const deposit = mineral(u * 9, v * 13);
      const fleck = mineral(u * 64 + 8, v * 88 + 8);
      const grain =
        (slate[((y % SLATE_GRAIN_SIZE) * SLATE_GRAIN_SIZE + (x % SLATE_GRAIN_SIZE)) * 4] ?? 235) -
        235;
      const edge = THREE.MathUtils.smoothstep(Math.abs(u - 0.5), 0.16, 0.47);
      const damp = 1 - THREE.MathUtils.smoothstep(v, 0.03, 0.19 + deposit * 0.08 + 0.1 * edge);
      const moss = damp * THREE.MathUtils.smoothstep(deposit + fleck * 0.22, 0.27, 0.77);
      const mottle = (deposit - 0.5) * 24 + (fleck - 0.5) * 19 + grain * 0.37;
      const pits = THREE.MathUtils.smoothstep(fleck, 0.71, 0.97);
      const i = (y * FACE_WIDTH + x) * 4;
      color[i] = slateR + 10 + mottle - 30 * moss - 10 * pits;
      color[i + 1] = slateG + 11 + mottle - 11 * moss - 10 * pits;
      color[i + 2] = slateB + 8 + mottle - 47 * moss - 10 * pits;
      color[i + 3] = 255;
      height[i / 4] = 154 + grain * 0.48 + 8 * deposit - 24 * pits + 12 * moss;
    }
  }

  const map = faceTexture(color, THREE.RGBAFormat, THREE.SRGBColorSpace);
  const bump = faceTexture(height, THREE.RedFormat, THREE.NoColorSpace);
  const material = new THREE.MeshStandardMaterial({
    map,
    bumpMap: bump,
    bumpScale: 0.058,
    roughness: STONE_ROUGHNESS,
  });

  let disposed = false;
  const canvas = document.createElement('canvas');
  canvas.width = FACE_WIDTH;
  canvas.height = FACE_HEIGHT;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (ctx) {
    const fontPx = Math.round((title.h / TOMBSTONE_BODY_HEIGHT) * FACE_HEIGHT * 0.66);
    void loadCinzel(fontPx).then((cinzel) => {
      if (disposed) return;
      ctx.font = `600 ${fontPx}px ${cinzel ? 'Cinzel, serif' : 'serif'}`;
      ctx.textAlign = 'center';
      const text = fitLabel(
        name,
        (title.w / TOMBSTONE_BODY_WIDTH) * FACE_WIDTH,
        (label) => ctx.measureText(label).width,
      );
      const metrics = ctx.measureText(text);
      const x = FACE_WIDTH * (0.5 + title.x / TOMBSTONE_BODY_WIDTH);
      const y = FACE_HEIGHT * (1 - title.y / TOMBSTONE_BODY_HEIGHT);
      const baseline = y + (metrics.actualBoundingBoxAscent - metrics.actualBoundingBoxDescent) / 2;
      ctx.filter = 'blur(0.8px)';
      ctx.fillText(text, x, baseline);
      const rimRadius = 3;
      const top = Math.max(0, Math.floor(y - fontPx));
      const bottom = Math.min(FACE_HEIGHT, Math.ceil(y + fontPx));
      const mask = ctx.getImageData(0, top, FACE_WIDTH, bottom - top).data;
      const coverage = (col: number, row: number) =>
        (mask[((row - top) * FACE_WIDTH + col) * 4 + 3] ?? 0) / 255;
      for (let row = top + rimRadius; row < bottom - rimRadius; row++) {
        for (let col = rimRadius; col < FACE_WIDTH - rimRadius; col++) {
          const alpha = coverage(col, row);
          // The stone just outside the cut is worn smoother. Keep the grain through that rim.
          const spread = Math.max(
            coverage(col - rimRadius, row),
            coverage(col + rimRadius, row),
            coverage(col, row - rimRadius),
            coverage(col, row + rimRadius),
          );
          if (alpha === 0 && spread === 0) continue;
          const pixel = (FACE_HEIGHT - row - 1) * FACE_WIDTH + col;
          const i = pixel * 4;
          const worn = 1 - 0.52 * alpha + 0.22 * Math.max(0, spread - alpha);
          color[i] = (color[i] ?? 0) * worn;
          color[i + 1] = (color[i + 1] ?? 0) * worn;
          color[i + 2] = (color[i + 2] ?? 0) * worn;
          height[pixel] = Math.max(0, (height[pixel] ?? 0) - 130 * alpha);
        }
      }
      map.needsUpdate = true;
      bump.needsUpdate = true;
    });
  }
  return {
    material,
    dispose() {
      disposed = true;
      material.dispose();
      map.dispose();
      bump.dispose();
    },
  };
}
