// App wiring for the 3D altar, editing console, audio clock, and world-anchored critter inspector.
//
// One clock, one state. The scheduler (src/audio/scheduler.ts) is the only step loop: it calls
// the step function installed with setStepFn() once per beat on the audio clock and keeps its own
// gameState. `state` below is a mirror of that gameState.

import * as THREE from 'three';
import { initCanvas } from '../render/scene/Canvas';
import {
  getAudioContext,
  getMasterVolume,
  getSampleLoadingStatus,
  setMasterVolume,
  startAudio,
} from '../audio/AudioEngine';
import { getBeatPhase, isPlaying, setGameState, setPlaying, setStepFn } from '../audio/scheduler';
import { gridFramingScale } from '../render/scene/gridLayout';
import { step } from '../core/model/index.js';
import type { CritterId, Direction, State } from '../core/model/index.js';
import { removeCritterById } from '../core/critters/placement.js';
import { CreatureRenderer } from '../render/creatures/CreatureRenderer.js';
import { setupLighting } from '../render/effects/lighting.js';
import { setupBloom } from '../render/effects/bloom.js';
import { createCritterPopover } from './critterPopover.js';
import { bindCritterTool } from './critterTool.js';
import { createDemoState } from './demoPattern.js';
import { getExamplePaintings } from './examplePaintings.js';
import {
  GRAVEYARD_BOUNDS,
  frontViewPose,
  poseFromCamera,
  poseToCameraQuaternion,
  step as stepFreecam,
} from './freecam.js';
import type { Bounds3, FreecamInput, FreecamPose, Quat, Vec3 } from './freecam.js';
import { EMPTY_STASH, clampGridSize, resizeGrid } from './gridResize.js';
import type { Stash } from './gridResize.js';
import { resolveInitialState } from './initialState.js';
import { isScaleId, normalizeTempo } from './playbackSettings.js';
import { buildShareUrl } from './shareUrl.js';
import { createStartOverlay } from './startOverlay.js';
import type { StartOverlayHandle } from './startOverlay.js';
import { startHud3d } from './three/hud3d.js';
import { mountToolbar } from './toolbar.js';

/** Largest particle/scene delta step per frame, so a background tab stays stable. */
const MAX_FRAME_DT = 0.05;

const AUDIO_HINT = 'Click anywhere to start the sound, or pick the demo groove in Examples.';
const EMPTY_ALTAR_HINT = 'Altar is empty \u2014 paint runes or pick one from Examples.';
/** Shown in the toast's hint slot while Freecam is active. */
const FREECAM_HINT = 'Freecam: WASD move, Q/E up/down, middle-drag to look, Esc to leave';
/** First entry of the Examples picker: the same groove as the start card's Play demo. */
const DEMO_EXAMPLE_NAME = 'Demo groove';
/** Asked before an example replaces an altar that has painted cells or critters. */
const REPLACE_ALTAR_QUESTION = 'Replace the current altar with this example?';
/** Keys whose keydown is not a user activation (MDN, User activation), so cannot resume audio. */
const NON_ACTIVATING_KEYS: ReadonlySet<string> = new Set([
  'Escape',
  'CapsLock',
  'NumLock',
  'ScrollLock',
  'PrintScreen',
]);

/** Freecam look speed for a middle-drag, in radians per CSS pixel. */
const FREECAM_LOOK_RAD_PER_PX = 0.005;
/** `MouseEvent.button` of the middle button, and its bit in `MouseEvent.buttons`. */
const MIDDLE_BUTTON = 1;
const MIDDLE_BUTTON_BIT = 4;

/** The held-key flags of a FreecamInput. */
type FreecamKeyFlag = Exclude<keyof FreecamInput, 'yawDelta' | 'pitchDelta'>;

/** Freecam keys by `KeyboardEvent.code` (physical position, so WASD works on any layout). */
const FREECAM_KEYS: ReadonlyMap<string, FreecamKeyFlag> = new Map<string, FreecamKeyFlag>([
  ['KeyW', 'forward'],
  ['KeyS', 'back'],
  ['KeyA', 'strafeLeft'],
  ['KeyD', 'strafeRight'],
  ['KeyQ', 'up'],
  ['KeyE', 'down'],
  ['KeyZ', 'rollLeft'],
  ['KeyC', 'rollRight'],
]);

/**
 * Altar controls for the HUD. The toolbar's Freecam button and grid inputs, and Esc, call these,
 * and each one keeps the toolbar in sync. None of them push onto Canvas's Undo stack.
 */
export interface AltarControls {
  /**
   * Resizes the Altar to `width` x `height` cells (each clamped to 8-32) through the Stash.
   * Clears Canvas's undo stack. Does nothing when the clamped size equals the current one.
   * Either way the grid inputs then show the real size.
   */
  applyGridSize(width: number, height: number): void;
  /**
   * Starts Freecam from the current camera (switching a 2D view to 3D first), presses the Freecam
   * button and shows the Freecam hint. No-op if active.
   */
  enterFreecam(): void;
  /**
   * Ends Freecam, returns the camera to Canvas's front view, releases the Freecam button and
   * clears the hint. No-op if not active.
   */
  leaveFreecam(): void;
  isFreecamActive(): boolean;
}

