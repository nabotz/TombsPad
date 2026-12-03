/**
 * altarPass.ts
 * Altar pass with bloom for the Frame_Manager (three-hud-mixer task 7.1, Requirements 5.1-5.4).
 *
 * Wraps `setupBloom` (RenderPass -> UnrealBloomPass -> OutputPass) with the same options
 * `startApp.ts` uses today (`ALTAR_BLOOM`), so the altar bloom matches the current build.
 *
 * How the passes behave (three r187, `EffectComposer.js`):
 * - The composer's own read/write targets are sized with `BloomSetup.setBufferSize` to the
 *   Altar_Area viewport in buffer px, so the bloom target matches the area exactly (5.2).
 *   `setSize` cannot do this: it multiplies logical px by the renderer's pixel ratio, which gives
 *   fractional sizes at DPRs such as 1.75 (29 / 1.75 * 1.75 = 29.000000000000004).
 * - RenderPass and UnrealBloomPass draw into those targets. A render target's own `viewport`
 *   (full size) and `scissorTest` (off) apply there, not the renderer's, so the altar fills the
 *   whole bloom target whatever the canvas viewport is.
 * - The last enabled pass (OutputPass) gets `renderToScreen = true`, calls
 *   `setRenderTarget(null)` and draws a full-screen quad into the renderer's current viewport
 *   and scissor. This module sets both to the altar rect first, so the composite lands only in
 *   the altar viewport and never touches the UI area.
 * - three skips tone mapping and sRGB encoding while drawing into a render target, so the scene
 *   stays linear in the half-float targets; OutputPass applies `renderer.toneMapping` and
 *   `renderer.outputColorSpace` once, on the final quad (5.3). `Canvas.ts` sets neither, so this
 *   is the default sRGB encoding with no tone mapping, as in the current build.
 *
 * The World_Camera's aspect must match the viewport's aspect; that stays the caller's job.
 * Importing this module does no work; everything is created in `createAltarPass`.
 */

import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { CopyShader } from 'three/addons/shaders/CopyShader.js';
import { setupBloom, type BloomOptions, type BloomSetup } from '../../render/effects/bloom.js';
import type { BufferRect } from './viewport.js';

/** The bloom options `startApp.ts` passes to `setupBloom` today (Requirement 5.4). */
export const ALTAR_BLOOM: Readonly<Required<BloomOptions>> = Object.freeze({
  strength: 0.45,
  radius: 0.32,
  threshold: 0.83,
});

export interface AltarPassDeps {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly camera: THREE.Camera;
  /** Defaults to `ALTAR_BLOOM`. */
  readonly bloomOptions?: BloomOptions;
}

export interface AltarPass {
  /**
   * Render the altar through bloom and composite it into `viewport`.
   *
   * - `target` is the destination: `null` draws into the canvas (default framebuffer). A render
   *   target receives the same display-encoded pixels through a plain copy; give it a linear
   *   (`NoColorSpace`) texture so nothing encodes them a second time.
   * - `viewport` and `scissor` are integer buffer px with a top-left origin, as returned by
   *   `viewportScissor`. The bloom target takes the viewport's size; `scissor` (default: the
   *   viewport) limits the clear and the composite. Colour, depth and stencil are cleared inside
   *   the scissor only.
   * - Zero-area or non-finite rects skip the pass. The renderer's viewport, scissor, scissor
   *   test and render target are restored afterwards. No-op after `dispose`.
   */
  renderAltarWithBloom(
    target: THREE.WebGLRenderTarget | null,
    viewport: BufferRect,
    scissor?: BufferRect,
  ): void;
  /** Dispose the bloom composer, its targets and the copy quad. Idempotent. Leaves renderer, scene and camera alone. */
  dispose(): void;
}

function isDrawable(rect: BufferRect): boolean {
  return (
    Number.isFinite(rect.x) &&
    Number.isFinite(rect.y) &&
    Number.isFinite(rect.w) &&
    Number.isFinite(rect.h) &&
    rect.w > 0 &&
    rect.h > 0
  );
}

/**
 * Buffer px -> the logical px `setViewport`/`setScissor` expect. three multiplies by the pixel
 * ratio and then rounds (`setViewport`) or floors (`setRenderTarget(null)`, which OutputPass
 * calls). The quarter-pixel offset makes both give back exactly `px` despite float error.
 */
function toLogical(px: number, pixelRatio: number): number {
  return (px + 0.25) / pixelRatio;
}

