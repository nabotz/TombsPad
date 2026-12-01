// Unit tests for placement logic
// Tests critter placement, removal, stacking, and validation

import { describe, it, expect } from 'vitest';
import {
  placeCritter,
  removeCritter,
  removeCritterById,
  isValidPlacement,
  isValidDirection,
} from '../../../src/core/critters/placement.js';
import type { State } from '../../../src/core/model/types.js';
import { MAX_CRITTERS } from '../../../src/core/model/constants.js';
import { isValidState } from '../../../src/core/model/validate.js';

// Helper to create a minimal test state
function createTestState(width: number = 5, height: number = 5, nextCritterId: number = 1): State {
  return {
    version: 1,
    seed: 0,
    grid: {
      width,
      height,
      cells: Array.from({ length: width * height }, () => ({ colorIndex: null })),
    },
    critters: [],
    nextCritterId,
    scaleId: 'pentatonic_minor',
    tempo: 120,
  };
}

describe('isValidPlacement', () => {
  it('accepts integer coordinates within bounds', () => {
    const gridSize = { width: 5, height: 5 };
    expect(isValidPlacement({ x: 0, y: 0 }, gridSize)).toBe(true);
    expect(isValidPlacement({ x: 2, y: 3 }, gridSize)).toBe(true);
    expect(isValidPlacement({ x: 4, y: 4 }, gridSize)).toBe(true);
  });

  it('rejects negative coordinates', () => {
    const gridSize = { width: 5, height: 5 };
    expect(isValidPlacement({ x: -1, y: 2 }, gridSize)).toBe(false);
    expect(isValidPlacement({ x: 2, y: -1 }, gridSize)).toBe(false);
  });

  it('rejects coordinates at or beyond grid bounds', () => {
    const gridSize = { width: 5, height: 5 };
    expect(isValidPlacement({ x: 5, y: 2 }, gridSize)).toBe(false);
    expect(isValidPlacement({ x: 2, y: 5 }, gridSize)).toBe(false);
    expect(isValidPlacement({ x: 10, y: 10 }, gridSize)).toBe(false);
  });

  it('rejects fractional coordinates', () => {
    const gridSize = { width: 5, height: 5 };
    expect(isValidPlacement({ x: 1.5, y: 2 }, gridSize)).toBe(false);
    expect(isValidPlacement({ x: 2, y: 2.7 }, gridSize)).toBe(false);
  });

  it('rejects NaN coordinates', () => {
    const gridSize = { width: 5, height: 5 };
    expect(isValidPlacement({ x: NaN, y: 2 }, gridSize)).toBe(false);
    expect(isValidPlacement({ x: 2, y: NaN }, gridSize)).toBe(false);
  });

  it('rejects Infinity coordinates', () => {
    const gridSize = { width: 5, height: 5 };
    expect(isValidPlacement({ x: Infinity, y: 2 }, gridSize)).toBe(false);
    expect(isValidPlacement({ x: 2, y: Infinity }, gridSize)).toBe(false);
    expect(isValidPlacement({ x: -Infinity, y: 2 }, gridSize)).toBe(false);
  });
});

describe('isValidDirection', () => {
  it('accepts the four valid directions', () => {
    expect(isValidDirection('up')).toBe(true);
    expect(isValidDirection('down')).toBe(true);
    expect(isValidDirection('left')).toBe(true);
    expect(isValidDirection('right')).toBe(true);
  });

  it('rejects invalid strings', () => {
    expect(isValidDirection('north')).toBe(false);
    expect(isValidDirection('Up')).toBe(false);
    expect(isValidDirection('')).toBe(false);
  });

  it('rejects non-string values', () => {
    expect(isValidDirection(42)).toBe(false);
    expect(isValidDirection(null)).toBe(false);
    expect(isValidDirection(undefined)).toBe(false);
    expect(isValidDirection({})).toBe(false);
  });
});

