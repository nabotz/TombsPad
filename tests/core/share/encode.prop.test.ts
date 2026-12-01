import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  FORMAT_VERSION,
  GRID_MAX_SIZE,
  isValidState,
  MAX_CRITTERS,
  SEED_MAX,
  TEMPO_MAX,
  TEMPO_MIN,
} from '../../../src/core/model/index';
import type {
  Cell,
  ColorIndex,
  Critter,
  CritterType,
  Direction,
  State,
} from '../../../src/core/model/index';
import {
  decodeState,
  encodeState,
  SHARE_MAX_DECODED_BYTES,
  SHARE_MAX_INPUT_LENGTH,
} from '../../../src/core/share/index';
import { stateArb } from '../model/arbitraries';

/**
 * Valid States from the shared generators: stateArb() with the stretch fields (special,
 * portalPair, counters) and stateArb({ stretchFields: false }) without them, so payloads with
 * and without a special list and counters both come up.
 */
function stateSourcesArb(): fc.Arbitrary<State> {
  return fc.oneof(stateArb(), stateArb({ stretchFields: false }));
}

/**
 * Deep copy through JSON. Valid_State has no -0, NaN, or undefined field, so the copy is a
 * separate object tree that is Deep_Equal to `state`.
 */
function jsonCopy(state: State): State {
  return JSON.parse(JSON.stringify(state)) as State;
}

/** Top-level State fields. An extra key is any other name. */
const STATE_FIELDS: ReadonlyArray<string> = [
  'version',
  'grid',
  'critters',
  'scaleId',
  'tempo',
  'seed',
  'nextCritterId',
] satisfies ReadonlyArray<keyof State>;

/**
 * Any value that structuredClone copies faithfully for toStrictEqual: plain objects, arrays
 * (sparse ones too), String objects, and primitives including bigint, -0, NaN, and undefined.
 * Left out, as tests/core/model/validate.prop.test.ts explains: symbols (structuredClone
 * throws), null-prototype objects (the copy gets Object.prototype), and `constructor` keys
 * (toStrictEqual compares `constructor`). fast-check's default leaf values have no symbols.
 */
function cloneableAnythingArb(): fc.Arbitrary<unknown> {
  return fc.anything({
    key: fc.string().filter((key) => key !== 'constructor'),
    withBigInt: true,
    withSparseArray: true,
    withObjectString: true,
    withNullPrototype: false,
  });
}

/** Freezes `value` and every object and array reachable from it. Values here have no cycles. */
function deepFreeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null) {
    for (const key of Reflect.ownKeys(value)) {
      deepFreeze((value as Record<PropertyKey, unknown>)[key]);
    }
    Object.freeze(value);
  }
  return value;
}

/** An argument for encodeState: a valid State, or a value that is not one, with a label. */
type EncodeCase =
  | { readonly kind: 'valid'; readonly value: State }
  | { readonly kind: 'invalid'; readonly label: string; readonly value: unknown };

function invalidCase(label: string, value: unknown): EncodeCase {
  return { kind: 'invalid', label, value };
}

/**
 * A valid State with one field set to an invalid value: version FORMAT_VERSION + 1, grid
 * width 0, tempo TEMPO_MIN - 1, an extra top-level key, or (when there is a critter) one
 * critter id equal to nextCritterId. Only the objects on the path to the changed field are
 * copied, so the generated State itself is never modified.
 */
function brokenStateArb(): fc.Arbitrary<EncodeCase> {
  return stateSourcesArb().chain((s) => {
    const cases: fc.Arbitrary<EncodeCase>[] = [
      fc.constant(invalidCase('version', { ...s, version: FORMAT_VERSION + 1 })),
      fc.constant(invalidCase('width', { ...s, grid: { ...s.grid, width: 0 } })),
      fc.constant(invalidCase('tempo', { ...s, tempo: TEMPO_MIN - 1 })),
      fc
        .tuple(
          fc.string().filter((key) => key !== 'constructor' && !STATE_FIELDS.includes(key)),
          cloneableAnythingArb(),
        )
        .map(([key, extra]) => invalidCase('extra key', { ...s, [key]: extra })),
    ];
    if (s.critters.length > 0) {
      cases.push(
        fc.nat({ max: s.critters.length - 1 }).map((index) =>
          invalidCase('critter id', {
            ...s,
            critters: s.critters.map((critter, i) =>
              i === index ? { ...critter, id: s.nextCritterId } : critter,
            ),
          }),
        ),
      );
    }
    return fc.oneof(...cases);
  });
}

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

/** Where a State in Property 11 comes from. */
type SizeSource = 'stateArb()' | '64×64 with 64 critters' | 'Largest_Valid_State';

