// App wiring for TombsPad (Part B): canvas, toolbar, critters, lighting, bloom, particles and
// the beat scheduler.
//
// One clock, one state. The scheduler (src/audio/scheduler.ts) is the only step loop: it calls
// the step function installed with setStepFn() once per beat on the audio clock and keeps its own
// gameState. `state` below is a mirror of that gameState. Every edit (paint, erase, undo, critter
// tool) updates the mirror and pushes it to the scheduler with setGameState(); every step updates
// the mirror inside the wrapper. JS is single-threaded, so the mirror is always the latest state.
//
// The scheduler runs on the AudioContext clock, so critters only start moving after the first
// pointerdown has started audio (see main.ts).

import * as THREE from 'three';
import { initCanvas } from '../render/scene/Canvas';
import { getBeatPhase, setGameState, setStepFn } from '../audio/scheduler';
import { step } from '../core/model/index.js';
import type { State } from '../core/model/index.js';
import { CreatureRenderer } from '../render/creatures/CreatureRenderer.js';
import { setupLighting } from '../render/effects/lighting.js';
import { setupBloom } from '../render/effects/bloom.js';
import { bindCritterTool } from './critterTool.js';
import { resolveInitialState } from './initialState.js';
import { mountToolbar } from './toolbar.js';

/** Largest particle time step per frame, so a background tab does not jump particles. */
const MAX_FRAME_DT = 0.05;

const AUDIO_HINT = 'Click anywhere to start sound. Critters move on the beat once sound is on.';

/** Start TombsPad inside `container` (#app). */
export function startApp(container: HTMLElement): void {
  // The toolbar goes in first so #app already has its final size when Canvas measures it.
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
  // Canvas's first resize ran inside initCanvas, so read the current sizes from the renderer.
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

  // Counts steps run by the scheduler, so the frame loop can tell whether a beat's step has run.
  let stepsTaken = 0;
  setStepFn((s) => {
    stepsTaken += 1;
    const result = step(s);
    state = result.state;
    // CreatureRenderer.interpolate only copies target to current at exactly 1.0; without this
    // the critters would slide from stale positions.
    creatures.interpolate(1);
    creatures.update(state);
    for (const note of result.notes) creatures.triggerNoteEffect(note);
    return result;
  });

  // Load the starting state. restoreState fires onGridChange, which keeps `state` (critters
  // included, since `state` is already the initial state) and pushes it to the scheduler.
  canvas.restoreState({ grid: state.grid });
  setGameState(state);
  creatures.update(state);

  toolbar.connect(canvas, critterTool);
  if (initial.source === 'new' && initial.reason !== undefined && initial.reason !== 'empty') {
    toolbar.setMessage(`Share link not loaded (${initial.reason}); started a new pad.`);
  }
  toolbar.setHint(AUDIO_HINT);
  document.addEventListener('pointerdown', () => toolbar.setHint(null), { once: true });

  let lastFrame: number | null = null;
  let lastPhase = 0;
  let lastSeenSteps = stepsTaken;
  const frame = (now: number): void => {
    const dt = lastFrame === null ? 0 : (now - lastFrame) / 1000;
    lastFrame = now;
    // The scheduler steps from a 16 ms timer, so a frame can land after a beat boundary but
    // before that beat's step has run. The phase has already wrapped to ~0 while current/target
    // are still the previous beat's, which would snap critters back a cell for one frame. Until
    // the step runs, hold at 1 (the target cell).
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
