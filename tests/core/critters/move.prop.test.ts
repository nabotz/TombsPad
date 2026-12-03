// Property-based tests for moveCritter, on the shared core-model arbitraries.

import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { moveCritter } from '../../../src/core/critters/move.js';
import { createStep } from '../../../src/core/model/step.js';
import type { Critter, Grid } from '../../../src/core/model/types.js';
import { critterArb, gridArb, stateArb } from '../model/arbitraries.js';

const NUM_RUNS = 200;

interface CritterOnGrid {
  readonly grid: Grid;
  readonly critter: Critter;
}

/**
 * A grid from gridArb (sides 1 to 16, with specials) and a critter from critterArb inside it
 * (edge coordinates favored, about 1 in 3 with counters).
 */
const critterOnGridArb: fc.Arbitrary<CritterOnGrid> = gridArb().chain((grid) =>
  critterArb(grid).map((critter): CritterOnGrid => ({ grid, critter })),
);

describe('moveCritter properties', () => {
  // **Validates: Requirements 1.5, 2.1**
  it('Feature: critters, Property 1: Grid Bounds Invariant', () => {
    fc.assert(
      fc.property(critterOnGridArb, ({ grid, critter }) => {
        const move = moveCritter(critter, grid);
        expect(Number.isInteger(move.position.x)).toBe(true);
        expect(Number.isInteger(move.position.y)).toBe(true);
        expect(move.position.x).toBeGreaterThanOrEqual(0);
        expect(move.position.x).toBeLessThan(grid.width);
        expect(move.position.y).toBeGreaterThanOrEqual(0);
        expect(move.position.y).toBeLessThan(grid.height);
      }),
      { numRuns: NUM_RUNS },
    );
  });

  // **Validates: Requirements 1.3**
  it('Feature: critters, Property 2: Deterministic Movement', () => {
    const step = createStep(moveCritter);
    fc.assert(
      fc.property(stateArb(), (state) => {
        const before = structuredClone(state);

        // The full beat through the step engine: same next State and same notes, in order.
        const first = step(state);
        const second = step(state);
        expect(second).toStrictEqual(first);

        // The rule itself, per critter: the same CritterMove every time.
        for (const critter of state.critters) {
          expect(moveCritter(critter, state.grid)).toStrictEqual(moveCritter(critter, state.grid));
        }

        expect(state).toStrictEqual(before);
      }),
      { numRuns: NUM_RUNS },
    );
  });

  // Not a numbered design property: a distance-only check implied by 1.1, 2.1 and 2.4.
  // **Validates: Requirements 1.1, 2.1, 2.4**
  it('Feature: critters, moves at most one cell per beat', () => {
    fc.assert(
      fc.property(critterOnGridArb, ({ grid, critter }) => {
        const move = moveCritter(critter, grid);
        const distance =
          Math.abs(move.position.x - critter.position.x) +
          Math.abs(move.position.y - critter.position.y);
        expect(distance).toBeLessThanOrEqual(1);
      }),
      { numRuns: NUM_RUNS },
    );
  });
});
