// engraving.ts — Engraving_Mask for the HUD_3D Tombstone_View face (Requirement 10).
//
// `createEngravingMask(name, scale)` draws a channel name into a `CanvasTexture` in
// Cinzel 600, but only after `document.fonts.load('600 <n>px Cinzel')` has resolved
// (Requirement 10.1). The font comes from the `@font-face` rule that
// `spookyHudStyles.ts` already injects from `public/fonts/`, so this module adds no
// font request of its own and never asks another origin for a font (Requirements 11.1,
// 11.2). If the load rejects (or finds no Cinzel face), the mask is drawn in the serif
// fallback and one warning is logged per session (Requirement 10.2).
//
// The same texture is meant for both `map` and `bumpMap` of the tombstone face
// (Requirement 10.3). It is painted as a light writing plane with darker grooves
// (Requirement 10.4) and a soft, light lower-lip highlight just below each stroke
// (Requirement 10.5). Because `map` multiplies the stone colour, the plane is close to
// white and the grooves read as cut into the stone in both colour and bump.
//
// `engravingCanvasSize` and `fitLabel` are pure (no DOM, no Three.js state) so they run
// in Node tests. `document` is only touched inside `createEngravingMask`.

import * as THREE from 'three';

/** Writing plane, groove fill and lower-lip highlight (greyscale, so bump reads the same). */
export const ENGRAVING_PLANE = '#cfcfcf';
export const ENGRAVING_GROOVE = '#4a4a4a';
export const ENGRAVING_LIP = '#ffffff';

/**
 * Thinnest Cinzel 600 stroke (serif and hairline) as a fraction of the font size.
 * Conservative, so a size that satisfies it keeps every stroke at least this wide.
 */
export const CINZEL_MIN_STROKE_RATIO = 0.05;
/** Canvas height as a multiple of the font size (room for the lip highlight and ascenders). */
export const ENGRAVING_LINE_FACTOR = 1.5;
/** Canvas width : height of one name plate. */
export const ENGRAVING_ASPECT = 4;
/** Largest canvas side in device px, so phones are not handed huge textures. */
export const ENGRAVING_MAX_SIDE = 2048;

const ELLIPSIS = '\u2026';

export interface EngravingCanvasSize {
  /** Canvas width in device px (integer). */
  readonly width: number;
  /** Canvas height in device px (integer). */
  readonly height: number;
  /** Font size in device px used to draw the name. */
  readonly fontPx: number;
  /** Thinnest stroke width in device px at `fontPx`; always >= 1. */
  readonly minStrokePx: number;
}

