import { describe, expect, it } from 'vitest';
import {
  createInitialState,
  FORMAT_VERSION,
  isValidState,
  MAX_CRITTERS,
  SEED_MAX,
  TEMPO_MAX,
} from '../../../src/core/model/index';
import type { Critter, State } from '../../../src/core/model/index';
import { DecodeFailure } from '../../../src/core/share/failure';
import { decodePayload, encodePayload } from '../../../src/core/share/format';

// Every expected byte below is computed by hand from "Tata letak biner v1" in
// .kiro/specs/sharing/design.md, never by calling encodePayload. The number before each comment
// is the byte offset, which the rejection tests refer to.

/** Runs `run` and checks that it throws DecodeFailure('malformed_payload'). */
function expectMalformed(run: () => unknown): void {
  let thrown: unknown;
  try {
    run();
  } catch (error) {
    thrown = error;
  }
  expect(thrown, "expected DecodeFailure('malformed_payload')").toBeInstanceOf(DecodeFailure);
  if (thrown instanceof DecodeFailure) {
    expect(thrown.reason).toBe('malformed_payload');
  }
}

/** decodePayload on a new Uint8Array holding `bytes`. */
function decode(bytes: readonly number[]): State {
  return decodePayload(Uint8Array.from(bytes));
}

/**
 * Copy of `bytes` with the run `from` at `offset` replaced by `to`. Checks that `from` really is
 * at `offset` first, so a wrong offset fails the test instead of testing the wrong field.
 */
function replaced(
  bytes: readonly number[],
  offset: number,
  from: readonly number[],
  to: readonly number[],
): number[] {
  expect(bytes.slice(offset, offset + from.length), `bytes at offset ${offset}`).toStrictEqual(
    from,
  );
  return [...bytes.slice(0, offset), ...to, ...bytes.slice(offset + from.length)];
}

/** Copy of `bytes` with the single byte at `offset` changed from `from` to `to`. */
function withByte(bytes: readonly number[], offset: number, from: number, to: number): number[] {
  return replaced(bytes, offset, [from], [to]);
}

/** `count` copies of `byte`. */
function repeat(byte: number, count: number): number[] {
  return Array.from({ length: count }, () => byte);
}

/** Every primitive reachable from `value` through the own enumerable properties of objects. */
function leaves(value: unknown): unknown[] {
  if (typeof value !== 'object' || value === null) {
    return [value];
  }
  return Object.values(value).flatMap(leaves);
}

// 1×1 default State: one empty cell, no specials, no critters.
const ONE_BY_ONE: State = createInitialState({ width: 1, height: 1 });
const ONE_BY_ONE_BYTES: readonly number[] = [
  // A. Header
  0x00, // 0: width - 1 = 0
  0x00, // 1: height - 1 = 0
  0x00, // 2: scaleId pentatonic_minor = code 0
  0x64, // 3: tempo - TEMPO_MIN = 120 - 20 = 100
  0x00, // 4: seed 0
  0x00, // 5: nextCritterId 0
  // B. Color field, ceil(1 / 2) = 1 byte
  0x80, // 6: cell 0 empty (8) | padding 0, because N = 1 is odd
  // C. Special list
  0x00, // 7: specialCount 0
  // D. Critters
  0x00, // 8: critterCount 0
];

