/**
 * scheduler.ts
 * Calls step() once per beat using the AudioContext clock, with DAW transport controls
 * (play/pause) and per-cell mute.
 */
import { getAudioContext, triggerNote } from './AudioEngine';
import { step, createInitialState } from '../core/model';
import type { State, StepFunction } from '../core/model';

export { type State };

let lastBeatTime = 0;
let beatInitialized = false;
let playing = true;
let pausedPhase = 0;
let stepFn: StepFunction = step;
let gameState: State = createInitialState();
const muteMap = new Map<string, boolean>();

export function setStepFn(fn: StepFunction): void {
  stepFn = fn;
}

export function setGameState(state: State): void {
  gameState = state;
}

export function isPlaying(): boolean {
  return playing;
}

export function play(): void {
  if (playing) return;
  playing = true;
  const audioCtx = getAudioContext();
  if (audioCtx !== null) {
    const beatDuration = 60 / Math.max(20, gameState.tempo);
    lastBeatTime = audioCtx.currentTime - pausedPhase * beatDuration;
    beatInitialized = true;
  }
}

export function pause(): void {
  if (!playing) return;
  pausedPhase = getBeatPhase();
  playing = false;
}

export function setPlaying(nextPlaying: boolean): boolean {
  if (nextPlaying) {
    play();
  } else {
    pause();
  }
  return playing;
}

export function nextBeatTime(currentTime: number, bpmVal: number, lastBeat: number): number {
  const beatDuration = 60 / bpmVal;
  const beatsElapsed = Math.floor((currentTime - lastBeat) / beatDuration);
  return lastBeat + (beatsElapsed + 1) * beatDuration;
}

setInterval(() => {
  if (!playing) return;
  const audioCtx = getAudioContext();
  if (audioCtx === null || audioCtx.state === 'suspended') return;

  const beatDuration = 60 / Math.max(20, gameState.tempo);
  // Snap cleanly on first activation or after long background tab suspension so we never burst-fire.
  if (!beatInitialized || audioCtx.currentTime - lastBeatTime > beatDuration * 2) {
    lastBeatTime = audioCtx.currentTime - beatDuration;
    beatInitialized = true;
  }

  while (lastBeatTime + beatDuration <= audioCtx.currentTime) {
    lastBeatTime += beatDuration;
    const result = stepFn(gameState);
    gameState = result.state;
    for (const note of result.notes) {
      if (muteMap.get(`${note.x},${note.y}`) === true) continue;
      triggerNote(note, result.state.scaleId, lastBeatTime);
    }
  }
}, 16);

export function muteCell(cellId: string): void {
  muteMap.set(cellId, true);
}
export function unmuteCell(cellId: string): void {
  muteMap.delete(cellId);
}
export function isCellMuted(cellId: string): boolean {
  return muteMap.get(cellId) === true;
}

export function getBeatPhase(): number {
  if (!playing) return pausedPhase;
  const audioCtx = getAudioContext();
  if (audioCtx === null || !beatInitialized) return 0;
  const beatDuration = 60 / Math.max(20, gameState.tempo);
  const raw = (audioCtx.currentTime - lastBeatTime) / beatDuration;
  return Math.max(0, Math.min(0.9999, raw - Math.floor(Math.max(0, raw))));
}
