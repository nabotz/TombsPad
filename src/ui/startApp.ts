// App wiring for TombsPad (Part B): canvas, toolbar, start screen, critters, lighting, bloom,
// particles, the beat scheduler, and the playback controls (pause, tempo, scale, share, examples).
//
// One clock, one state. The scheduler (src/audio/scheduler.ts) is the only step loop: it calls
// the step function installed with setStepFn() once per beat on the audio clock and keeps its own
// gameState. `state` below is a mirror of that gameState. Every edit (paint, erase, undo, critter
// tool, tempo, scale, example) updates the mirror and pushes it to the scheduler with
// setGameState(); every step updates the mirror inside the wrapper. JS is single-threaded, so the
// mirror is always the latest state.
//
// The scheduler runs on the AudioContext clock, so critters only start moving once audio has
// started: by the start screen's Start, a later key press, or the first pointerdown (main.ts).
// Pause gates the installed step function, because the scheduler has no pause API: its clock keeps
// running and every beat gets the same state back with no notes.

import * as THREE from 'three';
import { initCanvas } from '../render/scene/Canvas';
import { getBeatPhase, setGameState, setStepFn } from '../audio/scheduler';
import { startAudio } from '../audio/AudioEngine';
import { step } from '../core/model/index.js';
import type { State } from '../core/model/index.js';
import { CreatureRenderer } from '../render/creatures/CreatureRenderer.js';
import { setupLighting } from '../render/effects/lighting.js';
import { setupBloom } from '../render/effects/bloom.js';
import { createCatchUpGuard } from './catchUpGuard.js';
import { bindCritterTool } from './critterTool.js';
import { getExamplePaintings } from './examplePaintings.js';
import { resolveInitialState } from './initialState.js';
import { createPausableStep } from './pausableStep.js';
import { isScaleId, normalizeTempo } from './playbackSettings.js';
import { buildShareUrl } from './shareUrl.js';
import { mountStartScreen } from './startScreen.js';
import { mountToolbar } from './toolbar.js';
import type { ToolbarPlayback } from './toolbar.js';

/** Largest particle time step per frame, so a background tab does not jump particles. */
const MAX_FRAME_DT = 0.05;

/** Keys whose keydown is not a user activation (MDN, User activation), so cannot resume audio. */
const NON_ACTIVATING_KEYS: ReadonlySet<string> = new Set([
  'Escape',
  'CapsLock',
  'NumLock',
  'ScrollLock',
  'PrintScreen',
]);

/** Asked before an example replaces a pad that has painted cells or critters. */
const REPLACE_PAD_QUESTION = 'Replace the current pad with this example?';

