// Property tests for allocateCritterId (Requirement 5 and Requirement 10.3).
//
// stateArb sets nextCritterId to max(ids) + 1, at most 1000. The helpers below also raise it
// up to the largest value allocateCritterId accepts, so large counters are tested too.

import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  allocateCritterId,
  GRID_MIN_SIZE,
  isInBounds,
  isValidState,
  MAX_CRITTERS,
} from '../../../src/core/model/index';
import type { Critter, CritterCounters, Position, State } from '../../../src/core/model/index';
import { critterTypeArb, directionArb, positionArb, stateArb } from './arbitraries';
import type { StateArbOptions } from './arbitraries';

const NUM_RUNS = 200;

/** Largest nextCritterId that allocateCritterId accepts: Number.MAX_SAFE_INTEGER - 1. */
const MAX_ALLOCATABLE_ID = Number.MAX_SAFE_INTEGER - 1;

/** A value within this distance of the top of its range counts as near the top. */
const NEAR_TOP_SPAN = 1000;

/**
 * Integer from `min` to `max`, for a raised nextCritterId. Half the draws come from the whole
 * range, a quarter from the NEAR_TOP_SPAN values just below `max`, and a quarter are exactly
 * `max`, so values next to the limit come up often. `min` must not be greater than `max`.
 */
function nextCritterIdArb(min: number, max: number): fc.Arbitrary<number> {
  return fc.oneof(
    { arbitrary: fc.integer({ min, max }), weight: 2 },
    { arbitrary: fc.integer({ min: Math.max(min, max - NEAR_TOP_SPAN), max }), weight: 1 },
    { arbitrary: fc.constant(max), weight: 1 },
  );
}

/**
 * Valid State that allocateCritterId accepts, with nextCritterId < Number.MAX_SAFE_INTEGER.
 * Half the draws are stateArb(options) as is, where nextCritterId is right next to the largest
 * critter id. The other half raise nextCritterId to a value from nextCritterIdArb(current,
 * MAX_ALLOCATABLE_ID). Raising keeps the State valid, because every critter id stays below
 * nextCritterId.
 */
function allocatableStateArb(options: StateArbOptions = {}): fc.Arbitrary<State> {
  return stateArb(options).chain((state) =>
    fc.oneof(
      fc.constant(state),
      nextCritterIdArb(state.nextCritterId, MAX_ALLOCATABLE_ID).map((nextCritterId): State => ({
        ...state,
        nextCritterId,
      })),
    ),
  );
}

function isNearTop(nextCritterId: number): boolean {
  return nextCritterId >= MAX_ALLOCATABLE_ID - NEAR_TOP_SPAN;
}

