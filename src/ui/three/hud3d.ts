/**
 * HUD_3D bootstrap (three-hud-mixer task 7.9; Requirements 1.2-1.5, 1.14, 19.1, 19.5, 19.6, 6.7,
 * 18.9).
 *
 * `startHud3d` decides at startup whether HUD_3D opens:
 * - `resolveHudView(search, viewportClass(innerWidth), rollout flags)` picks the view. For DOM_HUD
 *   it returns null before any UI_Scene, Tombstone_View or Control_Overlay exists.
 * - Without WebGL it returns null, logs one warning per session and leaves DOM_HUD untouched.
 * - Otherwise it builds the stage 1 HUD: the UI_Scene (Pumpkin only), the altar and Mixer_Area
 *   Layout_Areas, the Frame_Manager (`ownsSize: false`, Canvas.ts keeps the canvas size), the
 *   audio binding and the Control_Overlay. Only after everything is built does it inject the
 *   HUD_3D styles and add `tp-hud3d` to `body`. If a step throws, everything built so far is
 *   disposed and DOM_HUD stays as it was.
 *
 * The caller drives drawing: task 8.1 hands `hud.frame(now)` to `canvas.setRenderOverride`.
 * `teardown()` removes the class, the styles and the reserve element and disposes everything,
 * so DOM_HUD comes back exactly as before.
 *
 * Nothing here writes the Audio_State, the altar state or playback. Settings change only through
 * the overlay's `AudioActions`, which call the existing AudioEngine setters (Requirement 18.9).
 *
 * Every DOM and WebGL access happens inside functions, so the module imports cleanly in Node.
 */

import type * as THREE from 'three';
import { getInstrumentPreset } from '../../audio/presets.js';
import type { CritterType, ScaleId } from '../../core/model/index.js';
import { createAltarPass } from './altarPass.js';
import { createAudioActions, createRefreshQueue, createSettingsSource } from './audioBinding.js';
import type { FrameScheduler } from './audioBinding.js';
import { createFrameManager } from './FrameManager.js';
import { resolveHudView, viewportClass } from './hudMode.js';
import { createLayoutArea } from './layoutAreas.js';
import { createControlOverlay, STAGE1_CONTROLS } from './overlay.js';
import {
  HUD3D_CLASS,
  injectHud3dStyles,
  MIXER_RESERVE_CLASS,
  OVERLAY_HOST_CLASS,
  removeHud3dStyles,
} from './overlayStyles.js';
import { DESKTOP_ROLLOUT_MERGED, MOBILE_ROLLOUT_MERGED } from './rollout.js';
import { createUiScene } from './uiScene.js';
import { buildVisualState } from './visualState.js';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/** The shape `canvas.getSceneHandles()` returns in `src/render/scene/Canvas.ts`. */
export interface Hud3dSceneHandles {
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly renderer: THREE.WebGLRenderer;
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
   * Element that receives the Mixer_Area reserve, which in turn hosts the Control_Overlay. The
   * reserve goes right after `#tp-mixer` when that is a child of this element, else at its end.
   */
  readonly mixerHost: HTMLElement;
  /** Default: `(prefers-reduced-motion: reduce)`. */
  readonly reducedMotion?: () => boolean;
  /** Current scale, for Audition (task 9.3). Unused by the stage 1 controls. */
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
function defaultHasWebGL(renderer: THREE.WebGLRenderer | undefined): boolean {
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

    // Mixer_Area reserve with the overlay host inside it.
    const reserve = doc.createElement('div');
    reserve.className = MIXER_RESERVE_CLASS;
    const overlayHost = doc.createElement('div');
    overlayHost.className = OVERLAY_HOST_CLASS;
    reserve.append(overlayHost);
    const domMixer = Array.from(options.mixerHost.children).find((c) => c.id === 'tp-mixer');
    if (domMixer) domMixer.after(reserve);
    else options.mixerHost.append(reserve);
    cleanups.push(() => reserve.remove());

    const ui = f.createUiScene({
      channels: ['pumpkin'],
      viewport: { w: 1, h: 1 },
      mode: viewportClass(width),
    });
    cleanups.push(() => ui.dispose());

    const altarArea = f.createLayoutArea('altar', options.container, canvas);
    cleanups.push(() => altarArea.dispose());
    const mixerArea = f.createLayoutArea('mixer', reserve, canvas);
    cleanups.push(() => mixerArea.dispose());

    const frameManager = f.createFrameManager(
      {
        renderer,
        uiScene: ui.scene,
        uiCamera: ui.camera,
        createAltarPass: () =>
          f.createAltarPass({ renderer, scene: altarScene, camera: worldCamera }),
        ownsSize: false,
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
      controls: STAGE1_CONTROLS,
      now,
    });
    cleanups.push(() => overlay.dispose());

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

    return {
      frame(nowMs: number): void {
        if (!alive) return;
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