// 2×2 State that fills every section: one colored cell, a portal with a pair, a tombstone, and
// one critter with both counters. tempo, seed, and zigzagStep need 2-byte varints.
// Cells are row-major (i = y * 2 + x): i0 (0,0) portal to (1,1), i1 (1,0) color 5,
// i2 (0,1) empty, i3 (1,1) tombstone.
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
const TWO_BY_TWO_BYTES: readonly number[] = [
  // A. Header
  0x01, // 0: width - 1 = 1
  0x01, // 1: height - 1 = 1
  0x02, // 2: scaleId phrygian = code 2
  0xb4, // 3: tempo - 20 = 180: low group 52 (0x34) + continuation 0x80
  0x01, // 4:   high group 1 (1 * 128)
  0xac, // 5: seed 300: low group 44 (0x2c) + continuation 0x80
  0x02, // 6:   high group 2 (2 * 128)
  0x05, // 7: nextCritterId 5
  // B. Color field, ceil(4 / 2) = 2 bytes
  0x85, // 8: cell 0 empty (8) | cell 1 colorIndex 5
  0x88, // 9: cell 2 empty (8) | cell 3 empty (8)
  // C. Special list
  0x02, // 10: specialCount 2
  0x00, // 11: cellIndex 0
  0x04, // 12: code 4 = portal with pair
  0x01, // 13: portalPair.x 1
  0x01, // 14: portalPair.y 1
  0x03, // 15: cellIndex 3
  0x00, // 16: code 0 = tombstone
  // D. Critters
  0x01, // 17: critterCount 1
  0x0e, // 18: typeDir = spider 3 * 4 + left 2 = 14
  0x01, // 19: x 1
  0x00, // 20: y 0
  0x04, // 21: id 4
  0x07, // 22: flags 7 = counters (1) + slowBeatCounter (2) + zigzagStep (4)
  0x02, // 23: slowBeatCounter 2
  0x82, // 24: zigzagStep 130: low group 2 + continuation 0x80
  0x01, // 25:   high group 1 (1 * 128)
];

// 3×1 State: N = 3 is odd, so the last color byte ends in a padding nibble. Specials sit on
// colored cells (their color comes from the color field), and the special codes, critter types,
// directions, and flags not used above all appear. Header fields are at their maximum.
const THREE_BY_ONE: State = {
  version: FORMAT_VERSION,
  grid: {
    width: 3,
    height: 1,
    cells: [
      { colorIndex: 0, special: 'web' },
      { colorIndex: 7, special: 'candle' },
      { colorIndex: null, special: 'portal' },
    ],
  },
  critters: [
    { id: 9, type: 'ghost', position: { x: 2, y: 0 }, direction: 'up' },
    { id: 2, type: 'pumpkin', position: { x: 0, y: 0 }, direction: 'down', counters: {} },
    {
      id: 7,
      type: 'bat',
      position: { x: 1, y: 0 },
      direction: 'right',
      counters: { slowBeatCounter: 1 },
    },
    {
      id: 0,
      type: 'spider',
      position: { x: 2, y: 0 },
      direction: 'down',
      counters: { zigzagStep: 127 },
    },
  ],
  scaleId: 'harmonic_minor',
  tempo: TEMPO_MAX,
  seed: SEED_MAX,
  nextCritterId: Number.MAX_SAFE_INTEGER,
};
const THREE_BY_ONE_BYTES: readonly number[] = [
  // A. Header
  0x02, // 0: width - 1 = 2
  0x00, // 1: height - 1 = 0
  0x01, // 2: scaleId harmonic_minor = code 1
  0x98, // 3: tempo - 20 = 280: low group 24 (0x18) + continuation 0x80
  0x02, // 4:   high group 2 (2 * 128)
  0xff, // 5: seed SEED_MAX = 2^32 - 1: four full 7-bit groups...
  0xff, // 6
  0xff, // 7
  0xff, // 8
  0x0f, // 9:   ...then the top 4 bits
  0xff, // 10: nextCritterId 2^53 - 1: seven full 7-bit groups...
  0xff, // 11
  0xff, // 12
  0xff, // 13
  0xff, // 14
  0xff, // 15
  0xff, // 16
  0x0f, // 17:   ...then the top 4 bits
  // B. Color field, ceil(3 / 2) = 2 bytes
  0x07, // 18: cell 0 colorIndex 0 | cell 1 colorIndex 7
  0x80, // 19: cell 2 empty (8) | padding 0
  // C. Special list
  0x03, // 20: specialCount 3
  0x00, // 21: cellIndex 0
  0x01, // 22: code 1 = web
  0x01, // 23: cellIndex 1
  0x02, // 24: code 2 = candle
  0x02, // 25: cellIndex 2
  0x03, // 26: code 3 = portal without pair
  // D. Critters, in State order
  0x04, // 27: critterCount 4
  0x00, // 28: typeDir = ghost 0 * 4 + up 0
  0x02, // 29: x 2
  0x00, // 30: y 0
  0x09, // 31: id 9
  0x00, // 32: flags 0 = no counters field
  0x05, // 33: typeDir = pumpkin 1 * 4 + down 1
  0x00, // 34: x 0
  0x00, // 35: y 0
  0x02, // 36: id 2
  0x01, // 37: flags 1 = counters: {}
  0x0b, // 38: typeDir = bat 2 * 4 + right 3 = 11
  0x01, // 39: x 1
  0x00, // 40: y 0
  0x07, // 41: id 7
  0x03, // 42: flags 3 = counters + slowBeatCounter
  0x01, // 43: slowBeatCounter 1
  0x0d, // 44: typeDir = spider 3 * 4 + down 1 = 13
  0x02, // 45: x 2
  0x00, // 46: y 0
  0x00, // 47: id 0
  0x05, // 48: flags 5 = counters + zigzagStep
  0x7f, // 49: zigzagStep 127
];

