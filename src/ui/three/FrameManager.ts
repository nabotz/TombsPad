/**
 * FrameManager.ts
 * One renderer, one owner: draws the altar (with bloom) and the UI_Scene into the screen regions
 * the DOM Layout_Areas reserve (three-hud-mixer task 7.2; Requirements 4.1-4.7, 4.10, 5.5, 6.1,
 * 6.5, 6.6, 21.5, 19.7).
 *
 * Pass order inside `renderFrame()`:
 * 0. Frame clear: colour + depth over the whole drawing buffer, scissor test off, so pixels
 *    outside every area never show an older frame.
 * 1+2. Altar pass and bloom composite, through the injected altar pass (`altarPass.ts`). It clears
 *    colour + depth inside the altar scissor, renders the Altar_Scene into a bloom target sized
 *    to the Altar_Area viewport in buffer px and composites into the altar viewport. Tone mapping
 *    and sRGB conversion happen once, in its OutputPass.
 * 3. One UI pass per open, visible UI area (`hud`, `mixer`): viewport from the full area, scissor
 *    from the visible part, `clearDepth()` only, `autoClear = false`, then `render(uiScene,
 *    uiCamera)` straight to the canvas. The UI pass never goes through the bloom composer.
 * Closed areas, areas whose `visibleRect()` is null and areas with a zero-area scissor are
 * skipped (no draw call). The renderer's viewport, scissor, scissor test, render target,
 * shadow map setting and `autoClear` are restored after the frame.
 *
 * Size ownership (`ownsSize`):
 * - `false` (stage 1 prototype): Canvas.ts keeps the canvas size. The caller passes
 *   `canvas.getSceneHandles().renderer` and draws by
 *   `canvas.setRenderOverride(() => frameManager.renderFrame())`. The manager never calls
 *   `setSize` or `setPixelRatio`; it reads the renderer's pixel ratio (Canvas.ts caps it at 2).
 * - `true` (task 13.4): Canvas.ts hands the renderer over with `setRenderManager` and stops
 *   resizing it. `syncSizes()` reads `containerSize()` (the canvas element's own CSS box) and
 *   `devicePixelRatio()`, and on a change calls `setPixelRatio(min(dpr, 2))` and
 *   `setSize(w, h, false)` before any pass of that frame. `updateStyle` is false so the CSS size
 *   is never overwritten. Keeping the World_Camera aspect in step with the altar viewport stays
 *   the caller's job (`canvas.setAltarViewport`), as in `altarPass.ts`.
 * In both modes `renderFrame()` runs `syncSizes()` first, so every viewport and scissor is
 * recomputed before the frame is drawn. The altar pass resizes its bloom target to the new altar
 * viewport inside the same call, before it draws (Requirement 4.6).
 *
 * Render-target counters: the Frame_Manager creates no `WebGLRenderTarget` itself. The bloom
 * composer's targets belong to the altar pass, so one altar pass (created by `createAltarPass`,
 * freed by its `dispose`) is the counted unit in `debugCounters()`. After `dispose()`,
 * `created - disposed` is 0.
 *
 * Coordinates follow `viewport.ts`: rects are in CSS px relative to the canvas, top-left origin;
 * buffer rects are integer buffer px, flipped to WebGL's bottom-left origin right before
 * `setViewport`/`setScissor`.
 *
 * No DOM access here: the areas and the size callbacks are injected, so tests can pass fakes.
 */

import type * as THREE from 'three';
import { Vector2, Vector4 } from 'three';
import type { LayoutArea } from './layoutAreas.js';
import { DEFAULT_MAX_DPR, viewportScissor, type BufferRect, type Rect } from './viewport.js';

export type { LayoutArea } from './layoutAreas.js';