describe('ids properties', () => {
  // **Validates: Requirements 5.4**
  it('Feature: core-model, Property 7: Id yang dialokasikan selalu baru', () => {
    let runsWithCritters = 0;
    let runsNearTop = 0;

    fc.assert(
      fc.property(allocatableStateArb(), (state) => {
        // The generator itself must give what the property is about.
        expect(isValidState(state)).toBe(true);
        expect(state.nextCritterId).toBeLessThan(Number.MAX_SAFE_INTEGER);
        if (state.critters.length > 0) {
          runsWithCritters += 1;
        }
        if (isNearTop(state.nextCritterId)) {
          runsNearTop += 1;
        }

        const { id } = allocateCritterId(state);
        expect(state.critters.map((critter) => critter.id)).not.toContain(id);
      }),
      { numRuns: NUM_RUNS },
    );

    // Without critters, "differs from every existing id" holds for any id, so make sure the
    // runs above had critters, and that large counters were tested as well.
    expect(runsWithCritters).toBeGreaterThan(0);
    expect(runsNearTop).toBeGreaterThan(0);
  });

  // **Validates: Requirements 5.5**
  it('Feature: core-model, Property 8: Rantai alokasi menaikkan id berurutan', () => {
    const MAX_CHAIN_LENGTH = 100;
    let runsAtLimit = 0;
    let runsWithMaxLength = 0;

    // Draw n first (a quarter of the draws are exactly MAX_CHAIN_LENGTH), then raise
    // nextCritterId to a value from its current one up to Number.MAX_SAFE_INTEGER - n.
    // nextCritterIdArb makes that limit itself come up often. stateArb keeps nextCritterId far
    // below the limit, so the Math.min only keeps the range valid.
    const chainArb = fc
      .oneof(
        { arbitrary: fc.integer({ min: 1, max: MAX_CHAIN_LENGTH }), weight: 3 },
        { arbitrary: fc.constant(MAX_CHAIN_LENGTH), weight: 1 },
      )
      .chain((n) => {
        const limit = Number.MAX_SAFE_INTEGER - n;
        return stateArb().chain((state) =>
          nextCritterIdArb(Math.min(state.nextCritterId, limit), limit).map((nextCritterId) => {
            const raised: State = { ...state, nextCritterId };
            return { n, state: raised };
          }),
        );
      });

    fc.assert(
      fc.property(chainArb, ({ n, state }) => {
        // The generator itself must give what the property is about.
        const start = state.nextCritterId;
        const limit = Number.MAX_SAFE_INTEGER - n;
        expect(isValidState(state)).toBe(true);
        expect(start).toBeLessThanOrEqual(limit);
        if (start === limit) {
          runsAtLimit += 1;
        }
        if (n === MAX_CHAIN_LENGTH) {
          runsWithMaxLength += 1;
        }

        let current = state;
        for (let k = 1; k <= n; k += 1) {
          const result = allocateCritterId(current);
          expect(result.id).toBe(start + (k - 1));
          current = result.state;
        }
        expect(current.nextCritterId).toBe(start + n);
      }),
      { numRuns: NUM_RUNS },
    );

    // The chain must have started exactly at the limit, where its last call allocates
    // Number.MAX_SAFE_INTEGER - 1, and must have reached the longest length.
    expect(runsAtLimit).toBeGreaterThan(0);
    expect(runsWithMaxLength).toBeGreaterThan(0);
  });

  // **Validates: Requirements 5.6**
  it('Feature: core-model, Property 9: Menambahkan critter hasil alokasi tetap valid', () => {
    /** Most critters the input State may have, so the new critter still fits. */
    const MAX_INPUT_CRITTERS = MAX_CRITTERS - 1;
    /** Fewest critters in a crowded State. */
    const CROWDED_MIN_CRITTERS = MAX_CRITTERS - 4;
    /** Largest width and height of a crowded State, so 60 or more critters build quickly. */
    const CROWDED_GRID_MAX_SIZE = 4;
    let runsWithMaxInput = 0;
    let runsWithOverlap = 0;
    let runsAtLimit = 0;

    // Three quarters of the States have any count up to MAX_INPUT_CRITTERS. The other quarter
    // are crowded: 60 to 63 critters (exactly 63 in at least half of them) on a grid of at most
    // 4 × 4, so the new critter often brings the list to exactly MAX_CRITTERS.
    const crowdedStateArb = fc
      .tuple(
        fc.oneof(
          fc.integer({ min: CROWDED_MIN_CRITTERS, max: MAX_INPUT_CRITTERS }),
          fc.constant(MAX_INPUT_CRITTERS),
        ),
        fc.integer({ min: GRID_MIN_SIZE, max: CROWDED_GRID_MAX_SIZE }),
        fc.integer({ min: GRID_MIN_SIZE, max: CROWDED_GRID_MAX_SIZE }),
      )
      .chain(([count, width, height]) =>
        allocatableStateArb({ minCritters: count, maxCritters: count, width, height }),
      );
    const inputStateArb = fc.oneof(
      { arbitrary: allocatableStateArb({ maxCritters: MAX_INPUT_CRITTERS }), weight: 3 },
      { arbitrary: crowdedStateArb, weight: 1 },
    );

    // Counters of the new critter (Requirement 4.13), or null for none in 1 of 3 draws.
    // Each field is present in half the other draws, so `{}` comes up too. fc.nat never
    // gives -0.
    const counterArb = fc.option(fc.nat({ max: Number.MAX_SAFE_INTEGER }), {
      nil: null,
      freq: 2,
    });
    const newCountersArb = fc.option(
      fc.tuple(counterArb, counterArb).map(([slowBeatCounter, zigzagStep]): CritterCounters => ({
        ...(slowBeatCounter === null ? {} : { slowBeatCounter }),
        ...(zigzagStep === null ? {} : { zigzagStep }),
      })),
      { nil: null, freq: 3 },
    );

    // Position of the new critter: anywhere in the grid, or, in half the draws when the State
    // has critters, a copy of an existing critter's position (overlap is allowed, Requirement
    // 4.19).
    const newPositionArb = (state: State): fc.Arbitrary<Position> => {
      const anywhere = positionArb(state.grid);
      if (state.critters.length === 0) {
        return anywhere;
      }
      const shared = fc.constantFrom(
        ...state.critters.map(({ position: { x, y } }): Position => ({ x, y })),
      );
      return fc.oneof(anywhere, shared);
    };

    // The new critter's fields are drawn for the exact State, so they always fit its grid.
    // The counters key is left out, not set to undefined, when there are no counters.
    const caseArb = inputStateArb.chain((state) =>
      fc
        .tuple(critterTypeArb(), directionArb(), newPositionArb(state), newCountersArb)
        .map(([type, direction, position, counters]) => {
          const fields: Omit<Critter, 'id'> =
            counters === null
              ? { type, position, direction }
              : { type, position, direction, counters };
          return { state, fields };
        }),
    );

    fc.assert(
      fc.property(caseArb, ({ state, fields }) => {
        // The generator itself must give what the property is about.
        const { x, y } = fields.position;
        expect(isValidState(state)).toBe(true);
        expect(state.critters.length).toBeLessThan(MAX_CRITTERS);
        expect(state.nextCritterId).toBeLessThan(Number.MAX_SAFE_INTEGER);
        expect(isInBounds(state.grid, x, y)).toBe(true);
        expect(Object.is(x, -0) || Object.is(y, -0)).toBe(false);
        if (state.critters.length === MAX_INPUT_CRITTERS) {
          runsWithMaxInput += 1;
        }
        if (state.critters.some(({ position }) => position.x === x && position.y === y)) {
          runsWithOverlap += 1;
        }
        if (state.nextCritterId === MAX_ALLOCATABLE_ID) {
          runsAtLimit += 1;
        }

        const { id, state: allocated } = allocateCritterId(state);
        const critter: Critter = { id, ...fields };
        const extended: State = { ...allocated, critters: [...allocated.critters, critter] };
        expect(isValidState(extended)).toBe(true);
      }),
      { numRuns: NUM_RUNS },
    );

    // The new critter must have brought the list to exactly MAX_CRITTERS, must have shared a
    // position with an existing critter, and must have taken the last id allocateCritterId
    // gives, Number.MAX_SAFE_INTEGER - 1.
    expect(runsWithMaxInput).toBeGreaterThan(0);
    expect(runsWithOverlap).toBeGreaterThan(0);
    expect(runsAtLimit).toBeGreaterThan(0);
  });

  // **Validates: Requirements 5.1, 5.2, 5.7**
  it('Feature: core-model, Property 10: State hasil alokasi selalu valid', () => {
    /** Largest width and height of a full State, so MAX_CRITTERS critters build quickly. */
    const FULL_GRID_MAX_SIZE = 4;
    /** State fields that allocateCritterId carries over unchanged (Requirement 5.2). */
    const CARRIED_KEYS = [
      'version',
      'grid',
      'critters',
      'scaleId',
      'tempo',
      'seed',
    ] as const satisfies ReadonlyArray<keyof State>;
    /** The seven State fields (Requirement 1.2), sorted to compare with sorted Object.keys. */
    const STATE_KEYS = [...CARRIED_KEYS, 'nextCritterId'].sort();
    let runsWithMaxCritters = 0;
    let runsNearTop = 0;
    let runsAtLimit = 0;

    // Three quarters of the States have the default critter count. The other quarter are full:
    // exactly MAX_CRITTERS critters on a grid of at most 4 × 4. Both go through
    // allocatableStateArb, so half of each have a raised nextCritterId.
    const fullStateArb = fc
      .tuple(
        fc.integer({ min: GRID_MIN_SIZE, max: FULL_GRID_MAX_SIZE }),
        fc.integer({ min: GRID_MIN_SIZE, max: FULL_GRID_MAX_SIZE }),
      )
      .chain(([width, height]) =>
        allocatableStateArb({
          minCritters: MAX_CRITTERS,
          maxCritters: MAX_CRITTERS,
          width,
          height,
        }),
      );
    const inputStateArb = fc.oneof(
      { arbitrary: allocatableStateArb(), weight: 3 },
      { arbitrary: fullStateArb, weight: 1 },
    );

    fc.assert(
      fc.property(inputStateArb, (state) => {
        // The generator itself must give what the property is about.
        expect(isValidState(state)).toBe(true);
        expect(state.nextCritterId).toBeLessThan(Number.MAX_SAFE_INTEGER);
        if (state.critters.length === MAX_CRITTERS) {
          runsWithMaxCritters += 1;
        }
        if (isNearTop(state.nextCritterId)) {
          runsNearTop += 1;
        }
        if (state.nextCritterId === MAX_ALLOCATABLE_ID) {
          runsAtLimit += 1;
        }

        const result = allocateCritterId(state);

        // Requirement 5.1: exactly id and state, the id is the counter, and the State is a new
        // object whose counter moved one past the id.
        expect(Object.keys(result).sort()).toStrictEqual(['id', 'state']);
        expect(result.id).toBe(state.nextCritterId);
        expect(result.state).not.toBe(state);
        expect(result.state.nextCritterId).toBe(state.nextCritterId + 1);

        // Requirement 5.2: every other field is carried over, and no field is added.
        for (const key of CARRIED_KEYS) {
          expect(result.state[key], key).toStrictEqual(state[key]);
        }
        expect(Object.keys(result.state).sort()).toStrictEqual(STATE_KEYS);

        // Requirement 5.7: the new State is valid.
        expect(isValidState(result.state)).toBe(true);
      }),
      { numRuns: NUM_RUNS },
    );

    // Full States must have come up, as must counters near the top, including the last one
    // allocateCritterId accepts, where the new State's nextCritterId is Number.MAX_SAFE_INTEGER.
    expect(runsWithMaxCritters).toBeGreaterThan(0);
    expect(runsNearTop).toBeGreaterThan(0);
    expect(runsAtLimit).toBeGreaterThan(0);
  });

  // **Validates: Requirements 5.8**
  it('Feature: core-model, Property 11: Alokasi deterministik', () => {
    let runsWithCritters = 0;
    let runsNearTop = 0;
    let runsAtLimit = 0;
    let runsWithOtherId = 0;

    // `other` is a second State, drawn independently. Allocating from it between the two calls
    // on `state` shows that nothing from one call carries over to the next.
    fc.assert(
      fc.property(allocatableStateArb(), allocatableStateArb(), (state, other) => {
        // The generator itself must give what the property is about.
        expect(isValidState(state)).toBe(true);
        expect(state.nextCritterId).toBeLessThan(Number.MAX_SAFE_INTEGER);
        expect(isValidState(other)).toBe(true);
        expect(other.nextCritterId).toBeLessThan(Number.MAX_SAFE_INTEGER);
        if (state.critters.length > 0) {
          runsWithCritters += 1;
        }
        if (isNearTop(state.nextCritterId)) {
          runsNearTop += 1;
        }
        if (state.nextCritterId === MAX_ALLOCATABLE_ID) {
          runsAtLimit += 1;
        }

        // Deep copies taken before any call: Deep_Equal with `state`, but separate objects. A
        // Valid_State has no -0, NaN, or undefined field, so the JSON copy is exact as well.
        const cloned = structuredClone(state);
        const parsed = JSON.parse(JSON.stringify(state)) as State;
        expect(cloned).not.toBe(state);
        expect(cloned).toStrictEqual(state);
        expect(parsed).not.toBe(state);
        expect(parsed).toStrictEqual(state);

        const first = allocateCritterId(state);
        const interleaved = allocateCritterId(other);
        const second = allocateCritterId(state);
        if (interleaved.id !== first.id) {
          runsWithOtherId += 1;
        }

        // The same object twice, then each deep copy, all give a result Deep_Equal with the
        // first call.
        expect(second).toStrictEqual(first);
        expect(allocateCritterId(cloned)).toStrictEqual(first);
        expect(allocateCritterId(parsed)).toStrictEqual(first);
      }),
      { numRuns: NUM_RUNS },
    );

    // States with critters and counters near the top, including the last one allocateCritterId
    // accepts, must have come up. The call on `other` must have allocated a different id, so
    // a carried-over value would have shown in the second call.
    expect(runsWithCritters).toBeGreaterThan(0);
    expect(runsNearTop).toBeGreaterThan(0);
    expect(runsAtLimit).toBeGreaterThan(0);
    expect(runsWithOtherId).toBeGreaterThan(0);
  });

  /** Freezes `value` and every object and array reachable from it. States have no cycles. */
  function deepFreeze<T>(value: T): T {
    if (typeof value === 'object' && value !== null) {
      for (const key of Reflect.ownKeys(value)) {
        deepFreeze((value as Record<PropertyKey, unknown>)[key]);
      }
      Object.freeze(value);
    }
    return value;
  }

  // **Validates: Requirements 5.9, 10.3**
  it('Feature: core-model, Property 19: Semua fungsi inti tidak mengubah argumennya (bagian alokasi id: allocateCritterId dengan State yang bisa dialokasikan dan State dengan nextCritterId = Number.MAX_SAFE_INTEGER yang melempar RangeError)', () => {
    let runsSucceeded = 0;
    let runsThrew = 0;
    let runsAtLimit = 0;

    // Half the cases are States allocateCritterId accepts. The other half are States from
    // stateArb with nextCritterId set to Number.MAX_SAFE_INTEGER, which isValidState still
    // accepts (every critter id stays below it) but allocateCritterId rejects with a RangeError.
    const caseArb = fc.oneof(
      allocatableStateArb().map((state) => ({ state, throws: false })),
      stateArb().map((state) => {
        const atMax: State = { ...state, nextCritterId: Number.MAX_SAFE_INTEGER };
        return { state: atMax, throws: true };
      }),
    );

    fc.assert(
      fc.property(caseArb, ({ state, throws }) => {
        // The generator itself must give what the property is about.
        expect(isValidState(state)).toBe(true);
        expect(state.nextCritterId === Number.MAX_SAFE_INTEGER).toBe(throws);

        const before = structuredClone(state);
        if (throws) {
          runsThrew += 1;
          expect(() => allocateCritterId(state)).toThrow(RangeError);
          expect(state).toStrictEqual(before);
        } else {
          runsSucceeded += 1;
          if (state.nextCritterId === MAX_ALLOCATABLE_ID) {
            runsAtLimit += 1;
          }
          // result.state is a shallow spread, so it shares grid and critters with the input.
          // That leaves the input unchanged; State is readonly, so callers cannot write through
          // the shared parts without a cast.
          const result = allocateCritterId(state);
          expect(state).toStrictEqual(before);
          expect(result.state).not.toBe(state);
        }

        // Second check: any write to a frozen object throws a TypeError in strict mode, which
        // all ES modules use. A TypeError is not a RangeError, so a write fails here on both
        // paths, even one that writes an equal value or happens before the RangeError.
        const frozen = deepFreeze(structuredClone(state));
        if (throws) {
          expect(() => allocateCritterId(frozen)).toThrow(RangeError);
        } else {
          expect(() => allocateCritterId(frozen)).not.toThrow();
        }
      }),
      { numRuns: NUM_RUNS },
    );

    // Both paths must have come up, and the success path must have included the last
    // nextCritterId allocateCritterId accepts, right below the one that throws.
    expect(runsSucceeded).toBeGreaterThan(0);
    expect(runsThrew).toBeGreaterThan(0);
    expect(runsAtLimit).toBeGreaterThan(0);
  });
});
