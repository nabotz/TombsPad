// Unit tests for encode.ts (Requirements 2.1, 2.2, 2.3, 4.4, 10.1, 10.2): the share string of
// small hand-built States, RangeError for values that are not a valid State, and the size of the
// Largest_Valid_State link.

import { describe, expect, it } from 'vitest';
import {
  FORMAT_VERSION,
  GRID_MAX_SIZE,
  isValidState,
  MAX_CRITTERS,
  SEED_MAX,
  TEMPO_MAX,
} from '../../../src/core/model/index';
import type {
  Cell,
  ColorIndex,
  Critter,
  CritterType,
  Direction,
  State,
} from '../../../src/core/model/index';
import { encodeState, SHARE_MAX_INPUT_LENGTH } from '../../../src/core/share/index';

/** Version_Prefix 'v1.' followed by base64url characters only, with no '=' padding. */
const SHARE_STRING_PATTERN = /^v1\.[A-Za-z0-9_-]*$/;

/** The fixed message of the RangeError that encodeState throws for an invalid State. */
const INVALID_STATE_MESSAGE = 'encodeState: state is not a valid State';

/**
 * Largest_Valid_State from "Perhitungan batas ukuran" in .kiro/specs/sharing/design.md: a 64×64
 * grid where every cell is a portal with a portalPair, 64 critters with 8-byte ids and both
 * counters at Number.MAX_SAFE_INTEGER, seed SEED_MAX, nextCritterId Number.MAX_SAFE_INTEGER, and
 * tempo TEMPO_MAX. Color, type, and direction values do not change the payload size (fixed-size
 * nibbles and bytes), so they cycle through every value for round-trip coverage.
 *
 * Self-contained, so it can be copied as-is into decode.test.ts and encode.prop.test.ts.
 */
function buildLargestValidState(): State {
  const size = GRID_MAX_SIZE;
  const colors: readonly ColorIndex[] = [0, 1, 2, 3, 4, 5, 6, 7];
  const types: readonly CritterType[] = ['ghost', 'pumpkin', 'bat', 'spider'];
  const directions: readonly Direction[] = ['up', 'down', 'left', 'right'];

  // Row-major, i = y * size + x. Each portal pairs with the mirrored cell, so every pair is
  // inside the grid. size - 1 - x is +0 at the edge, never -0.
  const cells = Array.from({ length: size * size }, (_, i): Cell => {
    const x = i % size;
    const y = Math.floor(i / size);
    return {
      colorIndex: colors[i % colors.length],
      special: 'portal',
      portalPair: { x: size - 1 - x, y: size - 1 - y },
    };
  });

  // Ids MAX_SAFE_INTEGER - 1 down to MAX_SAFE_INTEGER - 64: unique, below nextCritterId, and
  // above 2^49, so each takes an 8-byte varint. Positions are distinct, in columns 32..63 of
  // rows 62..63.
  const half = size / 2;
  const critters = Array.from({ length: MAX_CRITTERS }, (_, k): Critter => ({
    id: Number.MAX_SAFE_INTEGER - 1 - k,
    type: types[k % types.length],
    position: { x: size - 1 - (k % half), y: size - 1 - Math.floor(k / half) },
    direction: directions[Math.floor(k / types.length) % directions.length],
    counters: { slowBeatCounter: Number.MAX_SAFE_INTEGER, zigzagStep: Number.MAX_SAFE_INTEGER },
  }));

  return {
    version: FORMAT_VERSION,
    grid: { width: size, height: size, cells },
    critters,
    scaleId: 'phrygian',
    tempo: TEMPO_MAX,
    seed: SEED_MAX,
    nextCritterId: Number.MAX_SAFE_INTEGER,
  };
}

/**
 * Largest State of Requirement 10.1: a 16×16 grid with every cell colored, no specials, and 8
 * critters with 8-byte ids and both counters at Number.MAX_SAFE_INTEGER.
 */
function buildLargestTypicalState(): State {
  const size = 16;
  const colors: readonly ColorIndex[] = [0, 1, 2, 3, 4, 5, 6, 7];
  const cells = Array.from({ length: size * size }, (_, i): Cell => ({
    colorIndex: colors[i % colors.length],
  }));
  const critters = Array.from({ length: 8 }, (_, k): Critter => ({
    id: Number.MAX_SAFE_INTEGER - 1 - k,
    type: 'pumpkin',
    position: { x: size - 1 - k, y: size - 1 },
    direction: 'right',
    counters: { slowBeatCounter: Number.MAX_SAFE_INTEGER, zigzagStep: Number.MAX_SAFE_INTEGER },
  }));
  return {
    version: FORMAT_VERSION,
    grid: { width: size, height: size, cells },
    critters,
    scaleId: 'pentatonic_minor',
    tempo: TEMPO_MAX,
    seed: SEED_MAX,
    nextCritterId: Number.MAX_SAFE_INTEGER,
  };
}

// 1×1 default State, written out by hand (same as createInitialState({ width: 1, height: 1 })).
// Payload (see format.test.ts): [0x00, 0x00, 0x00, 0x64, 0x00, 0x00, 0x80, 0x00, 0x00].
// base64url by hand, 3 full groups of 3 bytes:
//   00 00 00 -> sextets 0, 0, 0, 0  -> 'AAAA'
//   64 00 00 -> 011001|000000|...   -> 25, 0, 0, 0 -> 'ZAAA'
//   80 00 00 -> 100000|000000|...   -> 32, 0, 0, 0 -> 'gAAA'
const ONE_BY_ONE: State = {
  version: FORMAT_VERSION,
  grid: { width: 1, height: 1, cells: [{ colorIndex: null }] },
  critters: [],
  scaleId: 'pentatonic_minor',
  tempo: 120,
  seed: 0,
  nextCritterId: 0,
};
const ONE_BY_ONE_SHARE_STRING = 'v1.AAAAZAAAgAAA';

