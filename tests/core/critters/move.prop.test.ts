// Property-based tests for moveCritter
// TEMP generators until core-model's arbitraries.ts lands

import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { moveCritter } from '../../../src/core/critters/move.js';
import type { Critter, Grid } from '../../../src/core/critters/types.js';

const arbDirection = fc.constantFrom(
  'up' as const,
  'down' as const,
  'left' as const,
  'right' as const,
);

const arbCritterType = fc.constantFrom(
  'ghost' as const,
  'pumpkin' as const,
  'bat' as const,
  'spider' as const,
);

// TEMP: match the cell shape to the Cell type in types.ts
const arbGrid: fc.Arbitrary<Grid> = fc
  .record({
    width: fc.integer({ min: 1, max: 20 }),
    height: fc.integer({ min: 1, max: 20 }),
  })
  .map(({ width, height }) => ({
    width,
    height,
    cells: Array.from({ length: width * height }, () => ({ colorIndex: null })),
  }));

const arbCritterFor = (grid: Grid): fc.Arbitrary<Critter> =>
  fc.record({
    id: fc.integer({ min: 0, max: 1000 }),
    type: arbCritterType,
    position: fc.record({
      x: fc.integer({ min: 0, max: grid.width - 1 }),
      y: fc.integer({ min: 0, max: grid.height - 1 }),
    }),
    direction: arbDirection,
  });

// The critter is generated FOR the grid, so its start position is valid.
const arbGridAndCritter = arbGrid.chain((grid) =>
  arbCritterFor(grid).map((critter) => ({ grid, critter })),
);

describe('moveCritter properties', () => {
  it('never produces a position outside the grid', () => {
    fc.assert(
      fc.property(arbGridAndCritter, ({ grid, critter }) => {
        const move = moveCritter(critter, grid);
        expect(Number.isInteger(move.position.x)).toBe(true);
        expect(Number.isInteger(move.position.y)).toBe(true);
        expect(move.position.x).toBeGreaterThanOrEqual(0);
        expect(move.position.x).toBeLessThan(grid.width);
        expect(move.position.y).toBeGreaterThanOrEqual(0);
        expect(move.position.y).toBeLessThan(grid.height);
      }),
      { numRuns: 200 },
    );
  });

  it('is deterministic and does not mutate its inputs', () => {
    fc.assert(
      fc.property(arbGridAndCritter, ({ grid, critter }) => {
        const critterBefore = structuredClone(critter);
        const gridBefore = structuredClone(grid);
        const move1 = moveCritter(critter, grid);
        const move2 = moveCritter(critter, grid);
        expect(move1).toEqual(move2);
        expect(critter).toEqual(critterBefore);
        expect(grid).toEqual(gridBefore);
      }),
      { numRuns: 200 },
    );
  });

  it('moves at most one cell per beat', () => {
    fc.assert(
      fc.property(arbGridAndCritter, ({ grid, critter }) => {
        const move = moveCritter(critter, grid);
        const distance =
          Math.abs(move.position.x - critter.position.x) +
          Math.abs(move.position.y - critter.position.y);
        expect(distance).toBeLessThanOrEqual(1);
      }),
      { numRuns: 200 },
    );
  });
});