/** Payload of createInitialState({ width, height }) for an even cell count N. */
function emptyGridBytes(width: number, height: number): number[] {
  return [
    width - 1, // 0: width - 1
    height - 1, // 1: height - 1
    0x00, // 2: scaleId pentatonic_minor = code 0
    0x64, // 3: tempo 120 - 20 = 100
    0x00, // 4: seed 0
    0x00, // 5: nextCritterId 0
    ...repeat(0x88, (width * height) / 2), // 6..: two empty cells (8 | 8) per byte
    0x00, // specialCount 0
    0x00, // critterCount 0
  ];
}

// Largest grid dimensions: a stored size byte of 63 (0x3f). N = 64, so the color field is 32 bytes
// (offsets 6..37) and specialCount is at offset 38.
const WIDEST: State = createInitialState({ width: 64, height: 1 });
const WIDEST_BYTES: readonly number[] = emptyGridBytes(64, 1);
const TALLEST: State = createInitialState({ width: 1, height: 64 });
const TALLEST_BYTES: readonly number[] = emptyGridBytes(1, 64);

/** Record of a ghost facing up at (0, 0) without counters; `id` must be below 128. */
function ghostRecord(id: number): number[] {
  return [
    0x00, // typeDir = ghost 0 * 4 + up 0
    0x00, // x 0
    0x00, // y 0
    id, // id, a 1-byte varint
    0x00, // flags 0
  ];
}

// MAX_CRITTERS (64) ghosts with ids 0..63 on a 1×1 grid.
const MOST_CRITTERS: State = {
  ...createInitialState({ width: 1, height: 1 }),
  critters: Array.from({ length: MAX_CRITTERS }, (_, id): Critter => ({
    id,
    type: 'ghost',
    position: { x: 0, y: 0 },
    direction: 'up',
  })),
  nextCritterId: MAX_CRITTERS,
};
const MOST_CRITTERS_BYTES: readonly number[] = [
  0x00, // 0: width - 1 = 0
  0x00, // 1: height - 1 = 0
  0x00, // 2: scaleId pentatonic_minor = code 0
  0x64, // 3: tempo 120 - 20 = 100
  0x00, // 4: seed 0
  0x40, // 5: nextCritterId 64
  0x80, // 6: cell 0 empty (8) | padding 0
  0x00, // 7: specialCount 0
  0x40, // 8: critterCount 64
  ...Array.from({ length: MAX_CRITTERS }, (_, id) => ghostRecord(id)).flat(), // 9..: 64 × 5 bytes
];

interface Layout {
  readonly name: string;
  readonly state: State;
  readonly bytes: readonly number[];
}