function positiveOr(value: number, fallback: number): number {
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

/**
 * Canvas size for an Engraving_Mask whose letters show `textHeightCssPx` tall on screen
 * at device pixel ratio `dpr` and browser zoom `zoom`. The font size is raised until the
 * thinnest stroke is at least 1 device px (Requirement 10.6), and the canvas is capped at
 * `ENGRAVING_MAX_SIDE`. Non-finite or non-positive inputs fall back to text height 0
 * (minimum size), dpr 1 and zoom 1. Never throws.
 */
export function engravingCanvasSize(
  textHeightCssPx: number,
  dpr: number,
  zoom: number,
): EngravingCanvasSize {
  const textHeight = positiveOr(textHeightCssPx, 0);
  const scale = positiveOr(dpr, 1) * positiveOr(zoom, 1);

  const minFontPx = Math.ceil(1 / CINZEL_MIN_STROKE_RATIO);
  const maxHeight = Math.floor(ENGRAVING_MAX_SIDE / ENGRAVING_ASPECT);
  const maxFontPx = Math.floor(maxHeight / ENGRAVING_LINE_FACTOR);

  const wanted = Math.ceil(textHeight * scale);
  const fontPx = Math.min(Math.max(wanted, minFontPx), maxFontPx);
  const height = Math.min(Math.ceil(fontPx * ENGRAVING_LINE_FACTOR), maxHeight);
  const width = Math.min(height * ENGRAVING_ASPECT, ENGRAVING_MAX_SIDE);

  return { width, height, fontPx, minStrokePx: fontPx * CINZEL_MIN_STROKE_RATIO };
}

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

// ---------------------------------------------------------------------------------------
// Texture (browser only)

/** Scale an Engraving_Mask is drawn for. Pass a new one to `redraw` on DPR/zoom changes. */
export interface EngravingScale {
  /** On-screen letter height in CSS px. */
  readonly textHeightCssPx: number;
  /** Device pixel ratio (`window.devicePixelRatio`). */
  readonly dpr: number;
  /** Browser zoom factor; 1 when already folded into `dpr`. */
  readonly zoom?: number;
}

export interface EngravingMask {
  /** One texture for both `map` and `bumpMap`. Shows a blank writing plane until drawn. */
  readonly texture: THREE.CanvasTexture;
  /** Resolves after the latest draw (Cinzel or serif fallback) is in the texture. */
  readonly ready: Promise<void>;
  /** Redraw for a new DPR or zoom (Requirement 10.7). Resolves when drawn. */
  redraw(scale: EngravingScale): Promise<void>;
  /** Release the texture. Pending draws are dropped. */
  dispose(): void;
}

let warnedFontFailure = false;

/** Test-only: allow the one-per-session font warning to fire again. */
export function resetEngravingWarningForTests(): void {
  warnedFontFailure = false;
}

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

function paint(
  ctx: CanvasRenderingContext2D,
  name: string,
  size: EngravingCanvasSize,
  cinzel: boolean,
): void {
  const { width, height, fontPx } = size;
  const family = cinzel ? `'Cinzel', serif` : 'serif';

  ctx.save();
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = ENGRAVING_PLANE;
  ctx.fillRect(0, 0, width, height);

  ctx.font = `600 ${fontPx}px ${family}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const pad = Math.round(fontPx * 0.25);
  const text = fitLabel(name, width - 2 * pad, (s) => ctx.measureText(s).width);
  const x = width / 2;
  const y = height / 2;
  const lip = Math.max(1, Math.round(fontPx * 0.06));

  // Soft lower-lip highlight: a blurred light copy just below the cut.
  ctx.fillStyle = ENGRAVING_LIP;
  ctx.globalAlpha = 0.7;
  ctx.filter = `blur(${Math.max(0.5, lip * 0.6)}px)`;
  ctx.fillText(text, x, y + lip);

  // Groove fill on top, darker than the writing plane.
  ctx.filter = 'none';
  ctx.globalAlpha = 1;
  ctx.fillStyle = ENGRAVING_GROOVE;
  ctx.fillText(text, x, y);
  ctx.restore();
}

/**
 * Create the Engraving_Mask for one channel name. The returned texture is usable at once
 * (a blank writing plane); the name is drawn only after the Cinzel load settles.
 */
export function createEngravingMask(name: string, scale: EngravingScale): EngravingMask {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('TombsPad HUD: 2D canvas context unavailable for the engraving.');
  const ctx2d: CanvasRenderingContext2D = ctx;

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;

  let generation = 0;
  let disposed = false;

  function resize(size: EngravingCanvasSize): void {
    if (canvas.width === size.width && canvas.height === size.height) return;
    canvas.width = size.width;
    canvas.height = size.height;
    // GPU storage is sized once per upload; drop it so the next upload uses the new size.
    texture.dispose();
  }

  async function draw(next: EngravingScale): Promise<void> {
    if (disposed) return;
    const mine = ++generation;
    const size = engravingCanvasSize(next.textHeightCssPx, next.dpr, next.zoom ?? 1);
    const cinzel = await loadCinzel(size.fontPx);
    if (disposed || mine !== generation) return; // a newer redraw or dispose won
    resize(size);
    paint(ctx2d, name, size, cinzel);
    texture.needsUpdate = true;
  }

  // Blank writing plane until the font settles, so no unstyled glyph is ever shown.
  const first = engravingCanvasSize(scale.textHeightCssPx, scale.dpr, scale.zoom ?? 1);
  resize(first);
  ctx2d.fillStyle = ENGRAVING_PLANE;
  ctx2d.fillRect(0, 0, first.width, first.height);
  texture.needsUpdate = true;

  const handle: EngravingMask = {
    texture,
    ready: draw(scale),
    redraw: draw,
    dispose(): void {
      if (disposed) return;
      disposed = true;
      texture.dispose();
    },
  };
  return handle;
}
