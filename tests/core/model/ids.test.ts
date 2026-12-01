// Unit tests for allocateCritterId (Requirement 5): the id and new State for 0 and MAX_CRITTERS
// critters, the RangeError for a bad nextCritterId, and that the input State is never changed.

import { describe, expect, it } from 'vitest';
import {
  MAX_CRITTERS,
  allocateCritterId,
  createInitialState,
  isValidState,
} from '../../../src/core/model/index';
import type {
  Cell,
  ColorIndex,
  Critter,
  CritterType,
  Direction,
  State,
} from '../../../src/core/model/index';

const CRITTER_TYPES: ReadonlyArray<CritterType> = ['ghost', 'pumpkin', 'bat', 'spider'];
const DIRECTIONS: ReadonlyArray<Direction> = ['up', 'down', 'left', 'right'];

/** Spacing between critter ids in fullState, so the ids are unique but not consecutive. */
const ID_STEP = 3;

/**
 * A Valid_State with MAX_CRITTERS critters on an 8×8 grid: one critter per cell, ids unique,
 * in descending order, and all below nextCritterId. Some cells are colored and some critters
 * have counters, so the "other fields are carried over" checks compare real data.
 */
function fullState(): State {
  const base = createInitialState({
    width: 8,
    height: 8,
    scaleId: 'phrygian',
    tempo: 90,
    seed: 42,
  });
  const { width } = base.grid;
  const cells: ReadonlyArray<Cell> = base.grid.cells.map((cell, i) =>
    i % 5 === 0 ? { colorIndex: (i % 8) as ColorIndex } : cell,
  );
  const critters: ReadonlyArray<Critter> = Array.from({ length: MAX_CRITTERS }, (_, i) => ({
    id: (MAX_CRITTERS - 1 - i) * ID_STEP,
    type: CRITTER_TYPES[i % CRITTER_TYPES.length],
    position: { x: i % width, y: Math.floor(i / width) },
    direction: DIRECTIONS[i % DIRECTIONS.length],
    ...(i % 8 === 0 ? { counters: { slowBeatCounter: i, zigzagStep: 1 } } : {}),
  }));
  return {
    ...base,
    grid: { ...base.grid, cells },
    critters,
    nextCritterId: (MAX_CRITTERS - 1) * ID_STEP + 1,
  };
}

/** The base State with nextCritterId replaced. */
function withNextCritterId(nextCritterId: number): State {
  return { ...createInitialState(), nextCritterId };
}

/** Calls allocateCritterId(state), checks that it throws a RangeError, and returns it. */
function rangeErrorFor(state: State): RangeError {
  let thrown: unknown;
  try {
    allocateCritterId(state);
  } catch (error) {
    thrown = error;
  }
  expect(thrown).toBeInstanceOf(RangeError);
  return thrown as RangeError;
}

describe('fullState fixture', () => {
  it('is a Valid_State with MAX_CRITTERS critters, unique ids below nextCritterId', () => {
    const state = fullState();
    expect(isValidState(state)).toBe(true);
    expect(state.critters).toHaveLength(MAX_CRITTERS);
    const ids = state.critters.map((critter) => critter.id);
    expect(new Set(ids).size).toBe(MAX_CRITTERS);
    for (const id of ids) {
      expect(id).toBeLessThan(state.nextCritterId);
    }
  });
});

describe('allocateCritterId on a Valid_State', () => {
  it.each([
    { label: '0 critters, nextCritterId 0', make: () => createInitialState(), count: 0 },
    { label: '0 critters, nextCritterId 7', make: () => withNextCritterId(7), count: 0 },
    { label: 'MAX_CRITTERS critters', make: fullState, count: MAX_CRITTERS },
  ])('$label: returns nextCritterId and a new State one higher', ({ make, count }) => {
    const input = make();
    expect(isValidState(input)).toBe(true);
    expect(input.critters).toHaveLength(count);
    const copy = structuredClone(input);

    const result = allocateCritterId(input);

    expect(Object.keys(result).sort()).toEqual(['id', 'state']);
    expect(result.id).toBe(input.nextCritterId);
    expect(result.state).not.toBe(input);
    expect(result.state.nextCritterId).toBe(input.nextCritterId + 1);
    // Every other field is Deep_Equal with the input, and the new State has no extra fields.
    expect(result.state).toStrictEqual({
      version: input.version,
      grid: input.grid,
      critters: input.critters,
      scaleId: input.scaleId,
      tempo: input.tempo,
      seed: input.seed,
      nextCritterId: input.nextCritterId + 1,
    });
    expect(input).toStrictEqual(copy);
  });

  it('gives id + 1 on a second call with the returned State', () => {
    const first = allocateCritterId(fullState());
    const second = allocateCritterId(first.state);
    expect(second.id).toBe(first.id + 1);
    expect(second.state.nextCritterId).toBe(first.id + 2);
  });

  it('accepts Number.MAX_SAFE_INTEGER - 1 and moves nextCritterId to Number.MAX_SAFE_INTEGER', () => {
    const input = withNextCritterId(Number.MAX_SAFE_INTEGER - 1);
    expect(isValidState(input)).toBe(true);
    const copy = structuredClone(input);

    const result = allocateCritterId(input);

    expect(result.id).toBe(Number.MAX_SAFE_INTEGER - 1);
    expect(result.state.nextCritterId).toBe(Number.MAX_SAFE_INTEGER);
    expect(input).toStrictEqual(copy);
    // The returned State is at the limit, so the counter cannot move past it.
    expect(rangeErrorFor(result.state).message).toMatch(/nextCritterId/);
  });
});

describe('allocateCritterId RangeError', () => {
  it.each([
    { label: '-1', value: -1 },
    { label: '0.5', value: 0.5 },
    { label: 'NaN', value: NaN },
    { label: 'Number.MAX_SAFE_INTEGER', value: Number.MAX_SAFE_INTEGER },
    // Not exactly representable: rounds to 2 ** 53, an integer above the safe range.
    { label: 'Number.MAX_SAFE_INTEGER + 2', value: Number.MAX_SAFE_INTEGER + 2 },
  ])('nextCritterId $label throws a RangeError naming nextCritterId', ({ value }) => {
    const input = withNextCritterId(value);
    const copy = structuredClone(input);

    const error = rangeErrorFor(input);

    expect(error.message).toMatch(/nextCritterId/);
    expect(input).toStrictEqual(copy);
  });

  it('leaves a MAX_CRITTERS State unchanged when it throws', () => {
    const input = { ...fullState(), nextCritterId: Number.MAX_SAFE_INTEGER };
    expect(isValidState(input)).toBe(true);
    const copy = structuredClone(input);

    expect(() => allocateCritterId(input)).toThrow(RangeError);
    expect(input).toStrictEqual(copy);
  });
});