const LAYOUTS: readonly Layout[] = [
  { name: '1×1 default', state: ONE_BY_ONE, bytes: ONE_BY_ONE_BYTES },
  { name: '2×2 with every section', state: TWO_BY_TWO, bytes: TWO_BY_TWO_BYTES },
  { name: '3×1 odd N with maximum header', state: THREE_BY_ONE, bytes: THREE_BY_ONE_BYTES },
  { name: '64×1 widest grid', state: WIDEST, bytes: WIDEST_BYTES },
  { name: '1×64 tallest grid', state: TALLEST, bytes: TALLEST_BYTES },
  { name: '64 critters', state: MOST_CRITTERS, bytes: MOST_CRITTERS_BYTES },
];

describe('format v1 on hand-computed layouts', () => {
  it.each(LAYOUTS)('$name: the fixture is a valid State', ({ state }) => {
    expect(isValidState(state)).toBe(true);
  });

  it.each(LAYOUTS)('$name: encodePayload writes the hand-computed bytes', ({ state, bytes }) => {
    const encoded = encodePayload(state);
    expect(encoded).toBeInstanceOf(Uint8Array);
    expect(Array.from(encoded)).toStrictEqual(bytes);
  });

  it.each(LAYOUTS)('$name: decodePayload reads the bytes back to the State', ({ state, bytes }) => {
    expect(decode(bytes)).toStrictEqual(state);
  });

  it.each(LAYOUTS)(
    '$name: the decoded State has no -0 and no field set to undefined',
    ({ bytes }) => {
      const values = leaves(decode(bytes));
      expect(values).not.toContain(undefined);
      expect(values.filter((value) => Object.is(value, -0))).toStrictEqual([]);
    },
  );

  it.each(LAYOUTS)('$name: encodePayload leaves its argument unchanged', ({ state }) => {
    const copy = structuredClone(state);
    encodePayload(state);
    expect(state).toStrictEqual(copy);
  });

  it('omits absent optional fields instead of setting them to undefined', () => {
    const { grid, critters } = decode(THREE_BY_ONE_BYTES);
    expect(Object.keys(grid.cells[2]).sort()).toStrictEqual(['colorIndex', 'special']);
    expect(Object.keys(critters[0]).sort()).toStrictEqual(['direction', 'id', 'position', 'type']);
    expect(critters.map(({ counters }) => counters && Object.keys(counters))).toStrictEqual([
      undefined,
      [],
      ['slowBeatCounter'],
      ['zigzagStep'],
    ]);

    const cells = decode(TWO_BY_TWO_BYTES).grid.cells;
    expect(Object.keys(cells[1])).toStrictEqual(['colorIndex']);
    expect(Object.keys(cells[3]).sort()).toStrictEqual(['colorIndex', 'special']);
  });
});

