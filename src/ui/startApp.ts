// App wiring for TombsPad (Part B): canvas, toolbar, start screen, critters, lighting, bloom,
// particles, the note flash, the board decoration, the beat scheduler, and the playback controls
// (pause, tempo, scale, share).
//
// One clock, one state. The scheduler (src/audio/scheduler.ts) is the only step loop: it calls
// the step function installed with setStepFn() once per beat on the audio clock and keeps its own
// gameState. `state` below is a mirror of that gameState. Every edit (paint, erase, undo, critter
// tool, tempo, scale) updates the mirror and pushes it to the scheduler with setGameState(); every
// step updates the mirror inside the wrapper. JS is single-threaded, so the mirror is always the
// latest state.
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
import { createBoardDecor } from '../render/effects/boardDecor.js';
import { createNoteFlash } from '../render/effects/noteFlash.js';
import { bindCritterTool } from './critterTool.js';
import { resolveInitialState } from './initialState.js';
import { createPausableStep } from './pausableStep.js';
import { isScaleId, normalizeTempo } from './playbackSettings.js';
import { buildShareUrl } from './shareUrl.js';
import { mountStartScreen } from './startScreen.js';
import { mountToolbar } from './toolbar.js';
import type { ToolbarPlayback } from './toolbar.js';

/**
 * Largest effect time step per frame (particles, critter pulses, note flashes), so a background
 * tab does not jump them.
 */
const MAX_FRAME_DT = 0.05;

/** Keys whose keydown is not a user activation (MDN, User activation), so cannot resume audio. */
const NON_ACTIVATING_KEYS: ReadonlySet<string> = new Set([
  'Escape',
  'CapsLock',
  'NumLock',
  'ScrollLock',
  'PrintScreen',
]);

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
  // Cell flash layer: one InstancedMesh over the cells, off the raycast path. startApp has no
  // teardown (the page lives until it is closed or reloaded), so flash.dispose() is never called.
  const flash = createNoteFlash(scene, {
    width: state.grid.width,
    height: state.grid.height,
  });
  // Graveyard decoration around the board (frame, ground, tombstones, fog), off the raycast
  // path. Same as the flash: startApp has no teardown, so decor.dispose() is never called.
  const decor = createBoardDecor(scene, {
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
  // Show the margin decoration that fits inside the camera rect Canvas has just refitted. One
  // frustum object, refilled on every resize.
  const frustum = {
    left: camera.left,
    right: camera.right,
    top: camera.top,
    bottom: camera.bottom,
  };
  const applyDecorLayout = (): void => {
    frustum.left = camera.left;
    frustum.right = camera.right;
    frustum.top = camera.top;
    frustum.bottom = camera.bottom;
    decor.layout(frustum);
  };
  // Canvas's first resize ran inside initCanvas, so read the current sizes from the renderer and
  // the camera.
  applyParticleScale();
  applyDecorLayout();
  canvas.onResize = (w, h) => {
    bloom.setSize(w, h);
    applyParticleScale();
    applyDecorLayout();
  };

  // The scheduler keeps calling this one wrapper; pausing only changes what pausable.stepFn does.
  const pausable = createPausableStep(step);

  // Visual lead of one beat. A step moves a critter onto a cell, and its note sounds (scheduler),
  // flashes and pulses (step wrapper below) at that beat boundary. So during the beat before it,
  // the model travels from its cell in `state` to its cell in step(state), and the frame loop's
  // interpolate(phase) lands it there exactly at the boundary. step() is pure, so this preview is
  // what the scheduler's next step returns unless an edit lands first, and every edit calls this
  // again (mid-beat that recomputes the same targets, so nothing jumps). The preview is only read
  // for positions: it is never pushed to the scheduler and its notes are never fired. While
  // paused, critters stand on their state cells, where their last note played.
  const showCritters = (): void => {
    creatures.update(state, pausable.isPaused() ? undefined : step(state).state);
  };

  canvas.onGridChange = (grid) => {
    state = { ...state, grid };
    setGameState(state);
    showCritters();
  };

  const critterTool = bindCritterTool(canvas, {
    getState: () => state,
    setState: (next) => {
      state = next;
      setGameState(state);
      // A critter placed mid-beat starts travelling at once, so it appears part of the way
      // toward its next cell.
      showCritters();
      toolbar.setMessage(null);
    },
    isActive: () => canvas.getActiveTool() === 'critter',
    onError: (message) => toolbar.setMessage(message),
  });

  // Counts the beats whose real step ran, so the frame loop can tell whether the current beat's
  // step (and so its new targets) has arrived. Paused beats are not counted: they set no targets.
  let stepsTaken = 0;
  setStepFn((s) => {
    const result = pausable.stepFn(s);
    // Paused: result is { state: s, notes: [] } and s is already the mirror. Nothing moved, so
    // there is nothing to mirror, update or burst.
    if (pausable.isPaused()) return result;
    stepsTaken += 1;
    state = result.state;
    // Not paused, so this is update(state, step(state).state): each critter now stands on the
    // cell it just reached (its current position) and heads for the next one. update() sets
    // both ends, so no interpolate(1) is needed first to bring current up to the old target.
    showCritters();
    for (const note of result.notes) {
      creatures.triggerNoteEffect(note);
      flash.trigger(note);
    }
    return result;
  });

  // Load the starting state. restoreState fires onGridChange, which keeps `state` (critters
  // included, since `state` is already the initial state), pushes it to the scheduler and shows
  // the critters; the two calls after it repeat that in case it did not fire.
  canvas.restoreState({ grid: state.grid });
  setGameState(state);
  showCritters();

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
      // Pause: update(state), so critters snap back to their state cell, where their last note
      // played (a small snap back if paused mid-beat), and the frame loop holds them there.
      // Removing a critter by clicking then matches what is on screen. Resume:
      // update(state, step(state).state), so they set off toward their next cell again.
      showCritters();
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
  // drop, such as a slower tempo) until stepsTaken changes, hold at 1: the cell the critter has
  // just reached, where the pending step will play its note. (After a slower tempo mid-beat the
  // hold shows that cell early and waits there for the note.) While paused, hold at 1 on every
  // frame; update(state) has set target = current = the state cell, so that is where they rest.
  // Before audio starts getBeatPhase() is 0, so critters show their state cells.
  //
  // The hold flag is cleared while paused and on the first frame after resuming. Paused beats
  // still wrap the phase but are not counted in stepsTaken, so a flag set then would survive the
  // resume and park each critter on its next cell (target 1 is now one beat ahead) for up to a
  // beat before its note.
  let lastFrame: number | null = null;
  let lastPhase = 0;
  let lastSeenSteps = stepsTaken;
  let lastPaused = pausable.isPaused();
  let holding = false;
  const frame = (now: number): void => {
    const dt = lastFrame === null ? 0 : (now - lastFrame) / 1000;
    lastFrame = now;
    const phase = getBeatPhase();
    const paused = pausable.isPaused();
    if (paused || lastPaused || stepsTaken !== lastSeenSteps) holding = false;
    else if (phase < lastPhase) holding = true;
    lastPhase = phase;
    lastSeenSteps = stepsTaken;
    lastPaused = paused;
    creatures.interpolate(paused || holding ? 1 : phase);
    // After interpolate: a model's animate() writes its own emissive there, and the pulse must
    // overwrite it. Runs paused or not, so effects in flight finish fading. Both ignore dt <= 0,
    // which the first frame passes.
    const clampedDt = Math.min(dt, MAX_FRAME_DT);
    creatures.updateEffects(clampedDt);
    flash.update(clampedDt);
    bloom.render();
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