function hasAnyContent(s: State): boolean {
  if (s.critters.length > 0) return true;
  return s.grid.cells.some((c) => c.colorIndex !== null);
}

/** True when keys typed at `target` belong to a form field, not to the scene. */
function isTextEntryTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.isContentEditable ||
    target instanceof HTMLInputElement ||
    target instanceof HTMLSelectElement ||
    target instanceof HTMLTextAreaElement
  );
}

/** [min(lo, v), max(hi, v)], ignoring a non-finite `v`. */
function widen(lo: number, hi: number, v: number): [number, number] {
  return Number.isFinite(v) ? [Math.min(lo, v), Math.max(hi, v)] : [lo, hi];
}

/**
 * Freecam bounds for a `width` x `height` Altar that also contain `include` (the camera position
 * when Freecam starts). Pure.
 *
 * GRAVEYARD_BOUNDS is sized for 16x16, but Canvas frames other sizes from a distance scaled by
 * gridFramingScale (camera y about 31 at 16 cells, about 63 at 32), and the stage footprint grows
 * with the grid. So x, z and the top of the box are scaled by gridFramingScale(width, height).
 * The floor stays at GRAVEYARD_BOUNDS.min.y: the stage keeps its 16x16 heights at every size.
 * Each axis is then widened to contain `include`, so the first `step` never pulls the camera.
 */
function freecamBoundsFor(width: number, height: number, include: Vec3): Bounds3 {
  const scale = gridFramingScale(width, height);
  const { min, max } = GRAVEYARD_BOUNDS;
  const [minX, maxX] = widen(min.x * scale, max.x * scale, include.x);
  const [minY, maxY] = widen(min.y, max.y * scale, include.y);
  const [minZ, maxZ] = widen(min.z * scale, max.z * scale, include.z);
  return { min: { x: minX, y: minY, z: minZ }, max: { x: maxX, y: maxY, z: maxZ } };
}

