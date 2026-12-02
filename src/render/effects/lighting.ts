// Scene lighting for TombsPad (Part B).
// Moonlit lighting for the creatures: a cool hemisphere sky light plus a warm directional key.
// Part A's grid uses MeshBasicMaterial, so these lights only affect the MeshStandardMaterial
// creatures; the painted cells look the same with or without them. The scene comes from Part A's
// canvas.getSceneHandles(); this module only takes a THREE.Scene and never imports Canvas.ts.

import * as THREE from 'three';

export interface LightingOptions {
  /** HemisphereLight colour from above. */
  readonly skyColor?: number;
  /** HemisphereLight colour from below. */
  readonly groundColor?: number;
  readonly hemiIntensity?: number;
  readonly keyColor?: number;
  readonly keyIntensity?: number;
  readonly keyPosition?: { readonly x: number; readonly y: number; readonly z: number };
}

export interface LightingSetup {
  readonly hemisphere: THREE.HemisphereLight;
  readonly key: THREE.DirectionalLight;
  /** Removes every light this setup added and disposes it. Safe to call more than once. */
  dispose(): void;
}

// Why these defaults (three 0.187, physically based lighting, no tone mapping):
// The mood is moonlight with a warm accent. The HemisphereLight lights the creatures from above
// with a cool blue-white sky (0x9aa8d8) and from below with a dark violet ground bounce
// (0x201a2a), so their tops catch moonlight and their undersides sink into the dusk. The warm
// DirectionalLight key (0xffa060) at (5, 10, 5) adds orange on the lit side, so the pumpkin reads
// orange rather than brown, while the cool sky keeps the ghost white-ish rather than amber.
// three applies Lambert diffuse (albedo / PI) to both lights, so for a unit normal n the outgoing
// linear colour is
//   albedo * (mix(ground, sky, 0.5 + 0.5 * n.y) * hemiIntensity
//             + key * keyIntensity * max(0, n . d)) / PI
//     + emissive * emissiveIntensity
// with colours sRGB hex -> linear (THREE.Color) and d the unit vector from the origin toward the
// key. For a body facing the camera (n = (0, 1, 0)) the hemisphere gives the full sky colour and
// n . d = 10 / sqrt(150) = 0.8165. The targets (Requirement 8): a white-ish ghost, a pumpkin hue
// of 15 to 45 degrees, WCAG contrast of at least 3:1 for both against the background 0x0d0d1a,
// and every creature material below the 0.9 idle limit, so nothing blooms at threshold 1.0.
// The exact lit colours under this rig are measured and recorded in design.md at checkpoint 4.
// Bat and spider stay dark under any rig within reach because their albedo is the limit, not the
// light; PR 3b gives them glowing eyes and a lighter rim instead of more light.
export const DEFAULT_LIGHTING: Readonly<Required<LightingOptions>> = Object.freeze({
  skyColor: 0x9aa8d8, // cool moonlight
  groundColor: 0x201a2a, // dark violet bounce
  hemiIntensity: 2.6,
  keyColor: 0xffa060, // warm accent
  keyIntensity: 1.2,
  keyPosition: Object.freeze({ x: 5, y: 10, z: 5 }),
});

function checkIntensity(name: string, value: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    throw new RangeError(`${name} must be a finite number >= 0, got ${String(value)}`);
  }
  return value;
}

function checkColor(name: string, value: number): number {
  if (!Number.isInteger(value) || value < 0 || value > 0xffffff) {
    throw new RangeError(`${name} must be an integer in 0..0xffffff, got ${String(value)}`);
  }
  return value;
}

function checkPosition(
  name: string,
  value: { readonly x: number; readonly y: number; readonly z: number },
): { x: number; y: number; z: number } {
  for (const axis of ['x', 'y', 'z'] as const) {
    const v = value?.[axis];
    if (typeof v !== 'number' || !Number.isFinite(v)) {
      throw new RangeError(`${name}.${axis} must be a finite number, got ${String(v)}`);
    }
  }
  return { x: value.x, y: value.y, z: value.z };
}

/**
 * Add the creature lighting to `scene`: a cool HemisphereLight (sky above, dark violet ground
 * below) and a warm directional key light aimed at the grid centre.
 * All options are validated before anything is added; invalid values throw a RangeError that
 * names the option.
 */
export function setupLighting(scene: THREE.Scene, options: LightingOptions = {}): LightingSetup {
  const d = DEFAULT_LIGHTING;
  const skyColor = checkColor('skyColor', options.skyColor ?? d.skyColor);
  const groundColor = checkColor('groundColor', options.groundColor ?? d.groundColor);
  const hemiIntensity = checkIntensity('hemiIntensity', options.hemiIntensity ?? d.hemiIntensity);
  const keyColor = checkColor('keyColor', options.keyColor ?? d.keyColor);
  const keyIntensity = checkIntensity('keyIntensity', options.keyIntensity ?? d.keyIntensity);
  const keyPosition = checkPosition('keyPosition', options.keyPosition ?? d.keyPosition);

  // The HemisphereLight keeps its default position (0, 1, 0), so the sky colour comes from
  // straight above and the ground colour from straight below.
  const hemisphere = new THREE.HemisphereLight(skyColor, groundColor, hemiIntensity);
  hemisphere.name = 'lighting-hemisphere';

  const key = new THREE.DirectionalLight(keyColor, keyIntensity);
  key.name = 'lighting-key';
  key.position.set(keyPosition.x, keyPosition.y, keyPosition.z);
  // The default target sits at the origin (the grid centre). It is not added to the scene: an
  // unparented target keeps an identity world matrix, which is exactly the origin.
  // castShadow stays false: Part A's renderer has no shadowMap enabled.
  key.castShadow = false;

  const lights: THREE.Light[] = [hemisphere, key];
  for (const light of lights) scene.add(light);

  let disposed = false;
  return {
    hemisphere,
    key,
    dispose(): void {
      if (disposed) return;
      disposed = true;
      for (const light of lights) {
        light.removeFromParent();
        light.dispose();
      }
    },
  };
}
