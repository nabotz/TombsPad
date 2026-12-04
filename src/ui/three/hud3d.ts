/**
 * HUD_3D bootstrap (three-hud-mixer task 7.9; Requirements 1.2-1.5, 1.14, 19.1, 19.5, 19.6, 6.7,
 * 18.9).
 *
 * `startHud3d` decides at startup whether HUD_3D opens:
 * - `resolveHudView(search, viewportClass(innerWidth), rollout flags)` picks the view. For DOM_HUD
 *   it returns null before any UI_Scene, Tombstone_View or Control_Overlay exists.
 * - Without WebGL it returns null, logs one warning per session and leaves DOM_HUD untouched.
 * - Otherwise it builds the opt-in HUD: the UI_Scene, the altar and Mixer_Area
 *   Layout_Areas, the Frame_Manager (`ownsSize: false` until `takeRendererOwnership`), the
 *   audio binding and the Control_Overlay. Only after everything is built does it inject the
 *   HUD_3D styles and add `tp-hud3d` to `body`. If a step throws, everything built so far is
 *   disposed and DOM_HUD stays as it was.
 *
 * The caller drives drawing: task 8.1 hands `hud.frame(now)` to `canvas.setRenderOverride`, and
 * task 13.4 hands the renderer over with `canvas.setRenderManager(hud.frameManager)` followed by
 * `hud.takeRendererOwnership()`. From then on the Frame_Manager sizes the drawing buffer from the
 * canvas element's CSS box, which overlayStyles.ts stretches over the stage and the bottom dock,
 * so the Mixer_Area lies inside the canvas and its UI pass is drawn. Each frame the caller runs
 * `syncLayout()` and gives its altar rect to `canvas.setAltarViewport`, then `frame(now)`.
 * `teardown()` runs the caller's `addTeardownStep` steps first, then removes the class, the
 * styles and the reserve element and disposes everything, so DOM_HUD comes back as before.
 *
 * Nothing here writes the Audio_State, the altar state or playback. Settings change only through
 * the overlay's `AudioActions`, which call the existing AudioEngine setters (Requirement 18.9).
 *
 * Every DOM and WebGL access happens inside functions, so the module imports cleanly in Node.
 */

import { NoColorSpace, type Camera, type Scene, type WebGLRenderer } from 'three';
import { getInstrumentPreset } from '../../audio/presets.js';
import { DEFAULT_SCALE_ID, type CritterType, type ScaleId } from '../../core/model/index.js';
import { createAltarPass } from './altarPass.js';
import { createAudioActions, createRefreshQueue, createSettingsSource } from './audioBinding.js';
import type { FrameScheduler } from './audioBinding.js';
import { createEngravingMask } from './engraving.js';
import { createFrameManager, type FrameManager } from './FrameManager.js';
import { resolveHudView, viewportClass } from './hudMode.js';
import { createLayoutArea } from './layoutAreas.js';
import { CHANNEL_TITLES, createControlOverlay, mixerControls } from './overlay.js';
import type { Rect } from './viewport.js';
import {
  CANVAS_BELOW_VAR,
  HUD3D_CLASS,
  injectHud3dStyles,
  MIXER_RESERVE_CLASS,
  OVERLAY_HOST_CLASS,
  removeHud3dStyles,
} from './overlayStyles.js';
import { DESKTOP_ROLLOUT_MERGED, MOBILE_ROLLOUT_MERGED } from './rollout.js';
import { classifyGesture, neighbourChannel, swipeDirection } from './railGesture.js';
import { getStoneMaterials } from './stoneMaterial.js';
import { createUiScene, UI_PX_PER_UNIT } from './uiScene.js';
import { buildVisualState, CHANNEL_ORDER, channelControlId } from './visualState.js';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/** The shape `canvas.getSceneHandles()` returns in `src/render/scene/Canvas.ts`. */
export interface Hud3dSceneHandles {
  readonly scene: Scene;
  readonly camera: Camera;
  readonly renderer: WebGLRenderer;
}

/** Startup inputs, injectable for tests (task 7.10). Each one defaults to the browser value. */
export interface Hud3dEnv {
  /** Query string; default `location.search`. */
  readonly search?: string;
  /** Viewport width in CSS px; default `innerWidth`. */
  readonly innerWidth?: number;
  /** User opted out of HUD_3D; default false (task 15.4 adds the stored choice). */
  readonly optedOut?: boolean;
  /** Whether WebGL works; default checks the renderer's context, then a throwaway canvas. */
  hasWebGL?(): boolean;
}