/** The part of `THREE.WebGLRenderer` the Frame_Manager calls. A real renderer satisfies it. */
export interface FrameRenderer {
  autoClear: boolean;
  readonly shadowMap: { enabled: boolean };
  getPixelRatio(): number;
  /** Called only while `ownsSize` is true. */
  setPixelRatio(value: number): void;
  /** Called only while `ownsSize` is true. */
  setSize(width: number, height: number, updateStyle?: boolean): void;
  getDrawingBufferSize(target: THREE.Vector2): THREE.Vector2;
  getViewport(target: THREE.Vector4): THREE.Vector4;
  getScissor(target: THREE.Vector4): THREE.Vector4;
  getScissorTest(): boolean;
  getRenderTarget(): THREE.WebGLRenderTarget | null;
  /** Logical px (three multiplies by the pixel ratio and rounds). */
  setViewport(x: number, y: number, width: number, height: number): void;
  /** Logical px (three multiplies by the pixel ratio and rounds). */
  setScissor(x: number, y: number, width: number, height: number): void;
  setScissorTest(enable: boolean): void;
  setRenderTarget(target: THREE.WebGLRenderTarget | null): void;
  clear(color?: boolean, depth?: boolean, stencil?: boolean): void;
  clearDepth(): void;
  render(scene: THREE.Object3D, camera: THREE.Camera): void;
}

/** What the Frame_Manager needs from `createAltarPass` in `altarPass.ts`. */
export interface AltarPassLike {
  renderAltarWithBloom(
    target: THREE.WebGLRenderTarget | null,
    viewport: BufferRect,
    scissor?: BufferRect,
  ): void;
  dispose(): void;
}

export interface FrameManagerDeps {
  /** The single renderer (from `canvas.getSceneHandles().renderer`). */
  readonly renderer: FrameRenderer;
  readonly uiScene: THREE.Object3D;
  readonly uiCamera: THREE.Camera;
  /**
   * Build the altar pass, usually
   * `() => createAltarPass({ renderer, scene: altarScene, camera: worldCamera })`.
   * Called once on creation and again by `rebuildTargets()`.
   */
  createAltarPass(): AltarPassLike;
  /** Start with size ownership (task 13.4). Default false. See `setOwnsSize`. */
  readonly ownsSize?: boolean;
  /** Device pixel ratio cap; values above 2 are capped at 2. Default 2, matching Canvas.ts. */
  readonly maxPixelRatio?: number;
  /** Canvas element CSS box size in CSS px. Read only while `ownsSize` is true. */
  containerSize?(): { readonly width: number; readonly height: number };
  /** Current device pixel ratio (`window.devicePixelRatio`). Read only while `ownsSize` is true. */
  devicePixelRatio?(): number;
}

export interface FrameManagerCounters {
  /** Altar passes (owners of the bloom render targets) created. */
  readonly created: number;
  /** Altar passes disposed. */
  readonly disposed: number;
  /** Frames drawn by `renderFrame`. */
  readonly frames: number;
  /** The `nowMs` given to the last `renderFrame`, or null. */
  readonly lastFrameMs: number | null;
}

export interface FrameManager {
  /** Recompute canvas size (when owning it), every viewport/scissor and the dpr. */
  syncSizes(): void;
  /** Draw one frame: sync, frame clear, altar + bloom composite, UI passes. No-op after dispose. */
  renderFrame(nowMs?: number): void;
  /** Altar viewport height in buffer px from the last sync, for the particle scale (Requirement 5.5). */
  altarViewportHeightBufferPx(): number;
  /** Dispose and recreate the altar pass and its render targets (after a context restore). */
  rebuildTargets(): void;
  /** Switch size ownership. True lets `syncSizes` call `setSize`/`setPixelRatio`. */
  setOwnsSize(owns: boolean): void;
  ownsSize(): boolean;
  /** Counters for the lifecycle leak test (task 15.2). */
  debugCounters(): FrameManagerCounters;
  /** Dispose the altar pass. Leaves renderer, scenes and cameras alone. Idempotent. */
  dispose(): void;
}

/** Viewport and scissor of one pass, in buffer px with a top-left origin. */
interface PassRects {
  readonly viewport: BufferRect;
  readonly scissor: BufferRect;
}

const NO_CLIP: Rect = { x: 0, y: 0, w: 0, h: 0 };

function hasArea(r: BufferRect): boolean {
  return r.w > 0 && r.h > 0;
}

