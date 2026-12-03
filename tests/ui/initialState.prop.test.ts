// Property test for link load at custom grid sizes (design.md "Correctness Properties",
// Property 9): a state at any 8-32 size survives encodeState and decodeState, and its share hash
// opens through resolveInitialState as a link to the same state.

import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { State } from '../../src/core/model/index.js';
import { decodeState, encodeState } from '../../src/core/share/index.js';
import { GRID_SIZE_MAX, GRID_SIZE_MIN } from '../../src/ui/gridResize.js';
import { resolveInitialState } from '../../src/ui/initialState.js';
import { stateArb } from '../core/model/arbitraries.js';

/** Iterations for Property 9; the spec asks for at least 100. */
const PROPERTY_9_RUNS = 100;

/** A valid State whose width and height are each drawn from GRID_SIZE_MIN..GRID_SIZE_MAX. */
const customGridStateArb: fc.Arbitrary<State> = fc
  .tuple(
    fc.integer({ min: GRID_SIZE_MIN, max: GRID_SIZE_MAX }),
    fc.integer({ min: GRID_SIZE_MIN, max: GRID_SIZE_MAX }),
  )
  .chain(([width, height]) => stateArb({ width, height }));

describe('resolveInitialState properties', () => {
  // Feature: altar-update, Property 9: Share round-trips custom grids
  // **Validates: Requirements 9.1, 9.2**
  it('Feature: altar-update, Property 9: Share round-trips custom grids', () => {
    let runs = 0;
    fc.assert(
      fc.property(customGridStateArb, (state) => {
        runs += 1;
        const encoded = encodeState(state);

        // Requirement 9.1: the link keeps the grid size and everything in the Active_Field.
        expect(decodeState(encoded)).toEqual({ ok: true, state });

        // Requirement 9.2: an 8-32 link opens as that state, not as a new 16x16 pad.
        const resolved = resolveInitialState(`#${encoded}`);
        expect(resolved.source).toBe('link');
        expect(resolved.reason).toBeUndefined();
        expect(resolved.state).toEqual(state);
      }),
      { numRuns: PROPERTY_9_RUNS },
    );
    expect(runs).toBeGreaterThanOrEqual(PROPERTY_9_RUNS);
  });
});