describe('decodePayload rejects non-canonical payloads as malformed_payload', () => {
  it('rejects an empty payload', () => {
    expectMalformed(() => decode([]));
  });

  it.each(LAYOUTS)('$name: rejects every truncated prefix', ({ bytes }) => {
    for (let length = 0; length < bytes.length; length++) {
      expectMalformed(() => decode(bytes.slice(0, length)));
    }
  });

  it.each(LAYOUTS)('$name: rejects one trailing byte after the last critter', ({ bytes }) => {
    expectMalformed(() => decode([...bytes, 0x00]));
  });

  // The first two special entries of THREE_BY_ONE swapped: the same cells and codes, so only the
  // ordering rule can reject it.
  it('rejects special indices out of order', () => {
    expectMalformed(() =>
      decode(replaced(THREE_BY_ONE_BYTES, 21, [0x00, 0x01, 0x01, 0x02], [0x01, 0x02, 0x00, 0x01])),
    );
  });

  it('rejects a duplicate special index', () => {
    // cellIndex 1 (candle) becomes 0, the index of the web entry before it.
    expectMalformed(() => decode(withByte(THREE_BY_ONE_BYTES, 23, 0x01, 0x00)));
  });

  // Each over-long form has the same value as the canonical one, so only the over-long rule can
  // reject it.
  it.each([
    {
      name: 'tempo 180 as [0xb4, 0x81, 0x00]',
      bytes: TWO_BY_TWO_BYTES,
      offset: 3,
      from: [0xb4, 0x01],
      to: [0xb4, 0x81, 0x00],
    },
    {
      name: 'nextCritterId 5 as [0x85, 0x00]',
      bytes: TWO_BY_TWO_BYTES,
      offset: 7,
      from: [0x05],
      to: [0x85, 0x00],
    },
    {
      name: 'critter id 4 as [0x84, 0x00]',
      bytes: TWO_BY_TWO_BYTES,
      offset: 21,
      from: [0x04],
      to: [0x84, 0x00],
    },
    {
      name: 'specialCount 0 as [0x80, 0x00]',
      bytes: ONE_BY_ONE_BYTES,
      offset: 7,
      from: [0x00],
      to: [0x80, 0x00],
    },
  ])('rejects the over-long varint $name', ({ bytes, offset, from, to }) => {
    expectMalformed(() => decode(replaced(bytes, offset, from, to)));
  });

  // One byte of a valid payload changed. The table names the rule each change breaks.
  it.each([
    // Header
    { name: 'scaleId code 3', bytes: TWO_BY_TWO_BYTES, offset: 2, from: 0x02, to: 0x03 },
    { name: 'scaleId code 255', bytes: TWO_BY_TWO_BYTES, offset: 2, from: 0x02, to: 0xff },
    {
      name: 'tempo offset 281 ([0x99, 0x02])',
      bytes: THREE_BY_ONE_BYTES,
      offset: 3,
      from: 0x98,
      to: 0x99,
    },
    {
      name: 'seed 2^32 + 2^28 - 1 > SEED_MAX',
      bytes: THREE_BY_ONE_BYTES,
      offset: 9,
      from: 0x0f,
      to: 0x10,
    },
    {
      name: 'nextCritterId 2^53 + 2^49 - 1 > MAX_SAFE_INTEGER',
      bytes: THREE_BY_ONE_BYTES,
      offset: 17,
      from: 0x0f,
      to: 0x10,
    },
    // Color field
    { name: 'color nibble 9 (cell 0)', bytes: TWO_BY_TWO_BYTES, offset: 8, from: 0x85, to: 0x95 },
    { name: 'color nibble 12 (cell 2)', bytes: TWO_BY_TWO_BYTES, offset: 9, from: 0x88, to: 0xc8 },
    { name: 'color nibble 15 (cell 3)', bytes: TWO_BY_TWO_BYTES, offset: 9, from: 0x88, to: 0x8f },
    { name: 'padding nibble 1 (N = 1)', bytes: ONE_BY_ONE_BYTES, offset: 6, from: 0x80, to: 0x81 },
    {
      name: 'padding nibble 15 (N = 1)',
      bytes: ONE_BY_ONE_BYTES,
      offset: 6,
      from: 0x80,
      to: 0x8f,
    },
    {
      name: 'padding nibble 8 (N = 3)',
      bytes: THREE_BY_ONE_BYTES,
      offset: 19,
      from: 0x80,
      to: 0x88,
    },
    // Special list
    { name: 'specialCount 5 > N = 4', bytes: TWO_BY_TWO_BYTES, offset: 10, from: 0x02, to: 0x05 },
    { name: 'cellIndex 4 > N - 1 = 3', bytes: TWO_BY_TWO_BYTES, offset: 15, from: 0x03, to: 0x04 },
    { name: 'special code 5', bytes: TWO_BY_TWO_BYTES, offset: 16, from: 0x00, to: 0x05 },
    { name: 'special code 255', bytes: TWO_BY_TWO_BYTES, offset: 16, from: 0x00, to: 0xff },
    // Critters
    { name: 'typeDir 16 (0x10)', bytes: TWO_BY_TWO_BYTES, offset: 18, from: 0x0e, to: 0x10 },
    { name: 'typeDir 30 (0x1e)', bytes: TWO_BY_TWO_BYTES, offset: 18, from: 0x0e, to: 0x1e },
    { name: 'typeDir 254 (0xfe)', bytes: TWO_BY_TWO_BYTES, offset: 18, from: 0x0e, to: 0xfe },
    { name: 'critter x 2 = width', bytes: TWO_BY_TWO_BYTES, offset: 19, from: 0x01, to: 0x02 },
    { name: 'critter y 2 = height', bytes: TWO_BY_TWO_BYTES, offset: 20, from: 0x00, to: 0x02 },
    { name: 'critter y 1 = height', bytes: THREE_BY_ONE_BYTES, offset: 30, from: 0x00, to: 0x01 },
    // A critter without counters (flags 0), so ignoring the illegal bits would read the rest of
    // the payload cleanly and only the flags rule can reject it.
    { name: 'flags 2', bytes: THREE_BY_ONE_BYTES, offset: 32, from: 0x00, to: 0x02 },
    { name: 'flags 4', bytes: THREE_BY_ONE_BYTES, offset: 32, from: 0x00, to: 0x04 },
    { name: 'flags 6', bytes: THREE_BY_ONE_BYTES, offset: 32, from: 0x00, to: 0x06 },
    { name: 'flags 8', bytes: THREE_BY_ONE_BYTES, offset: 32, from: 0x00, to: 0x08 },
    { name: 'flags 128', bytes: THREE_BY_ONE_BYTES, offset: 32, from: 0x00, to: 0x80 },
  ])('rejects $name', ({ bytes, offset, from, to }) => {
    expectMalformed(() => decode(withByte(bytes, offset, from, to)));
  });

  // The size byte goes from 63 to 64 and one more color byte (cell 64 empty | padding 0) is added
  // after the 32-byte color field, so the payload is complete for 65 cells and only the grid size
  // rule can reject it.
  it.each([
    { name: 'width', bytes: WIDEST_BYTES, offset: 0 },
    { name: 'height', bytes: TALLEST_BYTES, offset: 1 },
  ])('rejects $name 65', ({ bytes, offset }) => {
    const resized = withByte(bytes, offset, 0x3f, 0x40);
    expectMalformed(() => decode(replaced(resized, 38, [], [0x80])));
  });

  // critterCount goes from 64 to 65 and a 65th well-formed record is appended, so only the
  // critter count rule can reject it.
  it('rejects critterCount 65', () => {
    const counted = withByte(MOST_CRITTERS_BYTES, 8, 0x40, 0x41);
    expectMalformed(() => decode([...counted, ...ghostRecord(64)]));
  });
});