/**
 * Buffer px -> logical px for `setViewport`/`setScissor`. three multiplies by the pixel ratio and
 * rounds; the quarter-pixel offset gives back exactly `px` despite float error (as in altarPass).
 */
function toLogical(px: number, pixelRatio: number): number {
  return (px + 0.25) / pixelRatio;
}

/** Duck-typed dirty tracking of `DomLayoutArea` (layoutAreas.ts). */
interface DirtyTracking {
  isDirty(): boolean;
  clearDirty(): void;
}

function dirtyTracking(area: LayoutArea): DirtyTracking | null {
  const a = area as Partial<DirtyTracking>;
  return typeof a.isDirty === 'function' && typeof a.clearDirty === 'function'
    ? (a as DirtyTracking)
    : null;
}

/**
 * Create the Frame_Manager.
 *
 * @param areas The Layout_Areas. The `altar` area places the altar pass; when there is none, the
 *   altar fills the whole drawing buffer. Every other area gets one UI pass of `uiScene`.
 */
export function createFrameManager(
  deps: FrameManagerDeps,
  areas: readonly LayoutArea[],
): FrameManager {
  const { renderer } = deps;
  const maxDpr = Math.min(deps.maxPixelRatio ?? DEFAULT_MAX_DPR, DEFAULT_MAX_DPR);
  const altarArea = areas.find((a) => a.id === 'altar') ?? null;
  const uiAreas = areas.filter((a) => a.id !== 'altar');

  let owns = deps.ownsSize ?? false;
  let disposed = false;
  let created = 0;
  let disposedCount = 0;
  let frames = 0;
  let lastFrameMs: number | null = null;

  let altarPass: AltarPassLike | null = deps.createAltarPass();
  created++;

  // Last sync.
  let synced = false;
  let syncedDpr = 0;
  let syncedBufferW = 0;
  let syncedBufferH = 0;
  let ownedWidth = 0;
  let ownedHeight = 0;
  let ownedDpr = 0;
  let altarRects: PassRects | null = null;
  let uiRects: PassRects[] = [];

  const bufferSize = new Vector2();
  const savedViewport = new Vector4();
  const savedScissor = new Vector4();

  function cappedDpr(raw: number): number {
    return Number.isFinite(raw) && raw > 0 ? Math.min(raw, maxDpr) : 1;
  }

  /** ownsSize only: apply container size and dpr to the renderer when they changed. */
  function syncOwnedSize(): void {
    const dpr = cappedDpr(deps.devicePixelRatio?.() ?? 1);
    if (dpr !== ownedDpr) {
      renderer.setPixelRatio(dpr);
      ownedDpr = dpr;
    }
    const size = deps.containerSize?.();
    if (size === undefined) return;
    const { width, height } = size;
    if (!(Number.isFinite(width) && width > 0 && Number.isFinite(height) && height > 0)) return;
    if (width === ownedWidth && height === ownedHeight) return;
    // updateStyle false: the canvas element's CSS box is the input here (overlayStyles.ts sizes
    // it), so the drawing buffer follows it and never writes an inline width/height back.
    renderer.setSize(width, height, false);
    ownedWidth = width;
    ownedHeight = height;
  }

  /**
   * Viewport from the full area, scissor from the visible part. A closed or off-screen area gets
   * a zero-area scissor (pass skipped) but keeps its viewport, so the altar height stays known.
   */
  function rectsFor(area: LayoutArea, dpr: number): PassRects {
    const visible = area.isOpen() ? area.visibleRect() : null;
    return viewportScissor(area.fullRect(), visible ?? NO_CLIP, dpr, maxDpr);
  }

  function syncSizes(): void {
    if (disposed) return;
    if (owns) syncOwnedSize();

    const dpr = cappedDpr(renderer.getPixelRatio());
    renderer.getDrawingBufferSize(bufferSize);
    const sizeChanged =
      !synced ||
      dpr !== syncedDpr ||
      bufferSize.x !== syncedBufferW ||
      bufferSize.y !== syncedBufferH;

    const anyDirty = areas.some((a) => {
      const t = dirtyTracking(a);
      return t === null || t.isDirty();
    });
    if (!sizeChanged && !anyDirty) return;

    syncedDpr = dpr;
    syncedBufferW = bufferSize.x;
    syncedBufferH = bufferSize.y;

    if (altarArea !== null) {
      altarRects = rectsFor(altarArea, dpr);
    } else {
      const whole: BufferRect = { x: 0, y: 0, w: bufferSize.x, h: bufferSize.y };
      altarRects = { viewport: whole, scissor: whole };
    }
    uiRects = uiAreas.map((a) => rectsFor(a, dpr));
    for (const a of areas) dirtyTracking(a)?.clearDirty();
    synced = true;
  }

  function setRects(rects: PassRects): void {
    const ratio = renderer.getPixelRatio();
    const { viewport: v, scissor: s } = rects;
    // WebGL viewports and scissors use a bottom-left origin.
    renderer.setViewport(
      toLogical(v.x, ratio),
      toLogical(syncedBufferH - v.y - v.h, ratio),
      toLogical(v.w, ratio),
      toLogical(v.h, ratio),
    );
    renderer.setScissor(
      toLogical(s.x, ratio),
      toLogical(syncedBufferH - s.y - s.h, ratio),
      toLogical(s.w, ratio),
      toLogical(s.h, ratio),
    );
    renderer.setScissorTest(true);
  }

  function drawPasses(): void {
    // 0. Frame clear over the whole buffer.
    renderer.setRenderTarget(null);
    renderer.setScissorTest(false);
    renderer.clear(true, true, true);

    // 1+2. Altar pass and bloom composite (the altar pass clears inside its scissor).
    if (altarPass !== null && altarRects !== null && hasArea(altarRects.scissor)) {
      altarPass.renderAltarWithBloom(null, altarRects.viewport, altarRects.scissor);
    }

    // 3. UI passes, outside bloom, depth clear only.
    renderer.setRenderTarget(null);
    for (const rects of uiRects) {
      if (!hasArea(rects.viewport) || !hasArea(rects.scissor)) continue;
      setRects(rects);
      renderer.clearDepth();
      renderer.shadowMap.enabled = true;
      renderer.render(deps.uiScene, deps.uiCamera);
    }
  }

  function disposeAltarPass(): void {
    if (altarPass === null) return;
    altarPass.dispose();
    altarPass = null;
    disposedCount++;
  }

  return {
    syncSizes,

    renderFrame(nowMs?: number): void {
      if (disposed) return;
      syncSizes();
      if (nowMs !== undefined) lastFrameMs = nowMs;

      renderer.getViewport(savedViewport);
      renderer.getScissor(savedScissor);
      const savedScissorTest = renderer.getScissorTest();
      const savedTarget = renderer.getRenderTarget();
      const savedAutoClear = renderer.autoClear;
      const savedShadows = renderer.shadowMap.enabled;
      // The passes manage color and depth inside their own scissor.
      renderer.autoClear = false;
      try {
        drawPasses();
        frames++;
      } finally {
        renderer.autoClear = savedAutoClear;
        renderer.shadowMap.enabled = savedShadows;
        renderer.setRenderTarget(savedTarget);
        renderer.setViewport(savedViewport.x, savedViewport.y, savedViewport.z, savedViewport.w);
        renderer.setScissor(savedScissor.x, savedScissor.y, savedScissor.z, savedScissor.w);
        renderer.setScissorTest(savedScissorTest);
      }
    },

    altarViewportHeightBufferPx(): number {
      return altarRects?.viewport.h ?? 0;
    },

    rebuildTargets(): void {
      if (disposed) return;
      disposeAltarPass();
      altarPass = deps.createAltarPass();
      created++;
      synced = false;
    },

    setOwnsSize(next: boolean): void {
      if (disposed || next === owns) return;
      owns = next;
      // Re-apply size and dpr on the next sync.
      ownedWidth = 0;
      ownedHeight = 0;
      ownedDpr = 0;
      synced = false;
    },

    ownsSize: () => owns,

    debugCounters: () => ({ created, disposed: disposedCount, frames, lastFrameMs }),

    dispose(): void {
      if (disposed) return;
      disposed = true;
      disposeAltarPass();
    },
  };
}