describe('placeCritter', () => {
  describe('successful placement', () => {
    it('adds critter to empty cell with ID from counter', () => {
      const state = createTestState(5, 5, 10);
      const result = placeCritter(state, { x: 2, y: 3 }, 'ghost', 'up');

      expect(result.success).toBe(true);
      expect(result.critterId).toBe(10);
      expect(result.state.critters).toHaveLength(1);
      expect(result.state.critters[0]).toEqual({
        id: 10,
        type: 'ghost',
        position: { x: 2, y: 3 },
        direction: 'up',
      });
      expect(result.state.nextCritterId).toBe(11);
    });

    it('copies the position instead of keeping the caller object', () => {
      const state = createTestState();
      const position = { x: 2, y: 3 };
      const result = placeCritter(state, position, 'ghost', 'up');

      expect(result.success).toBe(true);
      expect(result.state.critters[0].position).toEqual({ x: 2, y: 3 });
      expect(result.state.critters[0].position).not.toBe(position);

      // A UI that reuses one position object must not be able to mutate the State.
      position.x = 0;
      expect(result.state.critters[0].position).toEqual({ x: 2, y: 3 });
    });

    it('allows stacking on occupied cell', () => {
      let state = createTestState(5, 5, 1);

      // Place first critter
      const result1 = placeCritter(state, { x: 2, y: 2 }, 'pumpkin', 'left');
      expect(result1.success).toBe(true);
      state = result1.state;

      // Place second critter at same position
      const result2 = placeCritter(state, { x: 2, y: 2 }, 'bat', 'right');
      expect(result2.success).toBe(true);
      expect(result2.state.critters).toHaveLength(2);
      expect(result2.state.critters[0].position).toEqual({ x: 2, y: 2 });
      expect(result2.state.critters[1].position).toEqual({ x: 2, y: 2 });
    });

    it('increments counter on each placement', () => {
      const state = createTestState(5, 5, 1);

      const result1 = placeCritter(state, { x: 0, y: 0 }, 'ghost', 'up');
      expect(result1.critterId).toBe(1);
      expect(result1.state.nextCritterId).toBe(2);

      const result2 = placeCritter(result1.state, { x: 1, y: 1 }, 'bat', 'down');
      expect(result2.critterId).toBe(2);
      expect(result2.state.nextCritterId).toBe(3);
    });
  });

  describe('validation errors', () => {
    it('rejects invalid direction', () => {
      const state = createTestState();
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const result = placeCritter(state, { x: 2, y: 2 }, 'ghost', 'forward' as any);

      expect(result.success).toBe(false);
      expect(result.error).toContain('Invalid direction');
      expect(result.error).toContain('forward');
      expect(result.state).toBe(state); // State unchanged
    });

    it('rejects an unknown critter type', () => {
      const state = createTestState();
      // The type can also arrive from a decoded share link, so it is checked at runtime.
      const result = placeCritter(state, { x: 2, y: 2 }, 'werewolf' as never, 'up');

      expect(result.success).toBe(false);
      expect(result.error).toContain('Invalid critter type');
      expect(result.error).toContain('werewolf');
      expect(result.state).toBe(state); // State unchanged
      expect(isValidState(state)).toBe(true);
    });

    it('rejects out-of-bounds position (negative)', () => {
      const state = createTestState();
      const result = placeCritter(state, { x: -1, y: 2 }, 'ghost', 'up');

      expect(result.success).toBe(false);
      expect(result.error).toContain('out of bounds');
      expect(result.error).toContain('-1');
      expect(result.state).toBe(state);
    });

    it('rejects out-of-bounds position (beyond grid)', () => {
      const state = createTestState(5, 5);
      const result = placeCritter(state, { x: 5, y: 2 }, 'ghost', 'up');

      expect(result.success).toBe(false);
      expect(result.error).toContain('out of bounds');
      expect(result.state).toBe(state);
    });

    it('rejects fractional coordinates', () => {
      const state = createTestState();
      const result = placeCritter(state, { x: 1.5, y: 2 }, 'ghost', 'up');

      expect(result.success).toBe(false);
      expect(result.error).toContain('out of bounds');
      expect(result.state).toBe(state);
    });

    it('rejects NaN coordinates', () => {
      const state = createTestState();
      const result = placeCritter(state, { x: NaN, y: 2 }, 'ghost', 'up');

      expect(result.success).toBe(false);
      expect(result.error).toContain('out of bounds');
      expect(result.state).toBe(state);
    });

    it('rejects Infinity coordinates', () => {
      const state = createTestState();
      const result1 = placeCritter(state, { x: Infinity, y: 2 }, 'ghost', 'up');
      const result2 = placeCritter(state, { x: 2, y: -Infinity }, 'ghost', 'up');

      expect(result1.success).toBe(false);
      expect(result1.state).toBe(state);
      expect(result2.success).toBe(false);
      expect(result2.state).toBe(state);
    });

    it('rejects placement when MAX_CRITTERS reached', () => {
      // Use a large grid to have enough cells for all critters
      const state = createTestState(10, 10);
      let currentState = state;

      // Fill up to MAX_CRITTERS
      for (let i = 0; i < MAX_CRITTERS; i++) {
        const result = placeCritter(
          currentState,
          { x: i % 10, y: Math.floor(i / 10) },
          'ghost',
          'up',
        );
        expect(result.success).toBe(true);
        currentState = result.state;
      }

      expect(currentState.critters).toHaveLength(MAX_CRITTERS);

      // Try to add one more
      const result = placeCritter(currentState, { x: 0, y: 0 }, 'ghost', 'up');
      expect(result.success).toBe(false);
      expect(result.error).toContain(`Maximum ${MAX_CRITTERS} critters reached`);
      expect(result.state).toBe(currentState); // State unchanged
    });
  });
});

