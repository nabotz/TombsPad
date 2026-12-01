import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { isValidState } from '../../../src/core/model/index';
import { stateArb } from './arbitraries';

// Mostly the default stateArb (with stretch fields), sometimes one without them, so plain
// States are covered as well.
const validStates = fc.oneof(
  { arbitrary: stateArb(), weight: 3 },
  { arbitrary: stateArb({ stretchFields: false }), weight: 1 },
);

describe('State JSON round-trip', () => {
  // **Validates: Requirements 1.10**
  it('Feature: core-model, Property 1: Round-trip JSON untuk State valid', () => {
    fc.assert(
      fc.property(validStates, (s) => {
        const copy: unknown = JSON.parse(JSON.stringify(s));
        // toStrictEqual tells -0 from 0 and catches keys that JSON drops or turns into null.
        expect(copy).toStrictEqual(s);
        expect(isValidState(copy)).toBe(true);
      }),
      { numRuns: 200 },
    );
  });
});
