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
import { resolveInitialState } from './initialState.js';
import { isScaleId, normalizeTempo } from './playbackSettings.js';
import { buildShareUrl } from './shareUrl.js';
import { createStartOverlay } from './startOverlay.js';
import { mountToolbar } from './toolbar.js';

/** Largest particle/scene delta step per frame, so a background tab stays stable. */
const MAX_FRAME_DT = 0.05;

const AUDIO_HINT = 'Click anywhere to start the sound. Press Demo to hear a ready-made tune.';
const EMPTY_ALTAR_HINT = 'Altar is empty \u2014 paint runes or press Demo.';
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

function hasAnyContent(s: State): boolean {
  if (s.critters.length > 0) return true;
  return s.grid.cells.some((c) => c.colorIndex !== null);
}

/** Start TombsPad inside `container` (#app). */
export function startApp(container: HTMLElement): void {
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
  const bloom = setupBloom(renderer, scene, camera, {
    strength: 0.45,
    radius: 0.32,
    threshold: 0.83,
  });
  canvas.setRenderOverride(() => bloom.render());

  const initial = resolveInitialState(window.location.hash);
  let state: State = initial.state;
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  const creatures = new CreatureRenderer(scene, {
    width: state.grid.width,
    height: state.grid.height,
  });

  const bufferSize = new THREE.Vector2();
  const applyParticleScale = (): void => {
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

  const updateEmptyHint = (): void => {
    if (!hasAnyContent(state)) {
      toolbar.setMessage(EMPTY_ALTAR_HINT, 'empty');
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
      creatures.update(state);
    },
    onRemove: (id: CritterId) => {
      const removed = removeCritterById(state, id);
      if (!removed.success) {
        toolbar.setMessage(removed.error ?? 'Could not remove critter.', 'error');
        return;
      }
      state = removed.state;
      setGameState(state);
      creatures.update(state);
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
      creatures.update(state);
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
    }
    if (isPlaying() && state.critters.length > 0) {
      toolbar.pulseBeat();
    }
    popover.refresh();
    return result;
  });

  canvas.restoreState({ grid: state.grid });
  setGameState(state);
  creatures.update(state);

  const dismissHint = (): void => toolbar.setHint(null);

  // Applies a whole new State (Demo, an example). restoreState clears Canvas's undo stack.
  // CreatureRenderer keeps an existing mesh when a critter id comes back, and preset ids start at
  // 0 like any altar's, so drop every mesh first and let update() build each critter at its cell.
  const loadState = (next: State): void => {
    state = next;
    canvas.restoreState({ grid: state.grid });
    setGameState(state);
    creatures.update({ ...state, critters: [] });
    creatures.update(state);
    popover.focusCritter(null);
  };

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

  const examples = getExamplePaintings();

  /** Loading discards the current altar, and Canvas's undo cannot bring it back. */
  const confirmReplace = (): boolean =>
    !hasAnyContent(state) || window.confirm(REPLACE_ALTAR_QUESTION);

  // Same path as an example. The start card calls this directly: its altar is always empty.
  const runLoadDemo = (): void => {
    void unlockAndPreload();
    dismissHint();
    loadState(createDemoState());
    setPlaying(true);
    toolbar.syncDawControls();
    toolbar.setCopyField(null);
    toolbar.setMessage('Demo loaded.', 'success');
    writeShareHash(); // so Share and a refresh keep the demo
  };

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
    loadDemo: () => {
      if (confirmReplace()) runLoadDemo();
    },
    examples: examples.map((example) => example.name),
    loadExample: (index) => {
      if (!Number.isInteger(index) || index < 0 || index >= examples.length) return;
      const example = examples[index];
      if (!confirmReplace()) return;
      // No page reload: that would bring back the start card and need another audio gesture.
      void unlockAndPreload();
      dismissHint();
      loadState(example.state);
      toolbar.syncDawControls(); // the preset's tempo and scale
      toolbar.setCopyField(null);
      toolbar.setMessage(`Loaded example: ${example.name}`, 'success');
      writeShareHash(); // so Share and a refresh keep the preset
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
      void unlockAndPreload();
      dismissHint();
      updateEmptyHint();
    };
    const startOverlay = createStartOverlay({ onPlayDemo: beginDemo, onStartBlank: beginBlank });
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

    const topSafe = toast && !toast.hidden ? toast.offsetTop + toast.offsetHeight + 8 : 8;
    popover.updatePosition(camera, container.clientWidth, container.clientHeight, topSafe, 8);

    bloom.render();
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
