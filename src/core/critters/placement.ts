// Pure placement and removal logic for critters
// All functions return new states, no mutation

import type { Critter, CritterType, Direction, Position, State } from '../model/types.js';
import { allocateCritterId } from '../model/ids.js';
import { MAX_CRITTERS } from '../model/constants.js';

/**
 * Result of placement logic
 */
export interface PlacementResult {
  readonly success: boolean;
  readonly state: State;
  readonly critterId?: number;
  readonly error?: string;
}

/**
 * Validate that a position is within grid bounds and uses integer coordinates
 *
 * @param position Grid position to validate
 * @param gridSize Grid dimensions
 * @returns True if position is valid
 */
export function isValidPlacement(
  position: Position,
  gridSize: { readonly width: number; readonly height: number },
): boolean {
  return (
    Number.isInteger(position.x) &&
    Number.isInteger(position.y) &&
    position.x >= 0 &&
    position.x < gridSize.width &&
    position.y >= 0 &&
    position.y < gridSize.height
  );
}

/**
 * Validate that a value is a valid Direction
 *
 * @param direction Value to check
 * @returns True if direction is one of the four valid directions
 */
export function isValidDirection(direction: unknown): direction is Direction {
  return (
    direction === 'up' || direction === 'down' || direction === 'left' || direction === 'right'
  );
}

/**
 * The four critter types core-model accepts, as a Record so adding a type to the shared
 * `CritterType` union turns this into a compile error instead of a silent divergence.
 */
const CRITTER_TYPES: Readonly<Record<CritterType, true>> = {
  ghost: true,
  pumpkin: true,
  bat: true,
  spider: true,
};

/**
 * Validate that a value is a known critter type at runtime.
 *
 * The TypeScript union only protects typed callers, but `placeCritter` also receives values from
 * the UI and from decoded share links, so the State must never hold a type that
 * `isValidState` rejects.
 */
export function isValidCritterType(value: unknown): value is CritterType {
  return typeof value === 'string' && Object.hasOwn(CRITTER_TYPES, value);
}

/**
 * Place a new critter on the grid
 *
 * @param state Current game state
 * @param position Grid position
 * @param type Critter type to place
 * @param direction Initial direction
 * @returns PlacementResult with new state
 */
export function placeCritter(
  state: State,
  position: Position,
  type: CritterType,
  direction: Direction,
): PlacementResult {
  // Validate direction first
  if (!isValidDirection(direction)) {
    return {
      success: false,
      state,
      error: `Invalid direction: ${String(direction)}`,
    };
  }

  // Reject unknown critter types: isValidState would reject the State afterwards, and the
  // share encoder would only fail much later, when the user clicks Share.
  if (!isValidCritterType(type)) {
    return {
      success: false,
      state,
      error: `Invalid critter type: ${String(type)}`,
    };
  }

  // Validate position is within bounds and uses integers
  if (!isValidPlacement(position, state.grid)) {
    return {
      success: false,
      state,
      error: `Position (${position.x}, ${position.y}) is out of bounds`,
    };
  }

  // Check maximum critters limit
  if (state.critters.length >= MAX_CRITTERS) {
    return {
      success: false,
      state,
      error: `Maximum critters reached (${MAX_CRITTERS})`,
    };
  }

  // Allocate new critter ID
  const { id, state: stateWithId } = allocateCritterId(state);

  // Create new critter. Position is copied so the State never shares an object with the caller,
  // matching how step() copies position and counters.
  const newCritter: Critter = {
    id,
    type,
    position: { x: position.x, y: position.y },
    direction,
  };

  // Return new state with critter added (stacking allowed)
  return {
    success: true,
    state: {
      ...stateWithId,
      critters: [...stateWithId.critters, newCritter],
    },
    critterId: id,
  };
}

/**
 * Remove critter at a specific position
 * Removes the first critter found at that position
 *
 * @param state Current game state
 * @param position Grid position
 * @returns PlacementResult with new state
 */
export function removeCritter(state: State, position: Position): PlacementResult {
  // Find first critter at this position
  const index = state.critters.findIndex(
    (c) => c.position.x === position.x && c.position.y === position.y,
  );

  if (index === -1) {
    return {
      success: false,
      state,
      error: `No critter at position (${position.x}, ${position.y})`,
    };
  }

  // Return new state with critter removed
  return {
    success: true,
    state: {
      ...state,
      critters: [...state.critters.slice(0, index), ...state.critters.slice(index + 1)],
    },
  };
}

/**
 * Remove critter by ID
 *
 * @param state Current game state
 * @param critterId Critter ID to remove
 * @returns PlacementResult with new state
 */
export function removeCritterById(state: State, critterId: number): PlacementResult {
  const index = state.critters.findIndex((c) => c.id === critterId);

  if (index === -1) {
    return {
      success: false,
      state,
      error: `No critter with ID ${critterId}`,
    };
  }

  return {
    success: true,
    state: {
      ...state,
      critters: [...state.critters.slice(0, index), ...state.critters.slice(index + 1)],
    },
  };
}
