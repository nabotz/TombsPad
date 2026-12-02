// Lit-colour estimate and on-screen colour checks (Part B). Pure: no scene graph, DOM, timers,
// Math.random, or renderer. THREE is only used for Color / Vector3 maths and to read the light
// objects passed in; nothing passed in is mutated.
//
// estimateLitColor approximates what three 0.187's MeshStandardMaterial shader outputs for one
// surface point, so the lighting rig can be tuned and the "nothing blooms while idle" guard can be
// tested in Node, without a GPU. All maths is in linear RGB (THREE.Color converts sRGB hex to
// linear, as the renderer does for material and light colours).
//
// What it models, and the three 0.187 source each factor follows
// (paths relative to node_modules/three/src/renderers/):
// - Lambert BRDF: BRDF_Lambert(diffuseColor) = RECIPROCAL_PI * diffuseColor
//   (shaders/ShaderChunk/common.glsl.js:103-105).
// - DirectionalLight: irradiance = saturate(dot(n, d)) * color
//   (shaders/ShaderChunk/lights_physical_pars_fragment.glsl.js:555-557), then
//   directDiffuse += irradiance * BRDF_Lambert(diffuseContribution) (same file, :618 and :622).
//   The colour uniform is light.color * light.intensity (webgl/WebGLLights.js:332), and d is the
//   light position minus the target position, normalised (webgl/WebGLLights.js:579-582).
// - AmbientLight: irradiance = ambientLightColor (shaders/ShaderChunk/lights_pars_begin.glsl.js:48-52),
//   the sum of color * intensity over the ambient lights (webgl/WebGLLights.js:273-275).
// - HemisphereLight: irradiance = mix(ground, sky, 0.5 * dot(n, up) + 0.5)
//   (shaders/ShaderChunk/lights_pars_begin.glsl.js:222-229), with both colours times intensity
//   (webgl/WebGLLights.js:460-461). up is the light's position, normalised
//   (webgl/WebGLLights.js:634-635); the constructor puts it at Object3D.DEFAULT_UP, (0, 1, 0).
// - Ambient and hemisphere irradiance are summed (shaders/ShaderChunk/lights_fragment_begin.glsl.js:226
//   and :239) and passed to RE_IndirectDiffuse (shaders/ShaderChunk/lights_fragment_end.glsl.js:10).
//   RE_IndirectDiffuse_Physical multiplies by BRDF_Lambert as well
//   (shaders/ShaderChunk/lights_physical_pars_fragment.glsl.js:651), so ambient and hemisphere light
//   get the same 1/PI as the directional key.
// - Emissive: emissive * emissiveIntensity (webgl/WebGLMaterials.js:150), added after the lights:
//   outgoingLight = totalDiffuse + totalSpecular + totalEmissiveRadiance
//   (shaders/ShaderLib/meshphysical.glsl.js:179 and :209).
//
// What it leaves out:
// - The specular term. MeshStandardMaterial adds a GGX lobe for the key light
//   (lights_physical_pars_fragment.glsl.js:595); with no environment map the indirect specular is 0.
//   IDLE_LIMIT keeps a 10% headroom below the bloom threshold of 1.0 to absorb the missing lobe.
// - The energy-conservation factors that darken the diffuse: (1 - F) on the direct diffuse (:622)
//   and (1 - singleScattering - multiScattering) on the indirect diffuse (:651). For a dielectric
//   (F0 0.04) they remove a few percent. Leaving them out makes the estimate brighter, so
//   estimateLitUpperBound stays an upper bound of the diffuse.
// - metalness: diffuseContribution = diffuseColor * (1 - metalness)
//   (shaders/ShaderChunk/lights_physical_fragment.glsl.js:4). Every creature material uses the
//   default metalness 0, where this factor is 1.
// - Maps, vertex colours, opacity blending, shadows (Part A's renderer has no shadow map), and
//   every light type other than the three below.

import * as THREE from 'three';
import { linearLuminance } from './noteGlow.js';

/** Rec.709 linear luminance, shared with noteGlow.ts so the weights live in one place. */
export { linearLuminance };

/**
 * The highest linear luminance a lit estimate may reach while idle: 10% headroom below the bloom
 * threshold (1.0, bloom.ts) for the specular term the estimate leaves out.
 */
export const IDLE_LIMIT = 0.9;

/** Scene background colour (sRGB hex), the reference for the contrast checks. */
export const BACKGROUND = 0x0d0d1a;

/** White_Ish: the largest sRGB channel is at most this many times the smallest. */
const WHITE_ISH_MAX_RATIO = 1.25;