/** True when `state` has no painted cell and no critter, so loading over it loses nothing. */
function isEmptyPad(state: State): boolean {
  return state.critters.length === 0 && state.grid.cells.every((cell) => cell.colorIndex === null);
}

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

  // The scheduler keeps calling this one wrapper; pausing only changes what pausable.stepFn does.
  const pausable = createPausableStep(step);

  // After the main thread was blocked (window.confirm in the example picker, a background tab
  // coming back), the scheduler runs every missed beat in one tick: a burst of notes and critters
  // jumping several cells. Steps closer together than half a beat are those catch-up beats. A
  // normal beat is at least 200 ms (300 BPM), well above the 100 ms gap, so playback keeps them.
  const catchUpGuard = createCatchUpGuard(() => (60 / state.tempo) * 1000 * 0.5);

  // Counts the beats whose real step ran, so the frame loop can tell whether the current beat's
  // step (and so its new targets) has arrived. Paused and dropped beats are not counted: they set
  // no targets.
  let stepsTaken = 0;
  setStepFn((s) => {
    // Dropped catch-up beat: s is both the scheduler's gameState and the mirror, so returning it
    // keeps them in sync. stepsTaken stays put, so the frame loop holds critters on their target.
    if (!catchUpGuard.shouldStep(performance.now())) return { state: s, notes: [] };
    const result = pausable.stepFn(s);
    // Paused: result is { state: s, notes: [] } and s is already the mirror. Nothing moved, so
    // there is nothing to mirror, snap, update or burst.
    if (pausable.isPaused()) return result;
    stepsTaken += 1;
    state = result.state;
    // CreatureRenderer.interpolate only copies target to current at exactly 1.0; without this
    // the critters would slide from stale positions.
    creatures.interpolate(1);
    creatures.update(state);
    for (const note of result.notes) creatures.triggerNoteEffect(note);
    return result;
  });

  // Applies a whole new State: the starting state below and an example preset, so a preset loads
  // exactly the way a share link does. restoreState clears Canvas's undo stack and fires
  // onGridChange, which keeps `state` (critters included, since `state` is already `next`) and
  // pushes it to the scheduler. The paused flag lives in `pausable` and is left as it is.
  const loadState = (next: State): void => {
    state = next;
    canvas.restoreState({ grid: state.grid });
    setGameState(state);
    // CreatureRenderer keys meshes by critter id and keeps an existing mesh (its model and its
    // current cell) when an id comes back. Preset ids start at 0 like any pad's, so drop every
    // mesh first and let update() build each critter at its own cell. Nothing to drop at startup.
    creatures.update({ ...state, critters: [] });
    creatures.update(state);
  };
  loadState(state);

  const examples = getExamplePaintings();

  // Share fallback: the clipboard API is missing outside a secure context and can also refuse
  // (permission denied). Either way the link goes into a selectable field above the status line.
  const showCopyField = (url: string): void => {
    toolbar.setCopyField(url);
    toolbar.setMessage('Copy the link above');
  };
  const copyShareUrl = (url: string): void => {
    // Typed as always present, but undefined outside a secure context.
    const clipboard = navigator.clipboard as Clipboard | undefined;
    if (!clipboard || typeof clipboard.writeText !== 'function') {
      showCopyField(url);
      return;
    }
    // Called synchronously in the Share click, so the write runs within the user gesture.
    clipboard.writeText(url).then(
      () => {
        toolbar.setCopyField(null);
        toolbar.setMessage('Link copied');
      },
      () => showCopyField(url),
    );
  };

  // The toolbar re-reads every value through the getters after a change, so the validation here
  // decides what the controls show. Tempo and scale keep the rest of `state` and the paused flag.
  const playback: ToolbarPlayback = {
    isPaused: () => pausable.isPaused(),
    setPaused: (paused) => {
      pausable.setPaused(paused);
      // Snap once to the target cell so critters rest there instead of mid-slide; the frame loop
      // then holds at 1 for as long as the pad stays paused.
      if (paused) creatures.interpolate(1);
    },
    getTempo: () => state.tempo,
    setTempo: (rawValue) => {
      const tempo = normalizeTempo(rawValue);
      if (tempo === null) return; // not a finite number: keep the current tempo
      state = { ...state, tempo };
      setGameState(state);
    },
    getScale: () => state.scaleId,
    setScale: (rawValue) => {
      if (!isScaleId(rawValue)) return; // not one of SCALE_IDS: keep the current scale
      state = { ...state, scaleId: rawValue };
      setGameState(state);
    },
    share: () => {
      let url: string;
      try {
        url = buildShareUrl(window.location.href, state);
      } catch {
        // encodeState throws a RangeError on an invalid State. The mirror is built only from
        // valid edits, so this is not expected; report it rather than throw from a click.
        toolbar.setCopyField(null);
        toolbar.setMessage('Could not build a share link');
        return;
      }
      // replaceState does not fire hashchange, so this does not trigger the reload below.
      history.replaceState(null, '', url);
      copyShareUrl(url);
    },
    examples: examples.map((example) => example.name),
    loadExample: (index) => {
      if (!Number.isInteger(index) || index < 0 || index >= examples.length) return;
      const example = examples[index];
      // Loading discards the current pad, and Canvas's undo cannot bring it back.
      if (!isEmptyPad(state) && !window.confirm(REPLACE_PAD_QUESTION)) return;
      // No page reload: that would bring back the start screen and need another audio gesture.
      loadState(example.state);
      toolbar.syncPlayback(); // the preset's tempo and scale
      toolbar.setCopyField(null);
      toolbar.setMessage(`Loaded example: ${example.name}`);
      // Put the preset in the hash, so Share and a page refresh keep it. replaceState does not
      // fire hashchange, so this does not trigger the reload below.
      let url: string;
      try {
        url = buildShareUrl(window.location.href, state);
      } catch {
        return; // not expected for a preset; keep the old hash rather than fail the load
      }
      history.replaceState(null, '', url);
    },
  };

  toolbar.connect(canvas, critterTool, playback);
  if (initial.source === 'new' && initial.reason !== undefined && initial.reason !== 'empty') {
    toolbar.setMessage(`Share link not loaded (${initial.reason}); started a new pad.`);
  }

  // Starting with Escape is not a user activation, so it can leave the AudioContext suspended.
  // The next activating key press resumes it, as main.ts's first pointerdown does for a click.
  // Registered from onStart, so a key pressed while the start screen is up cannot start sound.
  const resumeAudioOnKey = (event: KeyboardEvent): void => {
    if (NON_ACTIVATING_KEYS.has(event.key)) return;
    document.removeEventListener('keydown', resumeAudioOnKey);
    void startAudio(); // idempotent: a no-op when audio is already running
  };

  // The start screen is the prompt that starts sound. It covers the toolbar and the canvas, and
  // calls onStart synchronously inside the Start click or keydown, so startAudio() runs within
  // the user gesture.
  mountStartScreen(document.body, {
    onStart: () => {
      void startAudio();
      document.addEventListener('keydown', resumeAudioOnKey);
      toolbar.focusFirstControl();
    },
  });

  // A share link pasted into the address bar of an open tab only changes the hash; reload so
  // resolveInitialState reads it.
  window.addEventListener('hashchange', () => location.reload());

  // The scheduler steps from a 16 ms timer, so a frame can land after a beat boundary but before
  // that beat's step has run. The phase has already wrapped to ~0 while current/target are still
  // the previous beat's, which would slide critters back a cell. From the wrap (or any other phase
  // drop, such as a slower tempo) until stepsTaken changes, hold at 1 (the target cell). While
  // paused, hold at 1 on every frame.
  let lastFrame: number | null = null;
  let lastPhase = 0;
  let lastSeenSteps = stepsTaken;
  let holding = false;
  const frame = (now: number): void => {
    const dt = lastFrame === null ? 0 : (now - lastFrame) / 1000;
    lastFrame = now;
    const phase = getBeatPhase();
    if (stepsTaken !== lastSeenSteps) holding = false;
    else if (phase < lastPhase) holding = true;
    lastPhase = phase;
    lastSeenSteps = stepsTaken;
    creatures.interpolate(pausable.isPaused() || holding ? 1 : phase);
    creatures.updateParticles(Math.min(dt, MAX_FRAME_DT));
    bloom.render();
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