describe('removeCritter', () => {
  it('removes single critter from cell', () => {
    let state = createTestState();
    const placeResult = placeCritter(state, { x: 2, y: 2 }, 'ghost', 'up');
    state = placeResult.state;

    const removeResult = removeCritter(state, { x: 2, y: 2 });
    expect(removeResult.success).toBe(true);
    expect(removeResult.state.critters).toHaveLength(0);
  });

  it('removes first of multiple stacked critters', () => {
    let state = createTestState();

    // Place two critters at same position
    const result1 = placeCritter(state, { x: 2, y: 2 }, 'ghost', 'up');
    state = result1.state;
    const result2 = placeCritter(state, { x: 2, y: 2 }, 'bat', 'down');
    state = result2.state;

    expect(state.critters).toHaveLength(2);
    const secondId = state.critters[1].id;

    // Remove critter at position
    const removeResult = removeCritter(state, { x: 2, y: 2 });
    expect(removeResult.success).toBe(true);
    expect(removeResult.state.critters).toHaveLength(1);
    expect(removeResult.state.critters[0].id).toBe(secondId); // First one removed
  });

  it('returns error when removing from empty cell', () => {
    const state = createTestState();
    const result = removeCritter(state, { x: 2, y: 2 });

    expect(result.success).toBe(false);
    expect(result.error).toContain('No critter at position');
    expect(result.error).toContain('2');
    expect(result.state).toBe(state); // State unchanged
  });

  it('leaves state unchanged on error', () => {
    let state = createTestState();
    const placeResult = placeCritter(state, { x: 1, y: 1 }, 'ghost', 'up');
    state = placeResult.state;

    // Try to remove from wrong position
    const removeResult = removeCritter(state, { x: 2, y: 2 });
    expect(removeResult.success).toBe(false);
    expect(removeResult.state).toBe(state);
  });
});

describe('removeCritterById', () => {
  it('removes critter by ID', () => {
    let state = createTestState();
    const result1 = placeCritter(state, { x: 1, y: 1 }, 'ghost', 'up');
    state = result1.state;
    const critterId = result1.critterId!;

    const removeResult = removeCritterById(state, critterId);
    expect(removeResult.success).toBe(true);
    expect(removeResult.state.critters).toHaveLength(0);
  });

  it('removes correct critter when multiple exist', () => {
    let state = createTestState();
    const result1 = placeCritter(state, { x: 0, y: 0 }, 'ghost', 'up');
    state = result1.state;
    const result2 = placeCritter(state, { x: 1, y: 1 }, 'bat', 'down');
    state = result2.state;
    const result3 = placeCritter(state, { x: 2, y: 2 }, 'pumpkin', 'left');
    state = result3.state;

    const idToRemove = result2.critterId!;

    const removeResult = removeCritterById(state, idToRemove);
    expect(removeResult.success).toBe(true);
    expect(removeResult.state.critters).toHaveLength(2);
    expect(removeResult.state.critters.find((c) => c.id === idToRemove)).toBeUndefined();
  });

  it('returns error for non-existent ID', () => {
    const state = createTestState();
    const result = removeCritterById(state, 999);

    expect(result.success).toBe(false);
    expect(result.error).toContain('No critter with ID');
    expect(result.error).toContain('999');
    expect(result.state).toBe(state);
  });
});