/** White_Ish: the lowest linear luminance a white-ish colour may have. */
const WHITE_ISH_MIN_LUMINANCE = 0.35;

/** A light the estimate understands. Colour and intensity are read from the THREE object. */
export type LightSample = THREE.AmbientLight | THREE.HemisphereLight | THREE.DirectionalLight;

/**
 * The MeshStandardMaterial fields the estimate reads, as sRGB hex. emissive defaults to 0x000000
 * and emissiveIntensity to 1, the MeshStandardMaterial defaults.
 */
export interface LitMaterial {
  readonly color: number;
  readonly emissive?: number;
  readonly emissiveIntensity?: number;
}

function checkHex(name: string, value: number): number {
  if (!Number.isInteger(value) || value < 0 || value > 0xffffff) {
    throw new RangeError(`${name} must be an integer in 0..0xffffff, got ${String(value)}`);
  }
  return value;
}

/** Linear albedo and linear emitted radiance (emissive * emissiveIntensity) of a material. */
function materialTerms(
  caller: string,
  material: LitMaterial,
): { albedo: THREE.Color; emitted: THREE.Color } {
  const albedo = new THREE.Color(checkHex(`${caller}: material.color`, material.color));
  const emissiveHex = checkHex(`${caller}: material.emissive`, material.emissive ?? 0x000000);
  const intensity = material.emissiveIntensity ?? 1;
  if (!Number.isFinite(intensity) || intensity < 0) {
    throw new RangeError(
      `${caller}: material.emissiveIntensity must be a finite number >= 0, got ${String(intensity)}`,
    );
  }
  return { albedo, emitted: new THREE.Color(emissiveHex).multiplyScalar(intensity) };
}

/** albedo * irradiance / PI + emitted: Lambert diffuse plus emissive, linear RGB. */
function shade(albedo: THREE.Color, irradiance: THREE.Color, emitted: THREE.Color): THREE.Color {
  return albedo
    .clone()
    .multiply(irradiance)
    .multiplyScalar(1 / Math.PI)
    .add(emitted);
}

function unsupportedLight(light: never): never {
  const type = (light as { type?: unknown } | null)?.type;
  throw new TypeError(
    `luminance: unsupported light ${String(type)}, expected AmbientLight, HemisphereLight or DirectionalLight`,
  );
}

/**
 * Irradiance one light delivers to a surface with unit normal n, linear RGB.
 * Positions are read in local coordinates (light.position, light.target.position). The renderer
 * uses world matrices; for setupLighting's lights (children of the scene root, with an unparented
 * target at the origin) the two are the same. A zero-length direction normalises to the zero
 * vector, as THREE.Vector3.normalize does on the renderer side.
 */
function irradianceAt(light: LightSample, n: THREE.Vector3): THREE.Color {
  if (light instanceof THREE.AmbientLight) {
    return light.color.clone().multiplyScalar(light.intensity);
  }
  if (light instanceof THREE.HemisphereLight) {
    const up = light.position.clone().normalize();
    const skyWeight = 0.5 * n.dot(up) + 0.5;
    // Color.lerp(sky, w) on the ground colour is GLSL mix(ground, sky, w). light.color is the sky.
    return light.groundColor.clone().lerp(light.color, skyWeight).multiplyScalar(light.intensity);
  }
  if (light instanceof THREE.DirectionalLight) {
    const toLight = light.position.clone().sub(light.target.position).normalize();
    const dotNL = Math.min(Math.max(n.dot(toLight), 0), 1);
    return light.color.clone().multiplyScalar(light.intensity * dotNL);
  }
  return unsupportedLight(light);
}

/**
 * The most irradiance one light can deliver to any normal: the directional at n·d = 1, the
 * hemisphere at whichever end of its sky-ground mix is brighter per channel (the sky colour when
 * the sky is the brighter one), and the ambient as it is.
 */
function irradianceBound(light: LightSample): THREE.Color {
  if (light instanceof THREE.AmbientLight) {
    return light.color.clone().multiplyScalar(light.intensity);
  }
  if (light instanceof THREE.HemisphereLight) {
    const sky = light.color;
    const ground = light.groundColor;
    return new THREE.Color(
      Math.max(sky.r, ground.r),
      Math.max(sky.g, ground.g),
      Math.max(sky.b, ground.b),
    ).multiplyScalar(light.intensity);
  }
  if (light instanceof THREE.DirectionalLight) {
    return light.color.clone().multiplyScalar(light.intensity);
  }
  return unsupportedLight(light);
}