/** A valid State for Property 11, labeled with its source. */
interface SizeCase {
  readonly source: SizeSource;
  readonly state: State;
}

/**
 * States from stateArb() (grids up to 16×16) and, in about 1 draw in 5, a full-size 64×64 grid
 * with MAX_CRITTERS critters. A 64×64 State holds 4096 cells, so it gets the low weight to keep
 * the run short.
 */
function sizeCasesArb(): fc.Arbitrary<SizeCase> {
  const fullSize = stateArb({
    width: GRID_MAX_SIZE,
    height: GRID_MAX_SIZE,
    minCritters: MAX_CRITTERS,
    maxCritters: MAX_CRITTERS,
  });
  return fc.oneof(
    {
      arbitrary: stateArb().map((state): SizeCase => ({ source: 'stateArb()', state })),
      weight: 4,
    },
    {
      arbitrary: fullSize.map((state): SizeCase => ({ source: '64×64 with 64 critters', state })),
      weight: 1,
    },
  );
}

/** Requirement 10.1: a typical link is a 16×16 grid, at most 8 critters, and no specials. */
const TYPICAL_GRID_SIZE = 16;
const TYPICAL_MAX_CRITTERS = 8;
const TYPICAL_LINK_MAX_LENGTH = 2000;

/**
 * Typical States for Property 12: stateArb with the options from design.md, mixed half and half
 * with the same options at exactly TYPICAL_MAX_CRITTERS critters. Each critter adds bytes to the
 * payload, so 8 critters is the longest typical case, and the second source makes it come up
 * often instead of only when the critter count happens to land on the maximum.
 */
function typicalStateArb(): fc.Arbitrary<State> {
  const typical = {
    width: TYPICAL_GRID_SIZE,
    height: TYPICAL_GRID_SIZE,
    stretchFields: false,
  } as const;
  return fc.oneof(
    stateArb({ ...typical, maxCritters: TYPICAL_MAX_CRITTERS }),
    stateArb({ ...typical, minCritters: TYPICAL_MAX_CRITTERS, maxCritters: TYPICAL_MAX_CRITTERS }),
  );
}