/** The constructors `startHud3d` uses, injectable for tests. */
export interface Hud3dFactories {
  readonly createUiScene: typeof createUiScene;
  readonly createLayoutArea: typeof createLayoutArea;
  readonly createFrameManager: typeof createFrameManager;
  readonly createAltarPass: typeof createAltarPass;
  readonly createControlOverlay: typeof createControlOverlay;
  readonly createSettingsSource: typeof createSettingsSource;
}

export interface Hud3dOptions {
  /** From `canvas.getSceneHandles()`: the single renderer, the Altar_Scene and the World_Camera. */
  readonly sceneHandles: Hud3dSceneHandles;
  /** Element that reserves the Altar_Area (the stage container). */
  readonly container: Element;
  /** Shared WebGL canvas; default `sceneHandles.renderer.domElement`. */
  readonly canvas?: Element;
  /**
   * The element the canvas covers once the Frame_Manager owns the renderer: the stage plus the
   * bottom dock. Default: `container.parentElement` (`.tp-hud-overlay` in toolbar.ts).
   */
  readonly coverElement?: Element | null;
  /**
   * Element that receives the Mixer_Area reserve, which in turn hosts the Control_Overlay. The
   * reserve goes right after `#tp-mixer` when that is a child of this element, else at its end.
   */
  readonly mixerHost: HTMLElement;
  /** Default: `(prefers-reduced-motion: reduce)`. */
  readonly reducedMotion?: () => boolean;
  /** Current scale for Audition. */
  readonly getScaleId?: () => ScaleId;
  /** Runs after an Instrument change, as in `dawMixer.ts` (Requirement 18.7). */
  readonly onChannelChange?: (type: CritterType) => void;
  /** Kit detection for the Octave control; default `getInstrumentPreset(id)?.kind === 'kit'`. */
  readonly isKit?: (presetId: string) => boolean;
  /** Clock in ms for presses and Pin pulses; default `performance.now()`. */
  readonly now?: () => number;
  /** Refresh scheduler for the settings queue; default next animation frame. */
  readonly schedule?: FrameScheduler;
  readonly env?: Hud3dEnv;
  readonly factories?: Partial<Hud3dFactories>;
}

export interface Hud3dHandle {
  /**
   * The Frame_Manager, for `canvas.setRenderManager` (it has `renderFrame()` and `syncSizes()`).
   * Task 13.3 (minimal part needed by 13.4).
   */
  readonly frameManager: FrameManager;
  /**
   * Switch the Frame_Manager to `ownsSize: true` and re-sync on window resizes (the stage, which
   * Canvas.ts observes, may keep its size when only the dock changes). Call right after
   * `canvas.setRenderManager(hud.frameManager)`. Idempotent; no-op after teardown.
   */
  takeRendererOwnership(): void;
  /**
   * Stretch the canvas over the stage and the dock (the `CANVAS_BELOW_VAR` property), sync the
   * Frame_Manager and return the altar rect in canvas CSS px for `canvas.setAltarViewport`.
   * Call once per frame before `frame()`. Null after teardown.
   */
  syncLayout(): Rect | null;
  /**
   * Run `step` first on teardown, before the HUD's own cleanups (so the caller can hand the
   * renderer back to Canvas.ts before the Frame_Manager is disposed). Ignored after teardown.
   */
  addTeardownStep(step: () => void): void;
  /**
   * Draw one frame: refit the UI_Camera if the Mixer_Area resized, drain the settings queue,
   * build and apply the visual state, sync and position the overlay, then render through the
   * Frame_Manager. No-op after teardown.
   */
  frame(nowMs: number): void;
  /** Light the channel's Pin now (a note just played on it). */
  pulse(type: CritterType): void;
  /** Altar viewport height in buffer px, for the particle scale (Requirement 5.5). */
  altarViewportHeightBufferPx(): number;
  /** Remove `tp-hud3d`, the styles and the reserve, and dispose everything. Idempotent. */
  teardown(): void;
}

// ---------------------------------------------------------------------------
// Defaults
// ---------------------------------------------------------------------------

