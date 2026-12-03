// Gates the step function so a paused pad does not advance. The scheduler has no pause API,
// so startApp installs `stepFn` once and flips the flag with `setPaused`.
// Pure: no DOM, no timers, no randomness.

import type { State, StepFunction, StepResult } from '../core/model/index.js';

export interface PausableStep {
  /** Same function reference for the whole lifetime; behavior follows the paused flag. */
  readonly stepFn: StepFunction;
  setPaused(paused: boolean): void;
  isPaused(): boolean;
}

/**
 * Wrap `step` so that, while paused, `stepFn(s)` returns `{ state: s, notes: [] }` (the same
 * state reference, a fresh empty notes array) without calling `step`. While running, `stepFn(s)`
 * returns `step(s)`. Starts running (not paused).
 */
export function createPausableStep(step: StepFunction): PausableStep {
  let paused = false;
  const stepFn = (state: State): StepResult => (paused ? { state, notes: [] } : step(state));
  return {
    stepFn,
    setPaused: (next: boolean): void => {
      paused = next;
    },
    isPaused: (): boolean => paused,
  };
}
