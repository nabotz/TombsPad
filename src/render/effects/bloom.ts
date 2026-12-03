/**
 * bloom.ts
 * Subtle bloom post-processing for TombsPad (Part B, critters spec task 18).
 *
 * Pass chain: RenderPass -> UnrealBloomPass -> OutputPass.
 * three renders in linear space; with an EffectComposer the sRGB conversion and tone mapping
 * only happen in OutputPass, so it must stay last or every colour comes out too dark.
 *
 * The threshold works on linear luminance (UnrealBloomPass uses a 0.01 smoothstep band). With the
 * default 0.75, most painted cells stay below it (orange 0.32, purple 0.13, green 0.72, red 0.22,
 * cyan 0.52, pink 0.35), while the yellow (0.93) and white (1.0) cells and the bright additive
 * particles bloom.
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
  /**
   * Resize composer and bloom pass in buffer (device) pixels, ignoring the renderer's pixel
   * ratio, so the targets match a sub-area of the canvas exactly. Rounds to whole pixels;
   * ignores non-finite or < 1. A later `setSize` call switches back to logical pixels.
   * No-op after dispose.
   */
  setBufferSize(width: number, height: number): void;
  /** Live tuning. Throws RangeError on invalid values. No-op after dispose. */
  setOptions(options: BloomOptions): void;
  /** Free passes, render targets and composer. Idempotent. Leaves renderer, scene and camera alone. */
  dispose(): void;
}

/** Subtle defaults. */
export const DEFAULT_BLOOM: Readonly<Required<BloomOptions>> = Object.freeze({
  strength: 0.6,
  radius: 0.4,
  threshold: 0.75,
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

    setBufferSize(width: number, height: number): void {
      if (disposed) return;
      const w = Math.round(width);
      const h = Math.round(height);
      if (!isValidDimension(w) || !isValidDimension(h)) return;
      // A composer pixel ratio of 1 makes its logical size equal to buffer pixels. Tracking it
      // in `pixelRatio` lets a later setSize call restore the renderer's ratio.
      if (pixelRatio !== 1) {
        pixelRatio = 1;
        composer.setPixelRatio(1);
      }
      composer.setSize(w, h);
      bloomPass.resolution.set(w, h);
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