// These payloads pass every byte-level rule, so decodePayload returns a candidate State. Only
// isValidState can reject them (decode.ts maps that to 'invalid_state').
describe('decodePayload leaves cross-field rules to isValidState', () => {
  it('decodes a critter id equal to nextCritterId', () => {
    const decoded = decode(withByte(TWO_BY_TWO_BYTES, 21, 0x04, 0x05));
    expect(decoded.nextCritterId).toBe(5);
    expect(decoded.critters[0].id).toBe(5);
    expect(isValidState(decoded)).toBe(false);
  });

  it('decodes duplicate critter ids', () => {
    // The last critter's id 0 becomes 9, the id of the first critter.
    const decoded = decode(withByte(THREE_BY_ONE_BYTES, 47, 0x00, 0x09));
    expect(decoded.critters.map(({ id }) => id)).toStrictEqual([9, 2, 7, 9]);
    expect(isValidState(decoded)).toBe(false);
  });

  it.each([
    { name: 'x = width', offset: 13, to: 0x02, pair: { x: 2, y: 1 } },
    { name: 'y = 255', offset: 14, to: 0xff, pair: { x: 1, y: 255 } },
  ])('decodes a portalPair outside the grid ($name)', ({ offset, to, pair }) => {
    const decoded = decode(withByte(TWO_BY_TWO_BYTES, offset, 0x01, to));
    expect(decoded.grid.cells[0]).toStrictEqual({
      colorIndex: null,
      special: 'portal',
      portalPair: pair,
    });
    expect(isValidState(decoded)).toBe(false);
  });
});