export function createAltarPass(deps: AltarPassDeps): AltarPass {
  const { renderer, scene, camera } = deps;
  const bloom: BloomSetup = setupBloom(renderer, scene, camera, deps.bloomOptions ?? ALTAR_BLOOM);

  const savedViewport = new THREE.Vector4();
  const savedScissor = new THREE.Vector4();
  const savedTargetViewport = new THREE.Vector4();
  const savedTargetScissor = new THREE.Vector4();
  const bufferSize = new THREE.Vector2();

  let bloomWidth = 0;
  let bloomHeight = 0;
  let copyMaterial: THREE.ShaderMaterial | null = null;
  let copyQuad: FullScreenQuad | null = null;
  let disposed = false;

  function sizeBloom(viewport: BufferRect): void {
    if (viewport.w === bloomWidth && viewport.h === bloomHeight) return;
    bloom.setBufferSize(viewport.w, viewport.h);
    bloomWidth = viewport.w;
    bloomHeight = viewport.h;
  }

  function renderToCanvas(viewport: BufferRect, scissor: BufferRect): void {
    const ratio = renderer.getPixelRatio();
    const bufferHeight = renderer.getDrawingBufferSize(bufferSize).y;
    // WebGL viewports and scissors use a bottom-left origin.
    renderer.setViewport(
      toLogical(viewport.x, ratio),
      toLogical(bufferHeight - viewport.y - viewport.h, ratio),
      toLogical(viewport.w, ratio),
      toLogical(viewport.h, ratio),
    );
    renderer.setScissor(
      toLogical(scissor.x, ratio),
      toLogical(bufferHeight - scissor.y - scissor.h, ratio),
      toLogical(scissor.w, ratio),
      toLogical(scissor.h, ratio),
    );
    renderer.setScissorTest(true);
    renderer.setRenderTarget(null);
    // Clear only the altar scissor, so the fresh depth lets the composite quad pass.
    renderer.clear(true, true, true);
    bloom.composer.renderToScreen = true;
    bloom.render();
  }

  function renderToTarget(
    target: THREE.WebGLRenderTarget,
    viewport: BufferRect,
    scissor: BufferRect,
  ): void {
    // Keep OutputPass off screen: its result ends up in the composer's read buffer after the swap.
    bloom.composer.renderToScreen = false;
    try {
      bloom.render();
    } finally {
      bloom.composer.renderToScreen = true;
    }

    if (copyMaterial === null || copyQuad === null) {
      copyMaterial = new THREE.ShaderMaterial({
        name: 'AltarPass.copy',
        uniforms: THREE.UniformsUtils.clone(CopyShader.uniforms),
        vertexShader: CopyShader.vertexShader,
        fragmentShader: CopyShader.fragmentShader,
        blending: THREE.NoBlending,
        depthTest: false,
        depthWrite: false,
      });
      copyQuad = new FullScreenQuad(copyMaterial);
    }
    copyMaterial.uniforms['tDiffuse']!.value = bloom.composer.readBuffer.texture;

    savedTargetViewport.copy(target.viewport);
    savedTargetScissor.copy(target.scissor);
    const savedTargetScissorTest = target.scissorTest;
    // Render-target rects are in target pixels with a bottom-left origin.
    target.viewport.set(
      viewport.x,
      target.height - viewport.y - viewport.h,
      viewport.w,
      viewport.h,
    );
    target.scissor.set(scissor.x, target.height - scissor.y - scissor.h, scissor.w, scissor.h);
    target.scissorTest = true;
    try {
      renderer.setRenderTarget(target);
      renderer.clear(true, true, true);
      copyQuad.render(renderer);
    } finally {
      target.viewport.copy(savedTargetViewport);
      target.scissor.copy(savedTargetScissor);
      target.scissorTest = savedTargetScissorTest;
    }
  }

  return {
    renderAltarWithBloom(target, viewport, scissor = viewport): void {
      if (disposed) return;
      if (!isDrawable(viewport) || !isDrawable(scissor)) return;
      sizeBloom(viewport);

      renderer.getViewport(savedViewport);
      renderer.getScissor(savedScissor);
      const savedScissorTest = renderer.getScissorTest();
      const savedTarget = renderer.getRenderTarget();
      try {
        if (target === null) renderToCanvas(viewport, scissor);
        else renderToTarget(target, viewport, scissor);
      } finally {
        renderer.setViewport(savedViewport);
        renderer.setScissor(savedScissor);
        renderer.setScissorTest(savedScissorTest);
        renderer.setRenderTarget(savedTarget);
      }
    },

    dispose(): void {
      if (disposed) return;
      disposed = true;
      bloom.dispose();
      copyQuad?.dispose();
      copyMaterial?.dispose();
      copyQuad = null;
      copyMaterial = null;
    },
  };
}
