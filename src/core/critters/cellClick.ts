// Pure dispatch from a Cell_Clicked_Event to the placement functions.
// No DOM, no Three.js, no randomness, no clock: callable from UI handlers and tests alike.

import type { CritterType, Direction, Position, State } from '../model/types.js';
import { placeCritter, removeCritter, type PlacementResult } from './placement.js';

/** What a click does while the critter tool is active. */
export type CritterToolMode = 'add' | 'remove';

/** The critter type and starting direction used in 'add' mode. */
export interface CritterSelection {
  readonly type: CritterType;
  readonly direction: Direction;
}

/**
 * Apply one cell click to the state.
 *
 * - 'add': `placeCritter(state, position, selection.type, selection.direction)`
 * - 'remove': `removeCritter(state, position)` (the selection is ignored)
 *
 * Any other mode (possible from untyped UI code) fails with `Invalid mode: <value>` and returns
 * the input state object unchanged.
 */
export function applyCellClick(
  state: State,
  position: Position,
  mode: CritterToolMode,
  selection: CritterSelection,
): PlacementResult {
  switch (mode) {
    case 'add':
      return placeCritter(state, position, selection.type, selection.direction);
    case 'remove':
      return removeCritter(state, position);
    default:
      return { success: false, state, error: `Invalid mode: ${String(mode as unknown)}` };
  }
}
