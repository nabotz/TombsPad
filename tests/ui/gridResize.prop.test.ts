// Property test for the Grid_Module (design.md "Correctness Properties", Property 7): shrinking
// the Altar and growing it back restores the Active_Field through the Stash.

import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { isValidState, MAX_CRITTERS } from '../../src/core/model/index.js';
import type { Critter, State } from '../../src/core/model/index.js';
import { EMPTY_STASH, GRID_SIZE_MAX, GRID_SIZE_MIN, resizeGrid } from '../../src/ui/gridResize.js';
import { stateArb } from '../core/model/arbitraries.js';

/** A state of size A x B and a target size a x b with a <= A, b <= B and at least one smaller. */
interface ShrinkCase {
  readonly state: State;
  readonly width: number;
  readonly height: number;
}

/** One side of the start state: 9..32, so there is always room to shrink to 8 or more. */
const sideArb = fc.integer({ min: GRID_SIZE_MIN + 1, max: GRID_SIZE_MAX });

/**
 * Shrink target for a side of length `side`: a strictly smaller side in 8..side-1 in most draws,
 * the same side otherwise, so single-axis shrinks come up too.
 */
function targetArb(side: number): fc.Arbitrary<number> {
  return fc.oneof(
    { arbitrary: fc.integer({ min: GRID_SIZE_MIN, max: side - 1 }), weight: 4 },
    { arbitrary: fc.constant(side), weight: 1 },
  );
}

const shrinkCaseArb: fc.Arbitrary<ShrinkCase> = fc
  .tuple(sideArb, sideArb)
  .chain(([w, h]) =>
    fc.record({
      state: stateArb({ width: w, height: h, maxCritters: MAX_CRITTERS }),
      width: targetArb(w),
      height: targetArb(h),
    }),
  )
  .filter(({ state, width, height }) => width < state.grid.width || height < state.grid.height);

function byId(critters: ReadonlyArray<Critter>): Critter[] {
  return [...critters].sort((a, b) => a.id - b.id);
}

function isSortedById(critters: ReadonlyArray<Critter>): boolean {
  return critters.every((c, i) => i === 0 || critters[i - 1]!.id < c.id);
}

describe('gridResize properties', () => {
  // Feature: altar-update, Property 7: Shrink then grow restores the Active_Field
  // **Validates: Requirements 7.3, 7.4**
  it('Property 7: shrink then grow restores the Active_Field', () => {
    fc.assert(
      fc.property(shrinkCaseArb, ({ state, width, height }) => {
        const { width: fullWidth, height: fullHeight } = state.grid;
        const shrunk = resizeGrid(state, EMPTY_STASH, width, height);
        expect(shrunk.state.grid.width).toBe(width);
        expect(shrunk.state.grid.height).toBe(height);
        // A result that is not a valid State would make encodeState throw on Share.
        expect(isValidState(shrunk.state)).toBe(true);

        const grown = resizeGrid(shrunk.state, shrunk.stash, fullWidth, fullHeight);
        expect(isValidState(grown.state)).toBe(true);
        const restored = grown.state;

        // Every cell is back at its original coordinates.
        expect(restored.grid).toEqual(state.grid);
        // Every critter is back, unchanged, at its original cell. resizeGrid re-slots restored
        // critters by id, so the order is only guaranteed when the original order was by id.
        expect(byId(restored.critters)).toEqual(byId(state.critters));
        if (isSortedById(state.critters)) {
          expect(restored.critters).toEqual(state.critters);
        }
        // The carried fields are unchanged, so the whole Active_Field matches.
        expect({ ...restored, critters: byId(restored.critters) }).toEqual({
          ...state,
          critters: byId(state.critters),
        });
      }),
      { numRuns: 100 },
    );
  });
});
