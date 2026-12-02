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
import { step, TEMPO_MAX, TEMPO_MIN } from '../core/model/index.js';
import type { CritterId, Direction, State } from '../core/model/index.js';
import { encodeState } from '../core/share/index.js';
import { removeCritterById } from '../core/critters/placement.js';
import { CreatureRenderer } from '../render/creatures/CreatureRenderer.js';
import { setupLighting } from '../render/effects/lighting.js';
import { setupBloom } from '../render/effects/bloom.js';
import { createCritterPopover } from './critterPopover.js';
import { bindCritterTool } from './critterTool.js';
import { createDemoState } from './demoPattern.js';
import { resolveInitialState } from './initialState.js';
import { createStartOverlay } from './startOverlay.js';
import { mountToolbar } from './toolbar.js';

/** Largest particle/scene delta step per frame, so a background tab stays stable. */
const MAX_FRAME_DT = 0.05;

const AUDIO_HINT = 'Click anywhere to unlock sound. Press Demo to hear all 4 channels.';
const EMPTY_ALTAR_HINT = 'Altar is empty \u2014 paint runes or press Demo.';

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

  let stepsTaken = 0;
  setStepFn((s) => {
    stepsTaken += 1;
    const result = step(s);
    state = result.state;
    creatures.interpolate(1, reducedMotion.matches);
    creatures.update(state);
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

  const runLoadDemo = (): void => {
    void unlockAndPreload();
    dismissHint();
    const demo = createDemoState();
    state = demo;
    canvas.restoreState({ grid: demo.grid });
    setGameState(state);
    creatures.update(state);
    setPlaying(true);
    popover.focusCritter(null);
    toolbar.syncDawControls();
    toolbar.setMessage('Demo loaded.', 'success');
  };

  toolbar.connect(canvas, critterTool, {
    getTempo: () => state.tempo,
    setTempo: (tempo) => {
      const clamped = Math.min(TEMPO_MAX, Math.max(TEMPO_MIN, Math.round(tempo)));
      state = { ...state, tempo: clamped };
      setGameState(state);
    },
    getScaleId: () => state.scaleId,
    setScaleId: (scaleId) => {
      state = { ...state, scaleId };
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
    loadDemo: runLoadDemo,
    copyShareLink: async () => {
      try {
        const hash = `#${encodeState(state)}`;
        window.history.replaceState(null, '', hash);
        const fullUrl = window.location.href;
        if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
          await navigator.clipboard.writeText(fullUrl);
          toolbar.setMessage('Share link copied to clipboard.', 'success');
        } else {
          toolbar.setMessage('Updated URL hash with share link.', 'success');
        }
        return true;
      } catch {
        toolbar.setMessage('Could not copy share link.', 'error');
        return false;
      }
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

  // Haunted Start Card on clean new launch; skipped automatically when opening a share link.
  if (initial.source === 'new' && initial.reason === 'empty') {
    const startOverlay = createStartOverlay({
      onPlayDemo: () => {
        runLoadDemo();
      },
      onStartBlank: () => {
        void unlockAndPreload();
        dismissHint();
        updateEmptyHint();
      },
    });
    toolbar.getOverlayElement().appendChild(startOverlay.element);
  } else {
    if (initial.source === 'new' && initial.reason !== undefined && initial.reason !== 'empty') {
      toolbar.setMessage(
        `Share link not loaded (${initial.reason}); started a new altar.`,
        'error',
      );
    }
    toolbar.setHint(AUDIO_HINT);
    document.addEventListener(
      'pointerdown',
      () => {
        void unlockAndPreload();
        dismissHint();
      },
      { once: true },
    );
  }

  const toast = container.querySelector<HTMLElement>('.tp-toast');

  let lastFrame: number | null = null;
  let elapsedSec = 0;
  let lastPhase = 0;
  let lastSeenSteps = stepsTaken;
  const frame = (now: number): void => {
    const dt = lastFrame === null ? 0 : Math.min((now - lastFrame) / 1000, MAX_FRAME_DT);
    lastFrame = now;
    elapsedSec += dt;

    const phase = getBeatPhase();
    const waitingForStep = phase < lastPhase && stepsTaken === lastSeenSteps;
    creatures.interpolate(waitingForStep ? 1 : phase, reducedMotion.matches);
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