describe('encodeState properties', () => {
  // **Validates: Requirements 2.5, 9.5**
  it('Feature: sharing, Property 8: Encode deterministik', () => {
    let differentPairs = 0;

    fc.assert(
      fc.property(stateSourcesArb(), stateSourcesArb(), (s, other) => {
        const first = encodeState(s);
        // A call on an independent State between the two calls on `s`: if encodeState carried
        // anything over from one call to the next, the second result for `s` would differ.
        const otherText = encodeState(other);
        const second = encodeState(s);

        const copy = jsonCopy(s);
        expect(copy).not.toBe(s);
        expect(copy).toStrictEqual(s);
        const fromCopy = encodeState(copy);

        expect(second).toBe(first);
        expect(fromCopy).toBe(first);
        // The calls on `s` in between do not change the result for `other` either.
        expect(encodeState(other)).toBe(otherText);

        if (otherText !== first) {
          differentPairs += 1;
        }
      }),
      { numRuns: 200 },
    );

    // The interleaved call is only a real check if it usually encodes a different State.
    expect(differentPairs).toBeGreaterThan(0);
  });

  // **Validates: Requirements 2.4**
  it('Feature: sharing, Property 9: Encode tidak mengubah argumennya', () => {
    let validCases = 0;
    let invalidCases = 0;

    const cases = fc.oneof(
      stateSourcesArb().map((value): EncodeCase => ({ kind: 'valid', value })),
      brokenStateArb(),
      cloneableAnythingArb().map((value) => invalidCase('fc.anything', value)),
    );

    fc.assert(
      fc.property(cases, (c) => {
        if (c.kind === 'valid') {
          // structuredClone keeps -0 and NaN, and toStrictEqual compares numbers with
          // Object.is, so any change to a field, an added key, or a removed key shows up.
          const copy = structuredClone(c.value);
          const text = encodeState(c.value);
          expect(typeof text).toBe('string');
          expect(c.value).toStrictEqual(copy);

          // Second check: any write to a frozen object throws a TypeError in strict mode,
          // which all ES modules use, so a write of an equal value that toStrictEqual cannot
          // see still fails here.
          expect(encodeState(deepFreeze(structuredClone(c.value)))).toBe(text);
          validCases += 1;
        } else {
          // Confirms the generator: every value on this branch must be rejected.
          expect(isValidState(c.value)).toBe(false);

          const copy = structuredClone(c.value);
          expect(() => encodeState(c.value as State)).toThrow(RangeError);
          expect(c.value).toStrictEqual(copy);

          // A write to the frozen copy would throw a TypeError instead of the RangeError.
          const frozen = deepFreeze(structuredClone(c.value));
          expect(() => encodeState(frozen as State)).toThrow(RangeError);
          invalidCases += 1;
        }
      }),
      { numRuns: 300 },
    );

    // Both the success path and the RangeError path must have been checked.
    expect(validCases).toBeGreaterThan(0);
    expect(invalidCases).toBeGreaterThan(0);
  });

  // **Validates: Requirements 7.5, 7.6, 10.2, 4.4**
  it('Feature: sharing, Property 11: Ukuran encode di dalam batas untuk setiap State valid', () => {
    // Share string and payload size of buildLargestValidState(), as checked in encode.test.ts.
    const LARGEST_SHARE_STRING_LENGTH = 32_287;
    const LARGEST_PAYLOAD_BYTES = 24_213;
    const PREFIX = 'v1.';

    const largest: SizeCase = { source: 'Largest_Valid_State', state: buildLargestValidState() };
    const seenSources = new Set<SizeSource>();
    let longestShareString = 0;
    let largestPayloadBytes = 0;

    fc.assert(
      fc.property(sizeCasesArb(), ({ source, state }) => {
        const text = encodeState(state);
        // Requirements 7.6 and 10.2: the share string fits the decodeState input limit.
        expect(text.length).toBeLessThanOrEqual(SHARE_MAX_INPUT_LENGTH);

        // Requirement 7.5, decoded side: decodeState cuts the prefix, and base64urlToBytes
        // allocates floor(n * 3 / 4) bytes for n payload characters before it reads any.
        expect(text.startsWith(PREFIX)).toBe(true);
        const payloadBytes = Math.floor(((text.length - PREFIX.length) * 3) / 4);
        expect(payloadBytes).toBeLessThanOrEqual(SHARE_MAX_DECODED_BYTES);

        // The same two limits, seen through decodeState itself.
        const decoded = decodeState(text);
        const reason = decoded.ok ? undefined : decoded.reason;
        expect(reason).not.toBe('too_long');
        expect(reason).not.toBe('too_large');

        seenSources.add(source);
        longestShareString = Math.max(longestShareString, text.length);
        largestPayloadBytes = Math.max(largestPayloadBytes, payloadBytes);
      }),
      // The example runs first and counts toward numRuns, so 100 random runs follow it.
      { examples: [[largest]], numRuns: 101 },
    );

    // Every source came up, and the injected Largest_Valid_State gave the largest link.
    expect([...seenSources].sort()).toEqual(
      ['stateArb()', '64×64 with 64 critters', 'Largest_Valid_State'].sort(),
    );
    expect(longestShareString).toBe(LARGEST_SHARE_STRING_LENGTH);
    expect(largestPayloadBytes).toBe(LARGEST_PAYLOAD_BYTES);
  });

  // **Validates: Requirements 10.1**
  it('Feature: sharing, Property 12: Link tipikal 16×16 tidak melebihi 2000 karakter', () => {
    // The typical-link estimate in design.md: with 8 critters the payload is at least 176 bytes
    // (header 6, colors 128, specialCount 1, critterCount 1, 8 critters × 5), which base64url
    // and the 'v1.' prefix turn into 238 characters. No 8-critter State encodes shorter.
    const SHORTEST_8_CRITTER_LINK = 238;

    let longestLink = 0;
    let fullCritterRuns = 0;

    fc.assert(
      fc.property(typicalStateArb(), (s) => {
        // Confirms the generator: every State here meets the condition of Requirement 10.1.
        expect(s.grid.width).toBe(TYPICAL_GRID_SIZE);
        expect(s.grid.height).toBe(TYPICAL_GRID_SIZE);
        expect(s.critters.length).toBeLessThanOrEqual(TYPICAL_MAX_CRITTERS);
        expect(s.grid.cells.some((cell) => 'special' in cell || 'portalPair' in cell)).toBe(false);

        const text = encodeState(s);
        expect(text.length).toBeLessThanOrEqual(TYPICAL_LINK_MAX_LENGTH);

        longestLink = Math.max(longestLink, text.length);
        if (s.critters.length === TYPICAL_MAX_CRITTERS) {
          fullCritterRuns += 1;
        }
      }),
      { numRuns: 200 },
    );

    // The longest typical case, 8 critters, came up, so the 2000-character bound was checked
    // where it is tightest, and the longest link reached the design.md estimate for that case.
    expect(fullCritterRuns).toBeGreaterThan(0);
    expect(longestLink).toBeGreaterThanOrEqual(SHORTEST_8_CRITTER_LINK);
  });
});
