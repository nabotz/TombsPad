// Property-based tests for placeCritter and removeCritter, on the shared core-model arbitraries.

import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { placeCritter, removeCritter } from '../../../src/core/critters/placement.js';
import { MAX_CRITTERS } from '../../../src/core/model/constants.js';
import type { Critter, Direction, Position, State } from '../../../src/core/model/types.js';
import { critterTypeArb, directionArb, positionArb, stateArb } from '../model/arbitraries.js';

const NUM_RUNS = 200;

function at(critters: ReadonlyArray<Critter>, p: Position): Critter[] {
  return critters.filter((c) => c.position.x === p.x && c.position.y === p.y);
}

/** A state with at least one critter, and the position of one of its critters. */
const occupiedArb: fc.Arbitrary<{ state: State; position: Position }> = stateArb({
  minCritters: 1,
}).chain((state) =>
  fc
    .nat({ max: state.critters.length - 1 })
    .map((i) => ({ state, position: { ...state.critters[i].position } })),
);

/** A position outside the grid on one side of one axis, with integer coordinates. */
function outOfBoundsArb(state: State): fc.Arbitrary<Position> {
  const { width, height } = state.grid;
  return fc
    .tuple(fc.constantFrom('x', 'y'), fc.boolean(), fc.nat({ max: 20 }), positionArb(state.grid))
    .map(([axis, low, k, p]): Position => {
      if (axis === 'x') {
        return { x: low ? -1 - k : width + k, y: p.y };
      }
      return { x: p.x, y: low ? -1 - k : height + k };
    });
}

/** A position inside the grid except that one coordinate is not an integer. */
function nonIntegerArb(state: State): fc.Arbitrary<Position> {
  const bad = fc.oneof(
    fc.double({ min: 0.001, max: 0.999, noNaN: true }),
    fc.constantFrom(Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY),
  );
  return fc
    .tuple(fc.constantFrom('x', 'y'), bad, positionArb(state.grid))
    .map(([axis, v, p]): Position => {
      const coord = (c: number): number => (Number.isFinite(v) ? c + v : v);
      return axis === 'x' ? { x: coord(p.x), y: p.y } : { x: p.x, y: coord(p.y) };
    });
}

/** Strings that are never one of the four directions, plus a few non-string values. */
const invalidDirectionArb: fc.Arbitrary<unknown> = fc.oneof(
  fc.string().map((s) => `not-${s}`),
  fc.constantFrom('', 'UP', 'Left', 'north', 'up-left', ' up', undefined, null, 0),
);

interface InvalidInput {
  readonly state: State;
  readonly position: Position;
  readonly direction: unknown;
}

const invalidInputArb: fc.Arbitrary<InvalidInput> = stateArb().chain((state) =>
  fc
    .oneof(
      fc.tuple(outOfBoundsArb(state), directionArb()),
      fc.tuple(nonIntegerArb(state), directionArb()),
      fc.tuple(positionArb(state.grid), invalidDirectionArb),
    )
    .map(([position, direction]): InvalidInput => ({ state, position, direction })),
);

describe('placement properties', () => {
  // **Validates: Requirements 3.2, 3.3**
  it('Feature: critters, Property 4: Placement Adds Critter with ID', () => {
    fc.assert(
      fc.property(
        stateArb().chain((state) =>
          fc.tuple(fc.constant(state), positionArb(state.grid), critterTypeArb(), directionArb()),
        ),
        ([state, position, type, direction]) => {
          const result = placeCritter(state, position, type, direction);

          if (state.critters.length >= MAX_CRITTERS) {
            expect(result.success).toBe(false);
            expect(result.state).toBe(state);
            return;
          }

          expect(result.success).toBe(true);
          expect(result.critterId).toBe(state.nextCritterId);
          expect(result.state.nextCritterId).toBe(state.nextCritterId + 1);
          expect(result.state.critters).toHaveLength(state.critters.length + 1);
          expect(result.state.critters.slice(0, -1)).toStrictEqual(state.critters);
          expect(result.state.critters.at(-1)).toStrictEqual({
            id: state.nextCritterId,
            type,
            position: { x: position.x, y: position.y },
            direction,
          });
        },
      ),
      { numRuns: NUM_RUNS },
    );
  });

  // **Validates: Requirements 3.4**
  it('Feature: critters, Property 5: Placement Allows Stacking', () => {
    fc.assert(
      fc.property(
        occupiedArb.chain((o) => fc.tuple(fc.constant(o), critterTypeArb(), directionArb())),
        ([{ state, position }, type, direction]) => {
          const before = at(state.critters, position);
          const result = placeCritter(state, position, type, direction);

          expect(result.success).toBe(true);
          const after = at(result.state.critters, position);
          expect(after).toHaveLength(before.length + 1);
          // Every critter that was on the cell is still there, unchanged.
          expect(after.slice(0, before.length)).toStrictEqual(before);
          expect(after.at(-1)?.id).toBe(result.critterId);
        },
      ),
      { numRuns: NUM_RUNS },
    );
  });

  // **Validates: Requirements 3.5**
  it('Feature: critters, Property 6: Removal Deletes First Critter', () => {
    fc.assert(
      fc.property(occupiedArb, ({ state, position }) => {
        const index = state.critters.findIndex(
          (c) => c.position.x === position.x && c.position.y === position.y,
        );
        const expected = state.critters.filter((_, i) => i !== index);

        const result = removeCritter(state, position);

        expect(result.success).toBe(true);
        expect(result.state.critters).toStrictEqual(expected);
        expect(at(result.state.critters, position)).toHaveLength(
          at(state.critters, position).length - 1,
        );
        expect(result.state.nextCritterId).toBe(state.nextCritterId);
      }),
      { numRuns: NUM_RUNS },
    );
  });

  // **Validates: Requirements 3.6, 3.7**
  it('Feature: critters, Property 7: Invalid Input Rejection', () => {
    fc.assert(
      fc.property(invalidInputArb, critterTypeArb(), ({ state, position, direction }, type) => {
        const before = structuredClone(state);
        const result = placeCritter(state, position, type, direction as Direction);

        expect(result.success).toBe(false);
        expect(result.state).toBe(state);
        expect(state).toStrictEqual(before);
      }),
      { numRuns: NUM_RUNS },
    );
  });
});
