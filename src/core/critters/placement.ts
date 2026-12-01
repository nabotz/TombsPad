// Pure placement and removal logic for critters
// All functions return new states, no mutation

import type { Critter, CritterType, Direction, GameState, PlacementResult, Position } from './types.js';
import { allocateCritterId } from './types.js';

/**
 * Place a new critter on the grid
 * 
 * @param state Current game state
 * @param type Critter type to place
 * @param position Grid position
 * @param direction Initial direction
 * @returns PlacementResult with new state
 */
export function placeCritter(
  state: GameState,
  type: CritterType,
  position: Position,
  direction: Direction
): PlacementResult {
  // Validate position is within bounds
  if (
    position.x < 0 || position.x >= state.grid.width ||
    position.y < 0 || position.y >= state.grid.height
  ) {
    return {
      success: false,
      state,
      error: `Position (${position.x}, ${position.y}) is out of bounds`,
    };
  }

  // Allocate new critter ID
  const { id, state: stateWithId } = allocateCritterId(state);

  // Create new critter
  const newCritter: Critter = {
    id,
    type,
    position,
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
export function removeCritter(
  state: GameState,
  position: Position
): PlacementResult {
  // Find first critter at this position
  const index = state.critters.findIndex(
    c => c.position.x === position.x && c.position.y === position.y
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
      critters: [
        ...state.critters.slice(0, index),
        ...state.critters.slice(index + 1),
      ],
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
export function removeCritterById(
  state: GameState,
  critterId: number
): PlacementResult {
  const index = state.critters.findIndex(c => c.id === critterId);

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
      critters: [
        ...state.critters.slice(0, index),
        ...state.critters.slice(index + 1),
      ],
    },
  };
}