const DEFAULT_FACTORIES: Hud3dFactories = {
  createUiScene,
  createLayoutArea,
  createFrameManager,
  createAltarPass,
  createControlOverlay,
  createSettingsSource,
};

/** Kit presets play one sound per rune, so Octave does not apply (as in `dawMixer.ts`). */
export function isKitPreset(presetId: string): boolean {
  return getInstrumentPreset(presetId)?.kind === 'kit';
}

let warnedNoWebGL = false;
let warnedStartFailure = false;

function warnNoWebGL(): void {
  if (warnedNoWebGL) return;
  warnedNoWebGL = true;
  console.warn('TombsPad HUD: WebGL is unavailable; using the classic HUD.');
}

function warnStartFailure(reason: unknown): void {
  if (warnedStartFailure) return;
  warnedStartFailure = true;
  console.warn('TombsPad HUD: the 3D HUD failed to start; using the classic HUD.', reason);
}

/** The renderer's context exists and is not lost; else a throwaway canvas gets a WebGL context. */
function defaultHasWebGL(renderer: WebGLRenderer | undefined): boolean {
  try {
    const gl = renderer?.getContext();
    if (gl && !gl.isContextLost()) return true;
  } catch {
    // Fall through to the probe.
  }
  try {
    if (typeof document === 'undefined') return false;
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') ?? probe.getContext('webgl');
    if (!gl) return false;
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return true;
  } catch {
    return false;
  }
}

