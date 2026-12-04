/**
 * Shared stone materials for the HUD_3D tombstones, control rack, transport and tool picker.
 *
 * One body material, one perimeter variant (body edge, plinth edge, slot lips) with a
 * higher-contrast grain, and one writing-plane variant with a finer grain repeat. The grain
 * comes from `createSlateGrain()` in `src/render/scene/slateGrain.ts`, imported unedited.
 * Materials are built lazily on the first call so this module imports cleanly in Node.
 * Requirements 7.3, 8.1, 8.2, 8.3, 8.4, 8.5, 8.8.
 */

import * as THREE from 'three';
import { createSlateGrain, SLATE_GRAIN_SIZE } from '../../render/scene/slateGrain.js';

/*
 * Stone colours copied from `src/render/scene/spookyStage.ts`, which does not export them:
 * line 78 `darkSlate = stone(0x3b3944)`, line 79 `slate = stone(0x57535e)` and line 80
 * `lightSlate = stone(0x74717a)`, inside `createSpookyStage`. There they colour the plinth,
 * borders, coping and graves. If sendori adds an export, switch to it (new Needs_List entry).
 */
export const STONE_DARK_SLATE = 0x3b3944;
export const STONE_SLATE = 0x57535e;
export const STONE_LIGHT_SLATE = 0x74717a;

/** Matte roughness shared by every HUD stone, as in spookyStage's `stone()` (Requirement 8.1). */
export const STONE_ROUGHNESS = 0.95;

/** Contrast factor for the perimeter grain around the mean shade (Requirement 8.4). */
export const PERIMETER_GRAIN_CONTRAST = 2.5;

/** Grain repeats per UV unit: the writing plane is finer than body and perimeter (Requirement 8.5). */
export const BODY_GRAIN_REPEAT = 1;
export const PERIMETER_GRAIN_REPEAT = 1;
export const WRITING_GRAIN_REPEAT = 3;

export interface StoneMaterials {
  /** Tombstone body and other plain stone faces (slate). */
  readonly body: THREE.MeshStandardMaterial;
  /** Extruded bevel and recess walls, with wear tinted at the vertices. */
  readonly slabEdges: THREE.MeshStandardMaterial;
  /** Body edge, plinth edge and slot lips (dark slate, higher-contrast grain). */
  readonly perimeter: THREE.MeshStandardMaterial;
  /** Writing plane behind the engraving (light slate, finer grain). */
  readonly writing: THREE.MeshStandardMaterial;
  readonly grip: THREE.MeshStandardMaterial;
  readonly rail: THREE.MeshStandardMaterial;
  readonly inset: THREE.MeshStandardMaterial;
}

/**
 * Stretch the contrast of RGBA grain bytes around their mean RGB shade by `factor`.
 * Alpha is kept and results are clamped to 0..255. Pure byte math on a copy; the input is
 * not changed.
 */
export function stretchGrainContrast(
  pixels: Uint8Array<ArrayBuffer>,
  factor: number,
): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(pixels.length);
  let sum = 0;
  let count = 0;
  for (let i = 0; i + 3 < pixels.length; i += 4) {
    sum += (pixels[i] ?? 0) + (pixels[i + 1] ?? 0) + (pixels[i + 2] ?? 0);
    count += 3;
  }
  const mean = count > 0 ? sum / count : 0;
  for (let i = 0; i < pixels.length; i += 1) {
    const value = pixels[i] ?? 0;
    // Uint8Array wraps out-of-range values, so clamp to 0..255 explicitly.
    out[i] =
      i % 4 === 3 ? value : Math.min(255, Math.max(0, Math.round(mean + (value - mean) * factor)));
  }
  return out;
}

/** Grain texture set up like `createStoneGrain` in spookyStage.ts, plus RepeatWrapping. */
function createGrainTexture(pixels: Uint8Array<ArrayBuffer>, repeat: number): THREE.DataTexture {
  const texture = new THREE.DataTexture(pixels, SLATE_GRAIN_SIZE, SLATE_GRAIN_SIZE);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.setScalar(repeat);
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

interface StoneCache {
  readonly materials: StoneMaterials;
  readonly textures: readonly THREE.Texture[];
}

let cache: StoneCache | null = null;

/** The shared stone materials; built on the first call, the same instances afterwards. */
export function getStoneMaterials(): StoneMaterials {
  if (cache) return cache.materials;
  const grain = createSlateGrain();
  const bodyGrain = createGrainTexture(grain, BODY_GRAIN_REPEAT);
  const stoneRelief = bodyGrain.clone();
  stoneRelief.colorSpace = THREE.NoColorSpace;
  stoneRelief.needsUpdate = true;
  const perimeterGrain = createGrainTexture(
    stretchGrainContrast(grain, PERIMETER_GRAIN_CONTRAST),
    PERIMETER_GRAIN_REPEAT,
  );
  const writingGrain = createGrainTexture(grain, WRITING_GRAIN_REPEAT);
  const stone = (color: number, map: THREE.Texture) =>
    new THREE.MeshStandardMaterial({ color, map, roughness: STONE_ROUGHNESS, metalness: 0 });
  const slabEdges = stone(0x514a4c, perimeterGrain);
  slabEdges.vertexColors = true;
  slabEdges.bumpMap = stoneRelief;
  slabEdges.bumpScale = 0.027;
  const perimeter = stone(STONE_DARK_SLATE, perimeterGrain);
  perimeter.bumpMap = stoneRelief;
  perimeter.bumpScale = 0.021;
  const grip = stone(0x8b7a61, writingGrain);
  grip.roughness = 0.73;
  grip.metalness = 0.24;
  const materials: StoneMaterials = {
    body: stone(STONE_SLATE, bodyGrain),
    slabEdges,
    perimeter,
    writing: stone(STONE_LIGHT_SLATE, writingGrain),
    grip,
    rail: stone(0x756a5a, perimeterGrain),
    inset: stone(0x50494b, bodyGrain),
  };
  cache = { materials, textures: [bodyGrain, perimeterGrain, writingGrain, stoneRelief] };
  return materials;
}

/** Dispose the shared materials and grain textures; the next `getStoneMaterials()` rebuilds them. */
export function disposeStoneMaterials(): void {
  if (!cache) return;
  const { materials, textures } = cache;
  cache = null;
  for (const material of Object.values(materials)) material.dispose();
  for (const texture of textures) texture.dispose();
}