/** Start TombsPad inside `container` (#app). Returns the Altar controls for the HUD. */
export function startApp(container: HTMLElement): AltarControls {
  const toolbar = mountToolbar(container);
  const canvas = initCanvas(container);
  const { scene, camera, renderer } = canvas.getSceneHandles();

  setupLighting(scene, {
    ambientColor: 0xc2d1e5,
    ambientIntensity: 1.15,
    keyColor: 0xffd9ad,
    keyIntensity: 1.46,
    keyPosition: { x: -6, y: 11, z: 5 },
  });
  const createClassicBloom = (): ReturnType<typeof setupBloom> =>
    setupBloom(renderer, scene, camera, {
      strength: 0.45,
      radius: 0.32,
      threshold: 0.83,
    });
  let bloom = createClassicBloom();
  canvas.setRenderOverride(() => bloom.render());
  // A restored WebGL context starts from empty GPU state: build the DOM_HUD bloom composer anew
  // (it takes the renderer's current size and pixel ratio), so bloom works after a restore with
  // or without HUD_3D. Canvas runs this before it renders the restored frame.
  canvas.onContextRestored(() => {
    bloom.dispose();
    bloom = createClassicBloom();
  });

  const initial = resolveInitialState(window.location.hash);
  let state: State = initial.state;
  /** Cells and critters pushed out by a grid shrink. In memory only, for this tab (Req. 7.6). */
  let stash: Stash = EMPTY_STASH;
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  // HUD_3D (three-hud-mixer tasks 8.1 and 13.4). startHud3d returns null unless HUD_3D is
  // selected and WebGL works. With a handle, the Frame_Manager owns the renderer:
  // Canvas hands it over with setRenderManager, the
  // Frame_Manager sizes the drawing buffer from the canvas (stretched over the stage and the dock)
  // and draws the altar through its own bloom pass plus the UI_Scene. Every render goes through
  // the Frame_Manager instead of bloom.render (never both). The reserve goes next to #tp-mixer,
  // which the toolbar mounts in its dock rack. hud.teardown() runs the step registered below
  // first, which gives the renderer back to Canvas and restores the classic bloom render.
  const mixerHost = document.getElementById('tp-mixer')?.parentElement ?? null;
  let hud = mixerHost
    ? startHud3d({
        sceneHandles: canvas.getSceneHandles(),
        container,
        mixerHost,
        reducedMotion: () => reducedMotion.matches,
        getScaleId: () => state.scaleId,
        // Same follow-up as the DOM mixer's onChannelChange below (runs only after startup).
        onChannelChange: () => {
          syncAudioStatus();
          window.setTimeout(syncAudioStatus, 200);
          popover.refresh();
        },
      })
    : null;
  /** False between a WebGL context loss and its restore: the frame loop skips HUD_3D. */
  let hudDrawing = true;
  if (hud) {
    const active = hud;
    canvas.setRenderOverride(() => active.frame(performance.now()));
    // Canvas stops resizing the renderer while a manager is set, so ownership follows at once.
    canvas.setRenderManager(active.frameManager);
    active.takeRendererOwnership();
    // TODO(three-hud-mixer task 15.1): on loss, fall back to DOM_HUD within 1 s and return to
    // HUD_3D after the restore. For now a loss only stops drawing HUD_3D until the restore.
    const offContextLost = canvas.onContextLost(() => {
      hudDrawing = false;
    });
    const offContextRestored = canvas.onContextRestored(() => {
      active.frameManager.rebuildTargets();
      hudDrawing = true;
    });
    active.addTeardownStep(() => {
      hud = null;
      canvas.setRenderOverride(() => bloom.render());
      canvas.setAltarViewport(null);
      // Refits like a resize: renderer.setSize to the stage, camera framing, onResize, render.
      canvas.setRenderManager(null);
      offContextLost();
      offContextRestored();
    });
  }

  // Freecam. Only the camera moves: state, critters and Canvas's undo stack are never touched.
  let freecamActive = false;
  let freecamPose: FreecamPose = frontViewPose(state.grid);
  let freecamBounds: Bounds3 = GRAVEYARD_BOUNDS;
  const heldFreecamKeys = new Set<FreecamKeyFlag>();
  /** Look deltas from middle-drags since the last frame, radians. */
  let lookYawDelta = 0;
  let lookPitchDelta = 0;
  /** Pointer of the middle-drag in progress, and its last client position. */
  let lookPointerId: number | null = null;
  let lookLastX = 0;
  let lookLastY = 0;

  const creatures = new CreatureRenderer(scene, {
    width: state.grid.width,
    height: state.grid.height,
  });

  /**
   * Sizes the Altar and the critter layer to `width` x `height`. Canvas rebuilds only when its
   * drawn size differs, and a rebuild empties Canvas's grid and undo stack, so call
   * canvas.restoreState right after when this returns true. While Freecam is active its bounds
   * follow the new size. At an unchanged size (always the case at 16x16) nothing is rebuilt.
   */
  const sizeAltar = (width: number, height: number): boolean => {
    const drawn = canvas.getGridSize();
    const resized = drawn.width !== width || drawn.height !== height;
    if (resized) canvas.setGridSize(width, height);
    creatures.setGridSize({ width, height }); // no-op at the same size
    if (freecamActive) freecamBounds = freecamBoundsFor(width, height, camera.position);
    return resized;
  };

  const bufferSize = new THREE.Vector2();
  /** Altar viewport height in buffer px the particle scale was last set from (HUD_3D only). */
  let particleAltarHeight = 0;
  // Pixels per world unit at the altar. The drawing buffer is the altar in DOM_HUD. With HUD_3D
  // the buffer also covers the dock, so the altar viewport height is used instead (Req. 5.5).
  const applyParticleScale = (): void => {
    const altarHeight = hud ? hud.altarViewportHeightBufferPx() : 0;
    if (altarHeight > 0) {
      particleAltarHeight = altarHeight;
      creatures.setParticlePixelsPerUnit(altarHeight / canvas.getViewportWorldHeight());
      return;
    }
    renderer.getDrawingBufferSize(bufferSize);
    creatures.setParticlePixelsPerUnit(bufferSize.y / canvas.getViewportWorldHeight());
  };
  applyParticleScale();
  canvas.onResize = (w, h) => {
    bloom.setSize(w, h);
    applyParticleScale();
  };

  let audioUnlocked = false;
  const syncAudioStatus = (): void => {
    const active = audioUnlocked || getAudioContext() !== null;
    toolbar.syncAudioState(getSampleLoadingStatus(), active);
  };

  const unlockAndPreload = async (): Promise<void> => {
    audioUnlocked = true;
    const poll = window.setInterval(syncAudioStatus, 150);
    try {
      await startAudio();
    } finally {
      window.clearInterval(poll);
      syncAudioStatus();
    }
  };

  // Not while Freecam is active: this message would stay over the Freecam hint, and painting is
  // off anyway. leaveFreecam calls it again.
  const updateEmptyHint = (): void => {
    if (!freecamActive && !hasAnyContent(state)) {
      toolbar.setMessage(EMPTY_ALTAR_HINT, 'empty');
    }
  };

  // Redraws the critters after an edit. While playing, each critter keeps walking toward its cell
  // in step(state), like the step path below, so an edit mid-beat does not snap every critter
  // back to the cell it started the beat on. With the same beat phase, interpolate puts an
  // unchanged critter exactly where it already was. step() is pure: the preview is only read.
  // A critter placed mid-beat enters at the current phase: it appears on the cell it was placed on
  // and walks the rest of the beat, arriving on its next cell as its first note sounds.
  const syncCreatures = (): void => {
    if (isPlaying()) {
      creatures.update(state, step(state).state, { enterPhase: getBeatPhase() });
    } else {
      creatures.update(state);
    }
  };

  const popover = createCritterPopover({
    getCritter: (id) => state.critters.find((c) => c.id === id),
    getScaleId: () => state.scaleId,
    onChangeDirection: (id: CritterId, direction: Direction) => {
      state = {
        ...state,
        critters: state.critters.map((c) => (c.id === id ? { ...c, direction } : c)),
      };
      setGameState(state);
      syncCreatures();
    },
    onRemove: (id: CritterId) => {
      const removed = removeCritterById(state, id);
      if (!removed.success) {
        toolbar.setMessage(removed.error ?? 'Could not remove critter.', 'error');
        return;
      }
      state = removed.state;
      setGameState(state);
      syncCreatures();
      updateEmptyHint();
    },
    onSyncMixer: () => toolbar.syncDawControls(),
  });
  container.appendChild(popover.element);

  canvas.onGridChange = (grid) => {
    const wasEmpty = !hasAnyContent(state);
    state = { ...state, grid };
    setGameState(state);
    if (wasEmpty && hasAnyContent(state)) {
      toolbar.setMessage(null);
    }
  };

  const critterTool = bindCritterTool(canvas, {
    getState: () => state,
    setState: (next) => {
      const prevIds = new Set(state.critters.map((c) => c.id));
      state = next;
      setGameState(state);
      syncCreatures();
      toolbar.setMessage(null);
      const added = state.critters.find((c) => !prevIds.has(c.id));
      if (added) {
        popover.focusCritter(added.id);
      } else {
        popover.refresh();
      }
      updateEmptyHint();
    },
    isActive: () => canvas.getActiveTool() === 'critter',
    onError: (message) => toolbar.setMessage(message, 'error'),
  });

  // Visual lead of one beat. The scheduler plays a step's notes at the beat boundary where the
  // step runs, and the frame loop then interpolates over the beat after it. So each critter
  // stands on the cell it just reached (where its note sounds now) and walks toward its cell in
  // step(state), arriving at the next boundary as that note sounds. step() is pure, so the
  // preview is only read for positions: it is never sent to the scheduler and its notes are
  // never played. update() sets both ends, so no interpolate(1) is needed first.
  let stepsTaken = 0;
  setStepFn((s) => {
    stepsTaken += 1;
    const result = step(s);
    state = result.state;
    creatures.update(state, step(state).state);
    for (const note of result.notes) {
      if (!reducedMotion.matches) creatures.triggerNoteEffect(note);
      canvas.triggerCellPulse(note.x, note.y);
      toolbar.pulseChannel(note.critterType);
      hud?.pulse(note.critterType); // HUD_3D: light the channel's Pin (task 8.1)
    }
    if (isPlaying() && state.critters.length > 0) {
      toolbar.pulseBeat();
    }
    popover.refresh();
    return result;
  });

  // A share link can hold any 8-32 grid: draw the Altar at its size before showing its cells.
  sizeAltar(state.grid.width, state.grid.height);
  canvas.restoreState({ grid: state.grid });
  setGameState(state);
  creatures.update(state);
  toolbar.syncGridSize(state.grid.width, state.grid.height);

  // Clears the audio hint. While Freecam is active the hint slot holds the Freecam hint instead.
  const dismissHint = (): void => toolbar.setHint(freecamActive ? FREECAM_HINT : null);

  // Applies a whole new State (Demo, an example) at its own grid size and clears the Stash
  // (Requirement 7.7). restoreState clears Canvas's undo stack.
  // A new tune starts at the front view with painting on, so Freecam ends first.
  // CreatureRenderer keeps an existing mesh when a critter id comes back, and preset ids start at
  // 0 like any altar's, so drop every mesh first and let update() build each critter at its cell.
  const loadState = (next: State): void => {
    leaveFreecam();
    state = next;
    stash = EMPTY_STASH;
    sizeAltar(state.grid.width, state.grid.height);
    canvas.restoreState({ grid: state.grid });
    setGameState(state);
    creatures.update({ ...state, critters: [] });
    creatures.update(state);
    popover.focusCritter(null);
    toolbar.syncGridSize(state.grid.width, state.grid.height);
  };

  // Resizes the Altar through the Stash (Requirements 7.3-7.9, 8). `state` is set before
  // restoreState, whose onGridChange merges the grid into `state`. setGridSize clears Canvas's
  // undo stack and nothing is pushed onto it, so Undo never crosses a resize (Requirement 8).
  // While Freecam is active, sizeAltar recomputes its bounds and Canvas keeps the Freecam pose.
  // Both paths end with the grid inputs showing the real size, also after a clamp.
  const applyGridSize = (width: number, height: number): void => {
    if (clampGridSize(width) === state.grid.width && clampGridSize(height) === state.grid.height) {
      toolbar.syncGridSize(state.grid.width, state.grid.height);
      return; // same size: keep the undo stack
    }
    const resized = resizeGrid(state, stash, width, height);
    state = resized.state;
    stash = resized.stash;
    sizeAltar(state.grid.width, state.grid.height);
    canvas.restoreState({ grid: state.grid });
    setGameState(state);
    syncCreatures();
    // Close the Inspector when its critter went into the Stash (Requirement 7.8).
    const focusedId = popover.getFocusedId();
    if (focusedId !== null && !state.critters.some((c) => c.id === focusedId)) {
      popover.focusCritter(null);
    }
    updateEmptyHint();
    toolbar.syncGridSize(state.grid.width, state.grid.height);
  };

  /** Plain copy of the scene camera's position and orientation. */
  const cameraSnapshot = (): { position: Vec3; quaternion: Quat } => ({
    position: { x: camera.position.x, y: camera.position.y, z: camera.position.z },
    quaternion: {
      x: camera.quaternion.x,
      y: camera.quaternion.y,
      z: camera.quaternion.z,
      w: camera.quaternion.w,
    },
  });

  const applyFreecamPose = (): void => {
    canvas.setCameraPose({
      position: freecamPose.position,
      quaternion: poseToCameraQuaternion(freecamPose),
    });
  };

  /** Drops held keys, pending look deltas and any middle-drag in progress. */
  const clearFreecamInput = (): void => {
    heldFreecamKeys.clear();
    lookYawDelta = 0;
    lookPitchDelta = 0;
    if (lookPointerId !== null && renderer.domElement.hasPointerCapture(lookPointerId)) {
      renderer.domElement.releasePointerCapture(lookPointerId);
    }
    lookPointerId = null;
  };

  // Starts from the current camera so the view does not jump. The flat 2D view looks straight
  // down with a narrow lens, so switch to the 3D view first and keep the View toggle in sync.
  const enterFreecam = (): void => {
    if (freecamActive) return;
    if (canvas.getCameraMode() === '2d') {
      canvas.setCameraMode('3d');
      toolbar.syncDawControls();
    }
    const snapshot = cameraSnapshot();
    freecamPose = poseFromCamera(snapshot);
    freecamBounds = freecamBoundsFor(state.grid.width, state.grid.height, snapshot.position);
    clearFreecamInput();
    freecamActive = true;
    canvas.setPaintingEnabled(false); // Freecam drags never paint (Requirement 6.4)
    applyFreecamPose();
    // The hint replaces any message, so a persistent "Altar is empty" cannot hide it.
    toolbar.setMessage(null);
    toolbar.setHint(FREECAM_HINT);
    toolbar.syncFreecam(freecamActive);
  };

  // Canvas puts the camera back at its front view for the current mode (Requirement 6.3).
  const leaveFreecam = (): void => {
    if (!freecamActive) return;
    freecamActive = false;
    clearFreecamInput();
    canvas.setCameraPose(null);
    canvas.setPaintingEnabled(true);
    freecamPose = frontViewPose(state.grid);
    toolbar.setHint(null);
    toolbar.syncFreecam(freecamActive);
    updateEmptyHint();
  };

  /** This frame's Freecam input; the look deltas are consumed. */
  const takeFreecamInput = (): FreecamInput => {
    const input: FreecamInput = {
      forward: heldFreecamKeys.has('forward'),
      back: heldFreecamKeys.has('back'),
      strafeLeft: heldFreecamKeys.has('strafeLeft'),
      strafeRight: heldFreecamKeys.has('strafeRight'),
      up: heldFreecamKeys.has('up'),
      down: heldFreecamKeys.has('down'),
      rollLeft: heldFreecamKeys.has('rollLeft'),
      rollRight: heldFreecamKeys.has('rollRight'),
      yawDelta: lookYawDelta,
      pitchDelta: lookPitchDelta,
    };
    lookYawDelta = 0;
    lookPitchDelta = 0;
    return input;
  };

  /** The start card, while this launch shows one (set in the start-card branch below). */
  let startCard: StartOverlayHandle | null = null;
  const canStartFreecamFromInput = (): boolean =>
    import.meta.env.DEV && hud !== null && startCard?.isVisible() !== true;

  // The preview can enter Freecam on the first movement key. Preserve shortcuts and form input.
  window.addEventListener('keydown', (event) => {
    const flag = FREECAM_KEYS.get(event.code);
    if (flag === undefined || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.defaultPrevented || event.isComposing || isTextEntryTarget(event.target)) return;
    if (!freecamActive) {
      if (event.repeat || !canStartFreecamFromInput()) return;
      enterFreecam();
    }
    heldFreecamKeys.add(flag);
  });
  window.addEventListener('keyup', (event) => {
    const flag = FREECAM_KEYS.get(event.code);
    if (flag !== undefined) heldFreecamKeys.delete(flag);
  });
  // A key released while the tab is in the background never sends keyup.
  window.addEventListener('blur', clearFreecamInput);

  // Esc closes the topmost thing first, one layer per press:
  //  1. the start card: modal, and its own listener starts blank (Freecam cannot be on then);
  //  2. the More sheet: its document listener runs before this window listener and marks the key
  //     handled with preventDefault;
  //  3. the Inspector, while Freecam is on (with Freecam off, Esc leaves it alone as before);
  //  4. Freecam itself (Requirement 6.2).
  window.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || event.isComposing || event.defaultPrevented) return;
    if (!freecamActive || startCard?.isVisible() === true) return;
    event.preventDefault();
    if (!popover.element.hidden) {
      popover.focusCritter(null);
      return;
    }
    leaveFreecam();
  });

  // Middle-drag looks around while Freecam is active. Dragging right turns right (yaw is positive
  // to the left) and dragging up looks up (pitch is positive up). Canvas ignores the press
  // because painting is off. preventDefault stops the browser's middle-click autoscroll.
  const canvasElement = renderer.domElement;
  canvasElement.addEventListener(
    'pointerdown',
    (event) => {
      if (event.button !== MIDDLE_BUTTON) return;
      if (!freecamActive) {
        if (!canStartFreecamFromInput() || event.buttons !== MIDDLE_BUTTON_BIT) return;
        // The renderer also covers the mixer. Start a camera drag only from the altar.
        const altar = container.getBoundingClientRect();
        if (
          event.clientX < altar.left ||
          event.clientX >= altar.right ||
          event.clientY < altar.top ||
          event.clientY >= altar.bottom
        ) {
          return;
        }
        enterFreecam();
      }
      event.preventDefault();
      lookPointerId = event.pointerId;
      lookLastX = event.clientX;
      lookLastY = event.clientY;
      try {
        canvasElement.setPointerCapture(event.pointerId);
      } catch {
        // Throws for an inactive pointer id; the drag still works inside the canvas.
      }
    },
    // Enter Freecam before Canvas handles the press as a paint or critter action.
    { capture: true },
  );
  canvasElement.addEventListener('pointermove', (event) => {
    if (event.pointerId !== lookPointerId) return;
    if ((event.buttons & MIDDLE_BUTTON_BIT) === 0) {
      lookPointerId = null; // middle released while another button stayed down
      return;
    }
    lookYawDelta -= (event.clientX - lookLastX) * FREECAM_LOOK_RAD_PER_PX;
    lookPitchDelta -= (event.clientY - lookLastY) * FREECAM_LOOK_RAD_PER_PX;
    lookLastX = event.clientX;
    lookLastY = event.clientY;
  });
  const endLook = (event: PointerEvent): void => {
    if (event.pointerId === lookPointerId) lookPointerId = null;
  };
  canvasElement.addEventListener('pointerup', endLook);
  canvasElement.addEventListener('pointercancel', endLook);
  canvasElement.addEventListener('lostpointercapture', endLook);
  const suppressMiddleClick = (event: MouseEvent): void => {
    if (freecamActive && event.button === MIDDLE_BUTTON) event.preventDefault();
  };
  canvasElement.addEventListener('mousedown', suppressMiddleClick);
  canvasElement.addEventListener('auxclick', suppressMiddleClick);

  /** Writes the current altar into the hash (replaceState fires no hashchange). Null on failure. */
  const writeShareHash = (): string | null => {
    try {
      const url = buildShareUrl(window.location.href, state);
      window.history.replaceState(null, '', url);
      return url;
    } catch {
      return null; // encodeState throws a RangeError on an invalid State; not expected here
    }
  };

  // Share fallback: the clipboard API is missing outside a secure context and can also refuse.
  const showCopyField = (url: string): void => {
    toolbar.setCopyField(url);
    toolbar.setMessage('Copy the link below.', 'info');
  };

  // Examples picker entries: the demo groove first, then the example paintings. Each entry
  // builds its State when picked.
  const pickerEntries: ReadonlyArray<{ readonly name: string; build(): State }> = [
    { name: DEMO_EXAMPLE_NAME, build: createDemoState },
    ...getExamplePaintings().map((example) => ({ name: example.name, build: () => example.state })),
  ];

  /**
   * Loading discards the current altar and the Stash, and Canvas's undo cannot bring either back,
   * so ask when either holds work (cells set aside by a shrink count too).
   */
  const confirmReplace = (): boolean =>
    (!hasAnyContent(state) && stash.cells.length === 0 && stash.critters.length === 0) ||
    window.confirm(REPLACE_ALTAR_QUESTION);

  // Loads a whole new altar and starts playing. No page reload: that would bring back the start
  // card and need another audio gesture.
  const playLoadedAltar = (next: State, message: string): void => {
    void unlockAndPreload();
    dismissHint();
    loadState(next);
    setPlaying(true);
    toolbar.syncDawControls(); // the new tempo, scale and Play state
    toolbar.setCopyField(null);
    toolbar.setMessage(message, 'success');
    writeShareHash(); // so Share and a refresh keep it
  };

  // The start card's Play demo. It skips the confirm: the start card's altar is always empty.
  const runLoadDemo = (): void => playLoadedAltar(createDemoState(), 'Demo loaded.');

  toolbar.connect(canvas, critterTool, {
    getTempo: () => state.tempo,
    setTempo: (rawValue) => {
      const tempo = normalizeTempo(rawValue);
      if (tempo === null) return; // not a finite number: keep the current tempo
      state = { ...state, tempo };
      setGameState(state);
    },
    getScaleId: () => state.scaleId,
    setScaleId: (rawValue) => {
      if (!isScaleId(rawValue)) return; // not one of SCALE_IDS: keep the current scale
      state = { ...state, scaleId: rawValue };
      setGameState(state);
    },
    getPlaying: () => isPlaying(),
    setPlaying: (nextPlaying) => {
      void unlockAndPreload();
      dismissHint();
      setPlaying(nextPlaying);
    },
    getMasterVolume: () => getMasterVolume(),
    setMasterVolume: (volume) => setMasterVolume(volume),
    getCameraMode: () => canvas.getCameraMode(),
    setCameraMode: (mode) => canvas.setCameraMode(mode),
    // enterFreecam and leaveFreecam also sync the button; this covers the no-op case too.
    onFreecamToggle: () => {
      if (freecamActive) leaveFreecam();
      else enterFreecam();
      toolbar.syncFreecam(freecamActive);
    },
    // applyGridSize ends with toolbar.syncGridSize from state.grid, also when nothing changed.
    onGridSizeChange: (width, height) => applyGridSize(clampGridSize(width), clampGridSize(height)),
    examples: pickerEntries.map((entry) => entry.name),
    // Every entry, the demo groove included, runs the old Demo path: confirm, load, play, hash.
    loadExample: (index) => {
      if (!Number.isInteger(index) || index < 0 || index >= pickerEntries.length) return;
      const entry = pickerEntries[index];
      if (!confirmReplace()) return;
      playLoadedAltar(entry.build(), `Loaded example: ${entry.name}`);
    },
    copyShareLink: () => {
      const url = writeShareHash();
      if (url === null) {
        toolbar.setCopyField(null);
        toolbar.setMessage('Could not build a share link.', 'error');
        return false;
      }
      // Typed as always present, but undefined outside a secure context.
      const clipboard = navigator.clipboard as Clipboard | undefined;
      if (!clipboard || typeof clipboard.writeText !== 'function') {
        showCopyField(url);
        return false;
      }
      // Called synchronously in the Share click, so the write runs within the user gesture.
      return clipboard.writeText(url).then(
        () => {
          toolbar.setCopyField(null);
          toolbar.setMessage('Link copied', 'success');
          return true;
        },
        () => {
          showCopyField(url);
          return false;
        },
      );
    },
    onAudition: () => {
      audioUnlocked = true;
      dismissHint();
      window.setTimeout(syncAudioStatus, 150);
    },
    onChannelChange: () => {
      syncAudioStatus();
      window.setTimeout(syncAudioStatus, 200);
      popover.refresh();
    },
    onInspectChannel: (type) => {
      const target = state.critters.find((c) => c.type === type);
      if (target) {
        popover.focusCritter(target.id);
      } else {
        toolbar.setMessage(
          `No ${type} on the altar yet \u2014 switch to Critter to place one.`,
          'info',
        );
      }
    },
  });

  // Escape is not a user activation, so starting with it can leave the AudioContext suspended.
  // The next activating key press resumes it, as main.ts's first pointerdown does for a click.
  const resumeAudioOnKey = (event: KeyboardEvent): void => {
    if (NON_ACTIVATING_KEYS.has(event.key)) return;
    document.removeEventListener('keydown', resumeAudioOnKey);
    void unlockAndPreload(); // idempotent: a no-op when audio is already running
    dismissHint();
  };

  // Haunted Start Card on clean new launch; skipped automatically when opening a share link.
  if (initial.source === 'new' && initial.reason === 'empty') {
    // Every route below runs inside its click/keydown handler, so startAudio() gets the gesture.
    // Registered only here, so a key pressed while the card is up cannot start sound by itself.
    const closeStart = (): void => {
      window.removeEventListener('keydown', onStartKey);
      document.addEventListener('keydown', resumeAudioOnKey);
      toolbar.focusFirstControl();
    };
    const beginDemo = (): void => {
      closeStart();
      runLoadDemo();
    };
    const beginBlank = (): void => {
      closeStart();
      // The modal card blocks the Freecam button, so this is a no-op guard for AltarControls.
      leaveFreecam();
      // Start blank keeps the new, empty altar but clears the Stash (Requirement 7.7).
      stash = EMPTY_STASH;
      if (sizeAltar(state.grid.width, state.grid.height)) {
        canvas.restoreState({ grid: state.grid });
      }
      toolbar.syncGridSize(state.grid.width, state.grid.height);
      void unlockAndPreload();
      dismissHint();
      updateEmptyHint();
    };
    const startOverlay = createStartOverlay({ onPlayDemo: beginDemo, onStartBlank: beginBlank });
    startCard = startOverlay;
    const backdrop = startOverlay.element;
    const startButtons = Array.from(backdrop.querySelectorAll('button'));
    // A click on the dim area around the card starts blank, like the card's own button.
    backdrop.addEventListener('click', (event) => {
      if (event.target !== backdrop) return;
      startOverlay.dismiss();
      beginBlank();
    });
    // Escape starts blank. Enter on a focused card button clicks it natively; elsewhere it plays
    // the demo. Tab stays inside the card (aria-modal).
    function onStartKey(event: KeyboardEvent): void {
      if (!startOverlay.isVisible()) return;
      const focused = startButtons.indexOf(document.activeElement as HTMLButtonElement);
      if (event.key === 'Escape') {
        event.preventDefault();
        startOverlay.dismiss();
        beginBlank();
      } else if (event.key === 'Enter' && focused === -1 && !event.isComposing) {
        // Cancel Enter's default action, which would click the Play button closeStart focuses.
        event.preventDefault();
        startOverlay.dismiss();
        beginDemo();
      } else if (event.key === 'Tab') {
        const last = startButtons.length - 1;
        let next = -1;
        if (focused === -1) next = 0;
        else if (event.shiftKey && focused === 0) next = last;
        else if (!event.shiftKey && focused === last) next = 0;
        if (next !== -1) {
          event.preventDefault();
          startButtons[next]?.focus();
        }
      }
    }
    window.addEventListener('keydown', onStartKey);
    toolbar.getOverlayElement().appendChild(backdrop);
    startButtons[0]?.focus();
  } else {
    if (initial.source === 'new' && initial.reason !== undefined && initial.reason !== 'empty') {
      toolbar.setMessage(
        `Share link not loaded (${initial.reason}); started a new altar.`,
        'error',
      );
    }
    toolbar.setHint(AUDIO_HINT);
    document.addEventListener('keydown', resumeAudioOnKey);
    document.addEventListener(
      'pointerdown',
      () => {
        void unlockAndPreload();
        dismissHint();
      },
      { once: true },
    );
  }

  // A share link pasted into the address bar of an open tab only changes the hash; reload so
  // resolveInitialState reads it. Share and examples use replaceState, which fires no hashchange.
  window.addEventListener('hashchange', () => location.reload());

  const toast = container.querySelector<HTMLElement>('.tp-toast');

  // The scheduler steps from a 16 ms timer, so a frame (or several) can land after a beat boundary
  // but before that beat's step has run. From the phase drop until stepsTaken changes, hold at 1
  // (the target cell) so critters do not slide back. While paused the phase stays at pausedPhase.
  let lastFrame: number | null = null;
  let elapsedSec = 0;
  let lastPhase = 0;
  let lastSeenSteps = stepsTaken;
  let holding = false;
  const frame = (now: number): void => {
    const dt = lastFrame === null ? 0 : Math.min((now - lastFrame) / 1000, MAX_FRAME_DT);
    lastFrame = now;
    elapsedSec += dt;

    const phase = getBeatPhase();
    if (stepsTaken !== lastSeenSteps) holding = false;
    else if (phase < lastPhase) holding = true;
    creatures.interpolate(holding ? 1 : phase, reducedMotion.matches);
    lastPhase = phase;
    lastSeenSteps = stepsTaken;

    creatures.updateParticles(dt);
    canvas.tickEffects(reducedMotion.matches ? 0 : elapsedSec, dt, reducedMotion.matches);

    // Freecam moves the camera before anything projects through it this frame (Requirement 5.6).
    if (freecamActive) {
      freecamPose = stepFreecam(freecamPose, takeFreecamInput(), dt, freecamBounds);
      applyFreecamPose();
    }

    const topSafe = toast && !toast.hidden ? toast.offsetTop + toast.offsetHeight + 8 : 8;
    popover.updatePosition(camera, container.clientWidth, container.clientHeight, topSafe, 8);

    // HUD_3D draws altar, bloom composite and UI in this same frame (tasks 8.1, 13.4). The
    // Frame_Manager syncs first, so the altar rect Canvas frames and picks with, and the particle
    // scale, match the viewport this frame draws. setAltarViewport never renders.
    if (hud) {
      if (hudDrawing) {
        const altar = hud.syncLayout();
        if (altar) {
          canvas.setAltarViewport({ x: altar.x, y: altar.y, width: altar.w, height: altar.h });
        }
        // onResize covers a new altar size; this also covers a pixel-ratio change.
        if (hud.altarViewportHeightBufferPx() !== particleAltarHeight) applyParticleScale();
        hud.frame(now);
      }
    } else {
      bloom.render();
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);

  return {
    applyGridSize,
    enterFreecam,
    leaveFreecam,
    isFreecamActive: () => freecamActive,
  };
}
