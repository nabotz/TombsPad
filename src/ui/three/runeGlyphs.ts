// Rune glyphs for the HUD_3D tool picker and Rune_Keys (three-hud-mixer task 6.8).
//
// A thin reader over `RUNES` and `drawRune` from the Rune_Palette, imported unedited. HUD_3D keeps
// no copy of rune paths or colours and selects a rune only by its `colorIndex` position in `RUNES`,
// never by `name` or `path` contents, so a redrawn palette that keeps the index order shows up here
// with no code change. The glyph is used exactly as `drawRune` returns it: the size comes from the
// returned canvas and no stroke, fill or colour value is assumed.
// (Requirements 25.1-25.9, 25.11)

import * as THREE from 'three';
import { drawRune, RUNES } from '../../render/scene/runePalette.js';

/** One rune glyph as drawn by the Rune_Palette. */
export interface RuneGlyph {
  /** The canvas returned by `drawRune`, used as drawn. */
  readonly canvas: HTMLCanvasElement;
  /** Width of the returned canvas in px (read at runtime, not assumed). */
  readonly width: number;
  /** Height of the returned canvas in px (read at runtime, not assumed). */
  readonly height: number;
  /** `RUNES[colorIndex].color`, read as-is. */
  readonly color: string;
}

/**
 * Note-glow mask decision (Requirement 25.10, 25.11), for the task 6.12 handoff.
 *
 * `false`: no separate mask export is needed. The glyph canvas from `drawRune` is transparent
 * outside the carving, so its alpha channel alone is the glyph shape. A Rune_Key glows by drawing a
 * second layer that takes only the alpha of `runeGlyphTexture(i)` as its coverage and tints it with
 * `runeGlyph(i).color`. The glow layer must read the texture's alpha, not its RGB (the palette's
 * stroke/fill colours may change) and not `alphaMap` (three.js reads `alphaMap` from the green
 * channel). If a later palette draws an opaque background into the canvas, this no longer holds
 * and a new Rune_Palette export must be requested from sendori instead of editing `drawRune`.
 */
export const RUNE_GLOW_MASK_NEEDED = false;

const glyphs = new Map<number, RuneGlyph>();
const textures = new Map<number, THREE.CanvasTexture>();

/** Number of runes in the palette, read from `RUNES`. */
export function runeCount(): number {
  return RUNES.length;
}

/**
 * Throws a `RangeError` when `colorIndex` is not an integer in `0..RUNES.length - 1`. An invalid
 * index is a caller bug, so it fails loudly instead of returning null.
 */
function assertIndex(colorIndex: number): void {
  if (!Number.isInteger(colorIndex) || colorIndex < 0 || colorIndex >= RUNES.length) {
    throw new RangeError(
      `rune colorIndex must be an integer in 0..${RUNES.length - 1}, got ${String(colorIndex)}`,
    );
  }
}

/**
 * The rune at `colorIndex`. Calls `drawRune` on first request only (nothing is drawn at import
 * time) and caches the result. Throws a `RangeError` for an out-of-range or non-integer index.
 */
export function runeGlyph(colorIndex: number): RuneGlyph {
  assertIndex(colorIndex);
  let glyph = glyphs.get(colorIndex);
  if (!glyph) {
    const rune = RUNES[colorIndex];
    const canvas = drawRune(rune.path);
    glyph = { canvas, width: canvas.width, height: canvas.height, color: rune.color };
    glyphs.set(colorIndex, glyph);
  }
  return glyph;
}

/**
 * A cached `CanvasTexture` of the rune at `colorIndex`, in sRGB like the altar's rune textures in
 * `Canvas.ts`. One texture per index; released by `disposeRuneGlyphs`. Throws a `RangeError` for an
 * out-of-range or non-integer index.
 */
export function runeGlyphTexture(colorIndex: number): THREE.CanvasTexture {
  const glyph = runeGlyph(colorIndex);
  let texture = textures.get(colorIndex);
  if (!texture) {
    texture = new THREE.CanvasTexture(glyph.canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    textures.set(colorIndex, texture);
  }
  return texture;
}

/** Dispose every cached texture and drop every cached glyph. Safe to call more than once. */
export function disposeRuneGlyphs(): void {
  for (const texture of textures.values()) texture.dispose();
  textures.clear();
  glyphs.clear();
}
