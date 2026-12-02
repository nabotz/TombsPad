/**
 * scheduler.ts
 * Calls step() once per beat using the AudioContext clock.
 */
import { getAudioContext, triggerNote } from './AudioEngine';
import { step, createInitialState } from '../core/model';
import type { State, StepFunction } from '../core/model';

export { type State };

let lastBeatTime = 0;
let stepFn: StepFunction = step;
let gameState: State = createInitialState();
const muteMap = new Map<string, boolean>();

export function setStepFn(fn: StepFunction): void {
  stepFn = fn;
}
export function setGameState(state: State): void {
  gameState = state;
}

export function nextBeatTime(currentTime: number, bpmVal: number, lastBeat: number): number {
  const beatDuration = 60 / bpmVal;
  const beatsElapsed = Math.floor((currentTime - lastBeat) / beatDuration);
  return lastBeat + (beatsElapsed + 1) * beatDuration;
}

setInterval(() => {
  const audioCtx = getAudioContext();
  if (audioCtx === null) return;
  const beatDuration = 60 / gameState.tempo;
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
  const audioCtx = getAudioContext();
  if (audioCtx === null) return 0;
  const beatDuration = 60 / gameState.tempo;
  return ((audioCtx.currentTime - lastBeatTime) % beatDuration) / beatDuration;
}
