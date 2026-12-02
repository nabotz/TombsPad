import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { moveCritter } from '../../../src/core/critters/move';
import { MAX_CRITTERS, createStep, isValidState, step } from '../../../src/core/model/index';
import type { State } from '../../../src/core/model/index';
import { stateArb } from './arbitraries';

/** Grid side from 1 to 4, so 64 critters crowd the grid and many face out of it. */
function smallSideArb(): fc.Arbitrary<number> {
  return fc.integer({ min: 1, max: 4 });
}

/**
 * Valid States from stateArb in three shapes:
 * - stateArb() with its defaults: 1 to 16 per side, 0 to 8 critters.
 * - MAX_CRITTERS critters on a grid of 1 to 4 per side, so critters overlap, bounce, and turn
 *   in place on sides of 1.
 * - 1 to MAX_CRITTERS critters on a default-sized grid.
 * cellArb leaves about 1 cell in 6 empty, so most cells are colored and most critters land on
 * a colored cell, which keeps the notes non-trivial.
 */
function statesArb(): fc.Arbitrary<State> {
  return fc.oneof(
    { arbitrary: stateArb(), weight: 2 },
    {
      arbitrary: fc
        .tuple(smallSideArb(), smallSideArb())
        .chain(([width, height]) =>
          stateArb({ width, height, minCritters: MAX_CRITTERS, maxCritters: MAX_CRITTERS }),
        ),
      weight: 1,
    },
    { arbitrary: stateArb({ minCritters: 1, maxCritters: MAX_CRITTERS }), weight: 1 },
  );
}

describe('defaultStep properties', () => {
  // **Validates: Requirements 6.4**
  //
  // The default movement rule in defaultStep.ts is now moveCritter from
  // src/core/critters/move.ts, so this property compares step(s) against
  // createStep(moveCritter)(s). Requirement 6.4 and Property 12 in the core-model spec still
  // name the stub, which was the default before the swap.
  it('Feature: core-model, Property 12: step setara createStep(moveCritter)', () => {
    const numRuns = 200;
    const moveCritterStep = createStep(moveCritter);
    let withCrittersRuns = 0;
    let withNotesRuns = 0;
    let fullStateRuns = 0;

    fc.assert(
      fc.property(statesArb(), (s) => {
        expect(isValidState(s)).toBe(true);

        const expected = moveCritterStep(s);
        expect(step(s)).toStrictEqual(expected);

        if (s.critters.length > 0) {
          withCrittersRuns += 1;
        }
        if (s.critters.length === MAX_CRITTERS) {
          fullStateRuns += 1;
        }
        if (expected.notes.length > 0) {
          withNotesRuns += 1;
        }
      }),
      { numRuns },
    );

    expect(withCrittersRuns).toBeGreaterThan(0);
    expect(withNotesRuns).toBeGreaterThan(0);
    expect(fullStateRuns).toBeGreaterThan(0);
  });
});
