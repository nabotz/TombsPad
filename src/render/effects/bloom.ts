/**
 * bloom.ts
 * Bloom post-processing for TombsPad (Part B, critters spec task 18; retuned in visual-polish
 * PR 1 so only note glow blooms).
 *
 * Pass chain: RenderPass -> UnrealBloomPass -> OutputPass.
 * three renders in linear space; with an EffectComposer the sRGB conversion and tone mapping
 * only happen in OutputPass, so it must stay last or every colour comes out too dark. The
 * composer's render targets are HalfFloat, so linear values above 1.0 survive until OutputPass.
 *
 * The threshold works on linear luminance (0.2126 R + 0.7152 G + 0.0722 B): UnrealBloomPass
 * sends smoothstep(threshold, threshold + 0.01, L) of each pixel to its blur. The default
 * threshold 1.0 keeps every static surface out of the bloom. The brightest one, a white cell,
 * sits at exactly 1.0 (each channel is 1.0 and the weights sum to 1.0), and
 * smoothstep(1.0, 1.01, 1.0) = 0. All other painted cells (yellow 0.93 and below) and the
 * unpainted cells (0.006) are dimmer still. Only HDR note glow pushed above 1.0 on purpose
 * blooms: the cell flash, the critter pulse, and the note particles.
 *
 * Strength and radius were retuned at the PR 1 checkpoint 2: the first 0.9 / 0.18 gave a strong,
 * tight halo that read as glare. 0.5 / 0.3 gives a dimmer halo that spreads a little further, so
 * the glow looks soft and warm. The note glow itself peaks only 0.15 to 0.25 over the threshold
 * (noteGlow.ts), so the halo stays small.
 *
 * This module never creates DOM, timers or listeners, and never imports Canvas.ts. The owner of
 * the canvas wires it in:
 *
 *   const { renderer, scene, camera } = canvas.getSceneHandles();
 *   const bloom = setupBloom(renderer, scene, camera);
 *   canvas.setRenderOverride(() => bloom.render());
 *
 *   // wherever the renderer is resized:
 *   renderer.setSize(w, h);
 *   bloom.setSize(w, h);
 *
 *   // to turn bloom off again:
 *   canvas.setRenderOverride(null);
 *   bloom.dispose();
 */

import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

export interface BloomOptions {
  /** Bloom intensity, finite and >= 0. */
  readonly strength?: number;
  /** Blur radius, finite and >= 0. */
  readonly radius?: number;
  /** Linear luminance above which pixels bloom, finite and in [0, 1]. */
  readonly threshold?: number;
}

export interface BloomSetup {
  readonly composer: EffectComposer;
  /** Render one frame through the composer. No-op after dispose. */
  render(): void;
  /** Resize composer and bloom pass, in logical pixels. Ignores non-finite or <= 0. No-op after dispose. */
  setSize(width: number, height: number): void;
  /** Live tuning. Throws RangeError on invalid values. No-op after dispose. */
  setOptions(options: BloomOptions): void;
  /** Free passes, render targets and composer. Idempotent. Leaves renderer, scene and camera alone. */
  dispose(): void;
}

/**
 * Defaults: threshold 1.0 so nothing static blooms; strength 0.5 so the halo around a flash is a
 * soft glow rather than glare (0.9 read as a camera flash); radius 0.3 so that dimmer halo spreads
 * softly around the cell instead of sitting as a hard bright ring (0.18 was tight and harsh).
 */
export const DEFAULT_BLOOM: Readonly<Required<BloomOptions>> = Object.freeze({
  strength: 0.5,
  radius: 0.3,
  threshold: 1.0,
});

function validate(options: BloomOptions): void {
  const { strength, radius, threshold } = options;
  if (strength !== undefined && !(Number.isFinite(strength) && strength >= 0)) {
    throw new RangeError(`bloom strength must be a finite number >= 0, got ${strength}`);
  }
  if (radius !== undefined && !(Number.isFinite(radius) && radius >= 0)) {
    throw new RangeError(`bloom radius must be a finite number >= 0, got ${radius}`);
  }
  if (
    threshold !== undefined &&
    !(Number.isFinite(threshold) && threshold >= 0 && threshold <= 1)
  ) {
    throw new RangeError(`bloom threshold must be a finite number in [0, 1], got ${threshold}`);
  }
}

function isValidDimension(value: number): boolean {
  return Number.isFinite(value) && value > 0;
}

/**
 * Build the bloom composer for an existing renderer, scene and camera.
 * Initial size and pixel ratio come from the renderer.
 */
export function setupBloom(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.Camera,
  options: BloomOptions = {},
): BloomSetup {
  validate(options);
  const settings = { ...DEFAULT_BLOOM, ...options };

  const size = renderer.getSize(new THREE.Vector2());
  let pixelRatio = renderer.getPixelRatio();

  const composer = new EffectComposer(renderer);
  const renderPass = new RenderPass(scene, camera);
  const bloomPass = new UnrealBloomPass(
    new THREE.Vector2(size.x * pixelRatio, size.y * pixelRatio),
    settings.strength,
    settings.radius,
    settings.threshold,
  );
  const outputPass = new OutputPass();

  composer.addPass(renderPass);
  composer.addPass(bloomPass);
  composer.addPass(outputPass);

  let disposed = false;

  return {
    composer,

    render(): void {
      if (disposed) return;
      composer.render();
    },

    setSize(width: number, height: number): void {
      if (disposed) return;
      if (!isValidDimension(width) || !isValidDimension(height)) return;
      // Keep the composer's pixel ratio in step with the renderer's.
      const currentRatio = renderer.getPixelRatio();
      if (currentRatio !== pixelRatio) {
        pixelRatio = currentRatio;
        composer.setPixelRatio(pixelRatio);
      }
      composer.setSize(width, height);
      // UnrealBloomPass.setSize resizes its targets but not its `resolution` field.
      bloomPass.resolution.set(width * pixelRatio, height * pixelRatio);
    },

    setOptions(next: BloomOptions): void {
      if (disposed) return;
      validate(next);
      if (next.strength !== undefined) bloomPass.strength = next.strength;
      if (next.radius !== undefined) bloomPass.radius = next.radius;
      if (next.threshold !== undefined) bloomPass.threshold = next.threshold;
    },

    dispose(): void {
      if (disposed) return;
      disposed = true;
      renderPass.dispose();
      bloomPass.dispose();
      outputPass.dispose();
      // Frees the composer's two render targets and its internal copy pass.
      composer.dispose();
    },
  };
}
