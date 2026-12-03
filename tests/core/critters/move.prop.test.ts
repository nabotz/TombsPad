// Property-based tests for moveCritter, on the shared core-model arbitraries.

import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { moveCritter } from '../../../src/core/critters/move.js';
import { createStep } from '../../../src/core/model/step.js';
import type { Critter, Direction, Grid, Position } from '../../../src/core/model/types.js';
import { critterArb, directionArb, gridArb, stateArb } from '../model/arbitraries.js';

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

const REVERSED: Readonly<Record<Direction, Direction>> = {
  up: 'down',
  down: 'up',
  left: 'right',
  right: 'left',
};

/**
 * A critter on the edge it faces, built directly rather than filtered: pick the outward
 * direction, then pin the matching coordinate to that edge (0 or size - 1) and draw the other
 * one freely. Grids with a 1-cell width or height are mixed in so that case comes up often.
 */
const critterAtEdgeArb: fc.Arbitrary<CritterOnGrid> = fc
  .oneof(gridArb(), gridArb({ width: 1 }), gridArb({ height: 1 }))
  .chain((grid) =>
    fc.tuple(critterArb(grid), directionArb()).map(([base, direction]): CritterOnGrid => {
      const { x, y } = base.position;
      const position: Position =
        direction === 'left'
          ? { x: 0, y }
          : direction === 'right'
            ? { x: grid.width - 1, y }
            : direction === 'up'
              ? { x, y: 0 }
              : { x, y: grid.height - 1 };
      return { grid, critter: { ...base, position, direction } };
    }),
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

  // **Validates: Requirements 2.1, 2.2, 2.3, 2.5**
  it('Feature: critters, Property 3: Boundary Direction Reversal and Bounce-Back', () => {
    fc.assert(
      fc.property(critterAtEdgeArb, ({ grid, critter }) => {
        const move = moveCritter(critter, grid);
        const { x, y } = critter.position;
        const horizontal = critter.direction === 'left' || critter.direction === 'right';
        const axisSize = horizontal ? grid.width : grid.height;
        // One cell back means one cell in the reversed direction; a 1-cell axis has no room.
        const back = axisSize === 1 ? 0 : 1;
        const expected: Position =
          critter.direction === 'left'
            ? { x: x + back, y }
            : critter.direction === 'right'
              ? { x: x - back, y }
              : critter.direction === 'up'
                ? { x, y: y + back }
                : { x, y: y - back };

        expect(move.direction).toBe(REVERSED[critter.direction]);
        expect(move.position).toStrictEqual(expected);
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