// 2×2 State that fills every payload section: a colored cell, a portal with a pair, a
// tombstone, and a critter with both counters.
const TWO_BY_TWO: State = {
  version: FORMAT_VERSION,
  grid: {
    width: 2,
    height: 2,
    cells: [
      { colorIndex: null, special: 'portal', portalPair: { x: 1, y: 1 } },
      { colorIndex: 5 },
      { colorIndex: null },
      { colorIndex: null, special: 'tombstone' },
    ],
  },
  critters: [
    {
      id: 4,
      type: 'spider',
      position: { x: 1, y: 0 },
      direction: 'left',
      counters: { slowBeatCounter: 2, zigzagStep: 130 },
    },
  ],
  scaleId: 'phrygian',
  tempo: 200,
  seed: 300,
  nextCritterId: 5,
};

describe('buildLargestValidState', () => {
  it('is a valid State', () => {
    expect(isValidState(buildLargestValidState())).toBe(true);
  });

  it('fills every optional field at the size design.md assumes', () => {
    const { grid, critters } = buildLargestValidState();
    expect(grid.width).toBe(GRID_MAX_SIZE);
    expect(grid.height).toBe(GRID_MAX_SIZE);
    expect(
      grid.cells.every((cell) => cell.special === 'portal' && cell.portalPair !== undefined),
    ).toBe(true);
    expect(critters).toHaveLength(MAX_CRITTERS);
    for (const { id, counters } of critters) {
      // An id >= 2^49 needs an 8-byte varint.
      expect(id).toBeGreaterThanOrEqual(2 ** 49);
      expect(counters).toStrictEqual({
        slowBeatCounter: Number.MAX_SAFE_INTEGER,
        zigzagStep: Number.MAX_SAFE_INTEGER,
      });
    }
  });
});

describe('encodeState on small hand-built States', () => {
  it('encodes the 1×1 default State to the hand-computed share string', () => {
    expect(encodeState(ONE_BY_ONE)).toBe(ONE_BY_ONE_SHARE_STRING);
  });

  it.each([
    { name: '1×1 default', state: ONE_BY_ONE },
    { name: '2×2 with every section', state: TWO_BY_TWO },
    { name: 'largest 16×16 without specials', state: buildLargestTypicalState() },
  ])("$name: starts with 'v1.' and has only base64url characters after it", ({ state }) => {
    expect(isValidState(state)).toBe(true);
    const shareString = encodeState(state);
    expect(shareString.startsWith('v1.')).toBe(true);
    expect(shareString).toMatch(SHARE_STRING_PATTERN);
  });

  it('keeps the largest 16×16 link without specials within 2000 characters', () => {
    expect(encodeState(buildLargestTypicalState()).length).toBeLessThanOrEqual(2000);
  });
});

describe('encodeState rejects values that are not a valid State', () => {
  it.each([
    { name: 'an empty object', value: {} },
    { name: 'null', value: null },
    { name: 'undefined', value: undefined },
    { name: 'a number', value: 42 },
    { name: 'a share string', value: ONE_BY_ONE_SHARE_STRING },
    {
      name: 'a State with width 0',
      value: { ...ONE_BY_ONE, grid: { width: 0, height: 1, cells: [] } },
    },
    { name: 'a State with version 2', value: { ...ONE_BY_ONE, version: 2 } },
    { name: 'a State with version 0', value: { ...ONE_BY_ONE, version: 0 } },
    // encodePayload could write this one, so only the isValidState gate rejects it.
    { name: 'a critter id equal to nextCritterId', value: { ...TWO_BY_TWO, nextCritterId: 4 } },
  ])('$name: throws RangeError without returning a string', ({ value }) => {
    expect(isValidState(value)).toBe(false);
    let returned: unknown;
    let thrown: unknown;
    try {
      // A JavaScript caller can pass any value.
      returned = encodeState(value as State);
    } catch (error) {
      thrown = error;
    }
    expect(returned).toBeUndefined();
    expect(thrown).toBeInstanceOf(RangeError);
    // The message shows the RangeError comes from the isValidState gate, not from a byte writer
    // failing on an out-of-range field.
    expect((thrown as RangeError).message).toBe(INVALID_STATE_MESSAGE);
  });
});

describe('encodeState on the Largest_Valid_State', () => {
  // design.md estimates 32 458 characters (a 24 341-byte payload) because it counts every
  // special cellIndex as a 2-byte varint. Indices 0..127 take 1 byte, so the payload is 128 bytes
  // smaller: 24 213 bytes = 8 071 full base64url groups = 32 284 characters, plus 'v1.' = 32 287.
  const LARGEST_SHARE_STRING_LENGTH = 32_287;
  const DESIGN_ESTIMATE = 32_458;

  it('fits SHARE_MAX_INPUT_LENGTH and the design.md estimate', () => {
    const shareString = encodeState(buildLargestValidState());
    expect(shareString.length).toBeLessThanOrEqual(SHARE_MAX_INPUT_LENGTH);
    expect(shareString.length).toBeLessThanOrEqual(DESIGN_ESTIMATE);
    expect(shareString).toHaveLength(LARGEST_SHARE_STRING_LENGTH);
  });

  it("starts with 'v1.' and has only base64url characters after it", () => {
    expect(encodeState(buildLargestValidState())).toMatch(SHARE_STRING_PATTERN);
  });
});