function defaultReducedMotion(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

// ---------------------------------------------------------------------------
// Bootstrap
// ---------------------------------------------------------------------------

/** Start HUD_3D, or return null and leave DOM_HUD as it is. */
export function startHud3d(options: Hud3dOptions): Hud3dHandle | null {
  const env = options.env ?? {};
  const search = env.search ?? location.search;
  const width = env.innerWidth ?? innerWidth;
  const view = resolveHudView(search, viewportClass(width), {
    desktopMerged: DESKTOP_ROLLOUT_MERGED,
    mobileMerged: MOBILE_ROLLOUT_MERGED,
    optedOut: env.optedOut ?? false,
  });
  if (view === 'dom') return null;

  const { sceneHandles } = options;
  const hasWebGL = env.hasWebGL ? env.hasWebGL() : defaultHasWebGL(sceneHandles?.renderer);
  if (!hasWebGL) {
    warnNoWebGL();
    return null;
  }

  const f: Hud3dFactories = { ...DEFAULT_FACTORIES, ...options.factories };
  const now = options.now ?? (() => performance.now());
  const reducedMotion = options.reducedMotion ?? defaultReducedMotion;
  const isKit = options.isKit ?? isKitPreset;

  /** Undo steps in build order; run in reverse by `teardown` or on a failed start. */
  const cleanups: (() => void)[] = [];
  const runCleanups = (): void => {
    while (cleanups.length > 0) {
      const cleanup = cleanups.pop()!;
      try {
        cleanup();
      } catch (err) {
        console.warn('TombsPad HUD: cleanup step failed.', err);
      }
    }
  };

  try {
    const { renderer, scene: altarScene, camera: worldCamera } = sceneHandles;
    const canvas = options.canvas ?? renderer.domElement;
    const doc = options.mixerHost.ownerDocument;

    const reserve = doc.createElement('section');
    reserve.className = MIXER_RESERVE_CLASS;
    reserve.setAttribute('aria-label', 'Mixer channels');
    const picker = doc.createElement('div');
    picker.className = 'tp-h3-picker';
    picker.setAttribute('role', 'group');
    picker.setAttribute('aria-label', 'Select a mixer channel');
    const field = doc.createElement('div');
    field.className = 'tp-h3-field';
    field.id = 'tp-h3-channel-controls';
    const overlayHost = doc.createElement('div');
    overlayHost.className = OVERLAY_HOST_CLASS;
    field.append(overlayHost);
    reserve.append(picker, field);
    const domMixer = Array.from(options.mixerHost.children).find((c) => c.id === 'tp-mixer');
    if (domMixer) domMixer.after(reserve);
    else options.mixerHost.append(reserve);
    cleanups.push(() => reserve.remove());

    let mode = viewportClass(width);
    let activeChannel: CritterType = 'ghost';
    const ui = f.createUiScene({
      channels: CHANNEL_ORDER,
      viewport: { w: 1, h: 1 },
      mode,
    });
    cleanups.push(() => ui.dispose());
    for (const view of ui.tombstones) {
      const mask = createEngravingMask(view.channel.toUpperCase(), {
        textHeightCssPx: view.layout.titlePlate.h * UI_PX_PER_UNIT * 0.65,
        dpr: 2,
      });
      const material = getStoneMaterials().writing.clone();
      const bump = mask.texture.clone();
      bump.colorSpace = NoColorSpace;
      void mask.ready.then(() => {
        bump.needsUpdate = true;
      });
      material.map = mask.texture;
      material.bumpMap = bump;
      material.bumpScale = 0.004;
      material.transparent = true;
      material.depthWrite = false;
      material.color.setHex(0xbdb1a6);
      view.titlePlate.material = material;
      cleanups.push(() => {
        material.dispose();
        bump.dispose();
        mask.dispose();
      });
    }

    const altarArea = f.createLayoutArea('altar', options.container, canvas);
    cleanups.push(() => altarArea.dispose());
    const mixerArea = f.createLayoutArea('mixer', field, canvas);
    cleanups.push(() => mixerArea.dispose());

    const frameManager = f.createFrameManager(
      {
        renderer,
        uiScene: ui.scene,
        uiCamera: ui.camera,
        createAltarPass: () =>
          f.createAltarPass({ renderer, scene: altarScene, camera: worldCamera }),
        // Stage 1 starts without size ownership; takeRendererOwnership (task 13.4) switches it.
        ownsSize: false,
        // The canvas element's own CSS box, which overlayStyles.ts stretches over stage + dock.
        containerSize: () => {
          const box = canvas.getBoundingClientRect();
          return { width: box.width, height: box.height };
        },
        devicePixelRatio: () => (typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1),
      },
      [altarArea, mixerArea],
    );
    cleanups.push(() => frameManager.dispose());

    const source = f.createSettingsSource();
    // The frame loop drains the queue itself and rebuilds from a fresh snapshot every frame, so a
    // refresh that the scheduler runs between frames has nothing left to do.
    const queue = createRefreshQueue(() => {}, options.schedule);
    cleanups.push(() => queue.dispose());
    const unsubscribe = source.subscribe(queue.enqueue);
    cleanups.push(() => unsubscribe());
    const actions = createAudioActions(source, options.onChannelChange, queue);

    const overlay = f.createControlOverlay({
      host: overlayHost,
      area: mixerArea,
      camera: ui.camera,
      actions,
      source,
      anchors: () => ui.anchors(),
      controls: mixerControls({
        isKit,
        inspect: (type) => doc.getElementById(`tp-ch-${type}`)?.click(),
        audition: (mixer, type) => {
          void mixer.audition(type, options.getScaleId?.() ?? DEFAULT_SCALE_ID);
        },
      }),
      now,
    });
    cleanups.push(() => overlay.dispose());

    const picks = new Map<CritterType, HTMLButtonElement>();
    const selectChannel = (type: CritterType): void => {
      if (type === activeChannel) return;
      const focused = (doc.activeElement as HTMLElement | null)?.dataset.controlId;
      const previous = activeChannel;
      activeChannel = type;
      ui.layout(mode, CHANNEL_ORDER.indexOf(type));
      for (const [channel, button] of picks) {
        button.setAttribute('aria-pressed', String(channel === type));
      }
      overlay.position();
      if (focused?.startsWith(`${previous}:`)) {
        const control = channelControlId(type, focused.slice(previous.length + 1));
        const target = overlay.element(control);
        if (target instanceof HTMLSelectElement && target.disabled) {
          picks.get(type)?.focus({ preventScroll: true });
        } else {
          target?.focus({ preventScroll: true });
        }
      }
    };
    for (const channel of CHANNEL_ORDER) {
      const button = doc.createElement('button');
      button.type = 'button';
      button.textContent = CHANNEL_TITLES[channel];
      button.setAttribute('aria-pressed', String(channel === activeChannel));
      button.setAttribute('aria-controls', field.id);
      button.addEventListener('click', () => selectChannel(channel));
      picker.append(button);
      picks.set(channel, button);
    }
    let swipe: { id: number; x: number; y: number } | null = null;
    field.addEventListener('pointerdown', (event) => {
      if (
        mode !== 'mobile' ||
        event.pointerType !== 'touch' ||
        (event.target instanceof Element && event.target.closest('.tp-h3-control'))
      )
        return;
      swipe = { id: event.pointerId, x: event.clientX, y: event.clientY };
      field.setPointerCapture(event.pointerId);
    });
    field.addEventListener('pointercancel', () => {
      swipe = null;
    });
    field.addEventListener('pointerup', (event) => {
      if (swipe?.id !== event.pointerId) return;
      const dx = event.clientX - swipe.x;
      const dy = event.clientY - swipe.y;
      swipe = null;
      if (Math.abs(dx) >= 40 && classifyGesture('gap', dx, dy) === 'rail-swipe') {
        selectChannel(neighbourChannel(activeChannel, swipeDirection(dx)));
      }
    });

    // Adapter: `OverlayTransient.pinAt` is typed read-only for its readers; the overlay creates it
    // as a plain mutable record and leaves it to the bootstrap to fill.
    const pinAt = overlay.transient.pinAt as Partial<Record<CritterType, number>>;

    // Show HUD_3D only once everything exists (styles first, the body class hides #tp-mixer).
    const body = doc.body;
    injectHud3dStyles();
    cleanups.push(() => removeHud3dStyles());
    body.classList.add(HUD3D_CLASS);
    cleanups.push(() => body.classList.remove(HUD3D_CLASS));

    let lastW = -1;
    let lastH = -1;
    let alive = true;
    let owning = false;

    // How far the cover element reaches below the stage, written to the canvas as a CSS px value.
    const cover = options.coverElement ?? options.container.parentElement;
    const canvasStyle = (canvas as Partial<HTMLElement>).style;
    let lastBelow = -1;
    cleanups.push(() => canvasStyle?.removeProperty(CANVAS_BELOW_VAR));
    const syncCanvasCover = (): void => {
      if (!cover || !canvasStyle) return;
      const coverBottom = Math.max(
        cover.getBoundingClientRect().bottom,
        field.getBoundingClientRect().bottom,
      );
      const below = Math.max(
        0,
        Math.ceil(coverBottom - options.container.getBoundingClientRect().bottom),
      );
      if (below === lastBelow) return;
      lastBelow = below;
      canvasStyle.setProperty(CANVAS_BELOW_VAR, `${below}px`);
    };

    return {
      frameManager,

      takeRendererOwnership(): void {
        if (!alive || owning) return;
        owning = true;
        syncCanvasCover();
        frameManager.setOwnsSize(true);
        if (typeof window !== 'undefined') {
          const onWindowResize = (): void => {
            syncCanvasCover();
            frameManager.syncSizes();
          };
          window.addEventListener('resize', onWindowResize, { passive: true });
          cleanups.push(() => window.removeEventListener('resize', onWindowResize));
        }
        frameManager.syncSizes();
      },

      syncLayout(): Rect | null {
        if (!alive) return null;
        if (owning) syncCanvasCover();
        frameManager.syncSizes();
        return altarArea.fullRect();
      },

      addTeardownStep(step: () => void): void {
        if (alive) cleanups.push(step);
      },

      frame(nowMs: number): void {
        if (!alive) return;
        const nextMode = viewportClass(env.innerWidth ?? innerWidth);
        if (mode !== nextMode) {
          mode = nextMode;
          ui.layout(mode, CHANNEL_ORDER.indexOf(activeChannel));
        }
        const full = mixerArea.fullRect();
        if (full.w !== lastW || full.h !== lastH) {
          lastW = full.w;
          lastH = full.h;
          ui.resize({ w: full.w, h: full.h });
        }
        queue.flush();
        const state = buildVisualState(
          source.snapshot(),
          overlay.transient,
          nowMs,
          reducedMotion(),
          isKit,
        );
        ui.applyVisualState(state);
        overlay.sync();
        overlay.position();
        frameManager.renderFrame(nowMs);
      },

      pulse(type: CritterType): void {
        if (!alive) return;
        pinAt[type] = now();
      },

      altarViewportHeightBufferPx: () => (alive ? frameManager.altarViewportHeightBufferPx() : 0),

      teardown(): void {
        if (!alive) return;
        alive = false;
        runCleanups();
      },
    };
  } catch (err) {
    runCleanups();
    warnStartFailure(err);
    return null;
  }
}
