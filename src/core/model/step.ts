// The step engine: moves every critter one cell with a movement rule and collects the notes.
// The default `step` export lives in defaultStep.ts, the only model file that picks a rule.

import { cellAt } from './grid';
import type { Critter, MovementRule, NoteEvent, State, StepFunction, StepResult } from './types';

/**
 * Advances every critter one cell with `rule` and returns the next State and the notes.
 *
 * - With no critters, returns the input State and no notes without calling `rule`.
 * - Calls `rule(critter, state.grid)` exactly once per critter, in list order.
 * - The next critter takes `id` and `type` from the input critter and `position`, `direction`,
 *   and `counters` from the move. `counters` is left out when the move has no `counters` or it
 *   is undefined. Position and counters are copied, so the next State never shares an object
 *   with the rule's return value. No other field from the move is carried over.
 * - A critter adds a note when its new position is in bounds and the cell there in the input
 *   grid is colored. Positions that are not in bounds (negative, fractional, NaN, Infinity)
 *   add no note and do not throw, because cellAt checks isInBounds first.
 * - The next State keeps every field of the input except `critters`. `grid` is the same object.
 *
 * Errors thrown by `rule` reach the caller unchanged. The input is only read, never changed,
 * so a throw leaves it as it was.
 */
export function stepWith(rule: MovementRule, state: State): StepResult {
  if (state.critters.length === 0) {
    return { state, notes: [] };
  }

  const grid = state.grid;
  const critters: Critter[] = [];
  const notes: NoteEvent[] = [];

  for (const critter of state.critters) {
    const move = rule(critter, grid);
    const { x, y } = move.position;
    const counters = move.counters;
    const base: Critter = {
      id: critter.id,
      type: critter.type,
      position: { x, y },
      direction: move.direction,
    };
    critters.push(counters === undefined ? base : { ...base, counters: { ...counters } });

    const cell = cellAt(grid, x, y);
    if (cell !== undefined) {
      const colorIndex = cell.colorIndex;
      if (colorIndex !== null) {
        notes.push({ critterId: critter.id, critterType: critter.type, x, y, colorIndex });
      }
    }
  }

  const next: State = {
    version: state.version,
    grid,
    critters,
    scaleId: state.scaleId,
    tempo: state.tempo,
    seed: state.seed,
    nextCritterId: state.nextCritterId,
  };
  return { state: next, notes };
}

/**
 * Returns a StepFunction that uses `rule` as its only movement rule. `rule` is not called here;
 * it is called only when the returned function runs.
 */
export function createStep(rule: MovementRule): StepFunction {
  return (state) => stepWith(rule, state);
}
