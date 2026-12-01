// Property-based tests for moveCritter
// TEMP generators until core-model's arbitraries.ts lands

import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { moveCritter } from '../../../src/core/critters/move.js';
import type { Critter, Grid } from '../../../src/core/critters/types.js';

// TEMP: Local arbitrary generators
// Will be replaced by core-model's arbitraries.ts after merge

const arbDirection = fc.constantFrom('up' as const, 'down' as const, 'left' as const, 'right' as const);

const arbCritterType = fc.constantFrom('ghost' as const, 'pumpkin' as const, 'bat' as const, 'spider' as const);

const arbGrid = fc.record({
  width: fc.integer({ min: 1, max: 20 }),
  height: fc.integer({ min: 1, max: 20 }),
}).chain(({ width, height }) => ({
  width: fc.constant(width),
  height: fc.constant(height),
  cells: fc.constant(
    Array.from({ length: width * height }, () => ({ colorIndex: null as number | null }))
  ),
})).map(({ width, height, cells }) => ({ width, height, cells }));

const arbCritter = fc.tuple(arbGrid, arbCritterType, arbDirection).chain(([grid, type, direction]) =>
  fc.record({
    id: fc.integer({ min: 0, max: 1000 }),
    type: fc.constant(type),
    position: fc.record({
      x: fc.integer({ min: 0, max: grid.width - 1 }),
      y: fc.integer({ min: 0, max: grid.height - 1 }),
    }),
    direction: fc.constant(direction),
  })
);

describe('moveCritter properties', () => {
  it('Property: moveCritter never produces a position outside the grid', () => {
    fc.assert(
      fc.property(arbGrid, arbCritter, (grid, critter) => {
        const move = moveCritter(critter, grid);
        
        // Position must be in bounds
        expect(move.position.x).toBeGreaterThanOrEqual(0);
        expect(move.position.x).toBeLessThan(grid.width);
        expect(move.position.y).toBeGreaterThanOrEqual(0);
        expect(move.position.y).toBeLessThan(grid.height);
      }),
      { numRuns: 100 }
    );
  });

  it('Property: same critter and grid always give the same CritterMove (determinism)', () => {
    fc.assert(
      fc.property(arbGrid, arbCritter, (grid, critter) => {
        const move1 = moveCritter(critter, grid);
        const move2 = moveCritter(critter, grid);
        
        // Multiple calls with same input produce identical output
        expect(move1.position).toEqual(move2.position);
        expect(move1.direction).toEqual(move2.direction);
        expect(move1.counters).toEqual(move2.counters);
      }),
      { numRuns: 100 }
    );
  });
});