/**
 * Outgoing linear colour of a MeshStandardMaterial surface with the given normal under `lights`:
 * Lambert diffuse (every light divided by PI, as three 0.187 does) plus emissive. The normal is
 * normalised first. Returns a new THREE.Color.
 * Throws RangeError on a colour that is not an integer in 0..0xffffff, a non-finite or negative
 * emissiveIntensity, or a normal that is not a finite non-zero vector; TypeError on another light
 * type.
 */
export function estimateLitColor(
  material: LitMaterial,
  lights: LightSample[],
  normal: { x: number; y: number; z: number },
): THREE.Color {
  const { albedo, emitted } = materialTerms('estimateLitColor', material);
  const n = new THREE.Vector3(normal.x, normal.y, normal.z);
  const length = n.length();
  if (!Number.isFinite(length) || length === 0) {
    throw new RangeError(
      `estimateLitColor: normal must be a finite non-zero vector, got (${String(normal.x)}, ${String(normal.y)}, ${String(normal.z)})`,
    );
  }
  n.divideScalar(length);
  const irradiance = new THREE.Color(0, 0, 0);
  for (const light of lights) irradiance.add(irradianceAt(light, n));
  return shade(albedo, irradiance, emitted);
}

/**
 * Upper bound of estimateLitColor over all unit normals: each light at its most favourable normal
 * (irradianceBound), summed. The sum of per-light maxima is at least the maximum of the sum, so
 * every channel is >= estimateLitColor(material, lights, n) for every n, and with positive weights
 * so is its linear luminance. Assumes non-negative light intensities, which setupLighting
 * enforces. Returns a new THREE.Color; throws on the same bad input as estimateLitColor.
 */
export function estimateLitUpperBound(material: LitMaterial, lights: LightSample[]): THREE.Color {
  const { albedo, emitted } = materialTerms('estimateLitUpperBound', material);
  const irradiance = new THREE.Color(0, 0, 0);
  for (const light of lights) irradiance.add(irradianceBound(light));
  return shade(albedo, irradiance, emitted);
}

/**
 * The colour as it reaches the screen: each linear channel clamped to [0, 1]. Part A's renderer
 * has no tone mapping, so OutputPass converts to sRGB and anything above 1 clips in the 8-bit
 * output. The contrast, white-ish and hue checks all judge this displayed colour.
 */
function displayed(c: THREE.Color): THREE.Color {
  const clamp = (v: number): number => Math.min(Math.max(v, 0), 1);
  return new THREE.Color(clamp(c.r), clamp(c.g), clamp(c.b));
}

/** sRGB channels (0..1) of the displayed colour. */
function displayedSrgb(c: THREE.Color): THREE.RGB {
  return displayed(c).getRGB({ r: 0, g: 0, b: 0 }, THREE.SRGBColorSpace);
}

/** WCAG 2 linearisation of one sRGB channel (the 0.04045 threshold of the current WCAG text). */
function wcagLinear(s: number): number {
  return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

/** WCAG 2 relative luminance of a linear colour, computed from its displayed sRGB values. */
function relativeLuminance(c: THREE.Color): number {
  const s = displayedSrgb(c);
  return linearLuminance(new THREE.Color(wcagLinear(s.r), wcagLinear(s.g), wcagLinear(s.b)));
}

/**
 * WCAG 2 contrast ratio (L1 + 0.05) / (L2 + 0.05) of two linear colours, L1 the lighter relative
 * luminance. From 1 (equal) to 21 (black on white); symmetric in a and b.
 */
export function wcagContrast(a: THREE.Color, b: THREE.Color): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/**
 * White_Ish: the displayed colour's largest sRGB channel is at most 1.25 times its smallest, and
 * its linear luminance is at least 0.35. Written as max <= 1.25 * min, so black (min 0) is not
 * white-ish and nothing divides by zero.
 */
export function isWhiteIsh(c: THREE.Color): boolean {
  const s = displayedSrgb(c);
  const max = Math.max(s.r, s.g, s.b);
  const min = Math.min(s.r, s.g, s.b);
  return (
    max <= WHITE_ISH_MAX_RATIO * min && linearLuminance(displayed(c)) >= WHITE_ISH_MIN_LUMINANCE
  );
}

/**
 * HSL hue of the displayed colour in sRGB, in degrees in [0, 360): 0 red, 30 orange, 60 yellow,
 * 120 green, 240 blue. A grey (all channels equal) has no hue and returns 0, as THREE.Color.getHSL
 * does.
 */
export function srgbHueDegrees(c: THREE.Color): number {
  const hsl = displayed(c).getHSL({ h: 0, s: 0, l: 0 }, THREE.SRGBColorSpace);
  return (hsl.h * 360) % 360;
}
