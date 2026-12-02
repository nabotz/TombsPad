// Scene lighting for TombsPad (Part B).
// Dark-warm Halloween lighting for the creatures. Part A's grid uses MeshBasicMaterial, so these
// lights only affect the MeshStandardMaterial creatures; the painted cells look the same with or
// without them. The scene comes from Part A's canvas.getSceneHandles(); this module only takes a
// THREE.Scene and never imports Canvas.ts.

import * as THREE from 'three';

export interface LightingOptions {
  readonly ambientColor?: number;
  readonly ambientIntensity?: number;
  readonly keyColor?: number;
  readonly keyIntensity?: number;
  readonly keyPosition?: { readonly x: number; readonly y: number; readonly z: number };
  /** Optional highlight light, default false. */
  readonly pointLight?: boolean;
  readonly pointColor?: number;
  readonly pointIntensity?: number;
}

export interface LightingSetup {
  readonly ambient: THREE.AmbientLight;
  readonly key: THREE.DirectionalLight;
  readonly point: THREE.PointLight | null;
  /** Removes every light this setup added and disposes it. Safe to call more than once. */
  dispose(): void;
}

// Why these defaults (three 0.187, physically based lighting, no tone mapping):
// Lambert diffuse for both AmbientLight and DirectionalLight is irradiance * albedo / PI, so
// for a body facing the camera (normal (0, 1, 0)) the outgoing linear colour is
//   albedo * (ambient * ambientIntensity + key * keyIntensity * cos(theta)) / PI
//     + emissive * emissiveIntensity
// with all colours sRGB hex -> linear (THREE.Color), and cos(theta) = 0.8165 for the key light
// at (5, 10, 5) aiming at the origin. Measured with the spec values (ambient 0x402010 @ 0.3,
// key 0xff9944 @ 0.6), WCAG contrast against the background 0x0d0d1a:
//
//   creature | body     | lit sRGB | contrast | >= 1.5
//   ghost    | 0xf0f0f0 | 0x6c4225 |    2.243 | yes
//   pumpkin  | 0xff7a18 | 0x701900 |    1.678 | yes (still orange, R > G > B)
//   bat      | 0x2b2b33 | 0x0d0401 |    1.053 | no
//   spider   | 0x0f0f12 | 0x030100 |    1.081 | no (reads as a silhouette darker than the bg)
//
// Raising the lights does not fix bat or spider within keyIntensity <= 6 (ambient <= key / 2,
// 0.1 grid). At ambient 3.0 / key 6.0 the bat only reaches 1.232 and the spider drops to 1.021,
// while the ghost washes out to 0xffb456. With ambient = key / 2 the bat would need key ~11.1
// and the spider key ~55.8. Their albedo is the limit, not the light, so the spec values stay
// and the bat/spider body colours are left as an open design decision.
export const DEFAULT_LIGHTING: Readonly<Required<Omit<LightingOptions, 'keyPosition'>>> & {
  keyPosition: { x: number; y: number; z: number };
} = Object.freeze({
  ambientColor: 0x402010, // low amber
  ambientIntensity: 0.3,
  keyColor: 0xff9944, // warm orange
  keyIntensity: 0.6,
  keyPosition: Object.freeze({ x: 5, y: 10, z: 5 }),
  pointLight: false,
  pointColor: 0xffaa55, // candle-like highlight
  pointIntensity: 8, // candela; physically based decay 2, so ~0.22 irradiance at the grid centre
});

/** Highlight sits above the centre of the 16x16 grid, under the camera at y = 10. */
const POINT_POSITION = Object.freeze({ x: 0, y: 6, z: 0 });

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
 * Add the creature lighting to `scene`: a low amber ambient light, a warm directional key light
 * and, when `options.pointLight` is true, a warm point light for highlights.
 * All options are validated before anything is added; invalid values throw a RangeError that
 * names the option.
 */
export function setupLighting(scene: THREE.Scene, options: LightingOptions = {}): LightingSetup {
  const d = DEFAULT_LIGHTING;
  const ambientColor = checkColor('ambientColor', options.ambientColor ?? d.ambientColor);
  const ambientIntensity = checkIntensity(
    'ambientIntensity',
    options.ambientIntensity ?? d.ambientIntensity,
  );
  const keyColor = checkColor('keyColor', options.keyColor ?? d.keyColor);
  const keyIntensity = checkIntensity('keyIntensity', options.keyIntensity ?? d.keyIntensity);
  const keyPosition = checkPosition('keyPosition', options.keyPosition ?? d.keyPosition);
  const pointColor = checkColor('pointColor', options.pointColor ?? d.pointColor);
  const pointIntensity = checkIntensity(
    'pointIntensity',
    options.pointIntensity ?? d.pointIntensity,
  );
  const withPoint = options.pointLight ?? d.pointLight;

  const ambient = new THREE.AmbientLight(ambientColor, ambientIntensity);
  ambient.name = 'lighting-ambient';

  const key = new THREE.DirectionalLight(keyColor, keyIntensity);
  key.name = 'lighting-key';
  key.position.set(keyPosition.x, keyPosition.y, keyPosition.z);
  // The default target sits at the origin (the grid centre). It is not added to the scene: an
  // unparented target keeps an identity world matrix, which is exactly the origin.
  // castShadow stays false: Part A's renderer has no shadowMap enabled.
  key.castShadow = false;

  let point: THREE.PointLight | null = null;
  if (withPoint) {
    point = new THREE.PointLight(pointColor, pointIntensity);
    point.name = 'lighting-point';
    point.position.set(POINT_POSITION.x, POINT_POSITION.y, POINT_POSITION.z);
    point.castShadow = false; // no shadowMap on Part A's renderer
  }

  const lights: THREE.Light[] = point ? [ambient, key, point] : [ambient, key];
  for (const light of lights) scene.add(light);

  let disposed = false;
  return {
    ambient,
    key,
    point,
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
