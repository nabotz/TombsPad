// Property test for encodeVarint and decodeVarint (Property 14 in design.md).
//
// fc.nat({ max: Number.MAX_SAFE_INTEGER }) draws uniformly, so almost every value takes 7 or 8
// bytes. valueArb() therefore picks a byte length first and then a value of that length, and
// adds the boundary values between lengths, so every length from 1 to 8 comes up.

import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { DecodeFailure } from '../../../src/core/share/failure';
import type { DecodeError } from '../../../src/core/share/index';
import { decodeVarint, encodeVarint } from '../../../src/core/share/varint';

const NUM_RUNS = 500;

const MAX = Number.MAX_SAFE_INTEGER;

/** Most bytes a varint of a value up to 2^53 - 1 takes: ceil(53 / 7). */
const MAX_VARINT_BYTES = 8;

/** High bit of a varint byte: another byte follows. */
const CONTINUATION_FLAG = 0x80;

/** Most random bytes placed before and after the varint in the buffer check. */
const MAX_PADDING_BYTES = 16;

/**
 * For each length 1..8, the smallest and largest value whose varint has that many bytes:
 * 128^(length - 1) to 128^length - 1, with 0 as the smallest 1-byte value. 128^8 - 1 rounds to
 * 2^56 in floating point, which is still above Number.MAX_SAFE_INTEGER, so Math.min caps the
 * 8-byte band at Number.MAX_SAFE_INTEGER.
 */
const LENGTH_BANDS = Array.from({ length: MAX_VARINT_BYTES }, (_, index) => {
  const length = index + 1;
  return {
    min: length === 1 ? 0 : 128 ** (length - 1),
    max: Math.min(128 ** length - 1, MAX),
  };
});

/**
 * Both ends of every band (0, 127, 128, 16 383, 16 384, ..., 2^49, Number.MAX_SAFE_INTEGER),
 * plus SEED_MAX (2^32 - 1) and the value after it.
 */
const BOUNDARY_VALUES: readonly number[] = [
  ...LENGTH_BANDS.flatMap(({ min, max }) => [min, max]),
  2 ** 32 - 1,
  2 ** 32,
];

/**
 * Integer in 0..Number.MAX_SAFE_INTEGER. Two thirds of the draws pick a byte length and then a
 * value with that length, one sixth are boundary values, and one sixth are uniform over the
 * whole range.
 */
function valueArb(): fc.Arbitrary<number> {
  return fc.oneof(
    {
      arbitrary: fc.oneof(...LENGTH_BANDS.map(({ min, max }) => fc.integer({ min, max }))),
      weight: 4,
    },
    { arbitrary: fc.constantFrom(...BOUNDARY_VALUES), weight: 1 },
    { arbitrary: fc.nat({ max: MAX }), weight: 1 },
  );
}

/** Fewest bytes that hold `n`: one per 7 bits of its binary form, and 1 byte for 0. */
function minimalLength(n: number): number {
  const bitLength = n === 0 ? 0 : n.toString(2).length;
  return Math.max(1, Math.ceil(bitLength / 7));
}

/**
 * Checks that `run` throws a DecodeFailure with exactly `reason`. Returning normally or
 * throwing anything else, such as a RangeError, fails the check.
 */
function expectDecodeFailure(run: () => unknown, reason: DecodeError): void {
  let threw = false;
  let caught: unknown = undefined;
  try {
    run();
  } catch (error) {
    threw = true;
    caught = error;
  }
  expect(threw, `expected DecodeFailure('${reason}')`).toBe(true);
  expect(caught).toBeInstanceOf(DecodeFailure);
  expect((caught as DecodeFailure).reason).toBe(reason);
}

describe('varint properties', () => {
  // **Validates: Requirements 4.2, 9.5**
  it('Feature: sharing, Property 14: Round trip dan kanonik varint', () => {
    const runsPerLength = new Map<number, number>();
    const paddingArb = fc.uint8Array({ maxLength: MAX_PADDING_BYTES });

    fc.assert(
      fc.property(valueArb(), paddingArb, paddingArb, (n, prefix, suffix) => {
        // The generator itself must give what the property is about.
        expect(Number.isSafeInteger(n) && n >= 0).toBe(true);

        const encoded = encodeVarint(n);

        // Written form: the minimal length, at most 8 bytes, each byte 0..255, and only the last
        // byte without the continuation flag.
        expect(encoded).toHaveLength(minimalLength(n));
        expect(encoded.length).toBeLessThanOrEqual(MAX_VARINT_BYTES);
        const last = encoded.length - 1;
        encoded.forEach((byte, index) => {
          expect(Number.isInteger(byte) && byte >= 0 && byte <= 0xff).toBe(true);
          expect(byte >= CONTINUATION_FLAG).toBe(index < last);
        });
        runsPerLength.set(encoded.length, (runsPerLength.get(encoded.length) ?? 0) + 1);

        // Round trip at offset 0 with the widest max.
        const bytes = Uint8Array.from(encoded);
        expect(decodeVarint(bytes, 0, MAX)).toStrictEqual({ value: n, nextOffset: encoded.length });

        // Round trip inside a buffer: the prefix is skipped by the offset, and reading stops at
        // the last varint byte, so the suffix is never read.
        const buffer = Uint8Array.from([...prefix, ...encoded, ...suffix]);
        expect(decodeVarint(buffer, prefix.length, MAX)).toStrictEqual({
          value: n,
          nextOffset: prefix.length + encoded.length,
        });

        // max = n is the tightest limit that still succeeds; max = n - 1 is rejected.
        expect(decodeVarint(bytes, 0, n).value).toBe(n);
        if (n > 0) {
          expectDecodeFailure(() => decodeVarint(bytes, 0, n - 1), 'malformed_payload');
        }

        // Over-long form of the same value: set the continuation flag on the last byte and
        // append 0x00. For an 8-byte varint this gives 9 bytes, which the 8-byte limit rejects.
        const overLong = Uint8Array.from([
          ...encoded.slice(0, last),
          encoded[last] + CONTINUATION_FLAG,
          0x00,
        ]);
        expectDecodeFailure(() => decodeVarint(overLong, 0, MAX), 'malformed_payload');
      }),
      { numRuns: NUM_RUNS },
    );

    // Every byte length from 1 to 8 must have come up.
    for (let length = 1; length <= MAX_VARINT_BYTES; length += 1) {
      expect(runsPerLength.get(length) ?? 0, `runs with ${length}-byte varints`).toBeGreaterThan(0);
    }
  });
});
