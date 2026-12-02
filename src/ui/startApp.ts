// App wiring for TombsPad: canvas, toolbar, DAW transport & mixer, critters, lighting, bloom,
// particles, and the beat scheduler.
//
// One clock, one state. The scheduler (src/audio/scheduler.ts) is the only step loop: it calls
// the step function installed with setStepFn() once per beat on the audio clock and keeps its own
// gameState. `state` below is a mirror of that gameState. Every edit (paint, erase, undo, critter
// tool, BPM, scale, demo) updates the mirror and pushes it to the scheduler with setGameState().

import * as THREE from 'three';
import { initCanvas } from '../render/scene/Canvas';
import { getMasterVolume, setMasterVolume, startAudio } from '../audio/AudioEngine';
import { getBeatPhase, isPlaying, setGameState, setPlaying, setStepFn } from '../audio/scheduler';
import { step, TEMPO_MAX, TEMPO_MIN } from '../core/model/index.js';
import type { State } from '../core/model/index.js';
import { encodeState } from '../core/share/index.js';
import { CreatureRenderer } from '../render/creatures/CreatureRenderer.js';
import { setupLighting } from '../render/effects/lighting.js';
import { setupBloom } from '../render/effects/bloom.js';
import { bindCritterTool } from './critterTool.js';
import { createDemoState } from './demoPattern.js';
import { resolveInitialState } from './initialState.js';
import { mountToolbar } from './toolbar.js';

/** Largest particle time step per frame, so a background tab does not jump particles. */
const MAX_FRAME_DT = 0.05;

const AUDIO_HINT =
  'Click anywhere to start sound. Use Demo to hear the 4-channel Halloween groove.';

/** Start TombsPad inside `container` (#app). */
export function startApp(container: HTMLElement): void {
  // The toolbar + DAW mixer go in first so #app already has its final size when Canvas measures it.
  const toolbar = mountToolbar(container);
  const canvas = initCanvas(container);
  const { scene, camera, renderer } = canvas.getSceneHandles();

  setupLighting(scene);
  const bloom = setupBloom(renderer, scene, camera);
  canvas.setRenderOverride(() => bloom.render());

  const initial = resolveInitialState(window.location.hash);
  let state: State = initial.state;

  const creatures = new CreatureRenderer(scene, {
    width: state.grid.width,
    height: state.grid.height,
  });

  // Particle point size in drawing-buffer pixels per world unit. Covers the pixel ratio and the
  // frustum that Canvas refits on resize.
  const bufferSize = new THREE.Vector2();
  const applyParticleScale = (): void => {
    renderer.getDrawingBufferSize(bufferSize);
    creatures.setParticlePixelsPerUnit(bufferSize.y / (camera.top - camera.bottom));
  };
  applyParticleScale();
  canvas.onResize = (w, h) => {
    bloom.setSize(w, h);
    applyParticleScale();
  };

  canvas.onGridChange = (grid) => {
    state = { ...state, grid };
    setGameState(state);
  };

  const critterTool = bindCritterTool(canvas, {
    getState: () => state,
    setState: (next) => {
      state = next;
      setGameState(state);
      creatures.update(state);
      toolbar.setMessage(null);
    },
    isActive: () => canvas.getActiveTool() === 'critter',
    onError: (message) => toolbar.setMessage(message),
  });

  let stepsTaken = 0;
  setStepFn((s) => {
    stepsTaken += 1;
    const result = step(s);
    state = result.state;
    creatures.interpolate(1);
    creatures.update(state);
    for (const note of result.notes) creatures.triggerNoteEffect(note);
    return result;
  });

  // Load the starting state. restoreState fires onGridChange and syncs state.grid to scheduler.
  canvas.restoreState({ grid: state.grid });
  setGameState(state);
  creatures.update(state);

  const dismissHint = (): void => toolbar.setHint(null);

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
      void startAudio();
      dismissHint();
      setPlaying(nextPlaying);
    },
    getMasterVolume: () => getMasterVolume(),
    setMasterVolume: (volume) => setMasterVolume(volume),
    loadDemo: () => {
      void startAudio();
      dismissHint();
      const demo = createDemoState();
      state = demo;
      canvas.restoreState({ grid: demo.grid });
      setGameState(state);
      creatures.update(state);
      setPlaying(true);
      toolbar.syncDawControls();
      toolbar.setMessage('Loaded 4-channel Halloween demo groove (116 BPM · Harmonic Minor).');
    },
    copyShareLink: async () => {
      try {
        const hash = `#${encodeState(state)}`;
        window.history.replaceState(null, '', hash);
        const fullUrl = window.location.href;
        if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
          await navigator.clipboard.writeText(fullUrl);
          toolbar.setMessage('Share link copied to clipboard.');
        } else {
          toolbar.setMessage('Updated URL hash with share link.');
        }
        return true;
      } catch {
        toolbar.setMessage('Could not copy share link.');
        return false;
      }
    },
    onAudition: dismissHint,
  });

  if (initial.source === 'new' && initial.reason !== undefined && initial.reason !== 'empty') {
    toolbar.setMessage(`Share link not loaded (${initial.reason}); started a new pad.`);
  }
  toolbar.setHint(AUDIO_HINT);
  document.addEventListener('pointerdown', dismissHint, { once: true });

  let lastFrame: number | null = null;
  let lastPhase = 0;
  let lastSeenSteps = stepsTaken;
  const frame = (now: number): void => {
    const dt = lastFrame === null ? 0 : (now - lastFrame) / 1000;
    lastFrame = now;
    const phase = getBeatPhase();
    const waitingForStep = phase < lastPhase && stepsTaken === lastSeenSteps;
    creatures.interpolate(waitingForStep ? 1 : phase);
    lastPhase = phase;
    lastSeenSteps = stepsTaken;
    creatures.updateParticles(Math.min(dt, MAX_FRAME_DT));
    bloom.render();
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
