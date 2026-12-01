import { describe, expect, it } from 'vitest';
import { DecodeFailure } from '../../../src/core/share/failure';
import type { DecodeError } from '../../../src/core/share/types';
import { decodeVarint, encodeVarint } from '../../../src/core/share/varint';

const MAX = Number.MAX_SAFE_INTEGER;

/** Runs `run` and checks that it throws a DecodeFailure with exactly `reason`. */
function expectDecodeFailure(run: () => unknown, reason: DecodeError): void {
  let thrown: unknown;
  try {
    run();
  } catch (error) {
    thrown = error;
  }
  expect(thrown, `expected DecodeFailure('${reason}')`).toBeInstanceOf(DecodeFailure);
  if (thrown instanceof DecodeFailure) {
    expect(thrown.reason).toBe(reason);
  }
}

/** Checks that decoding `bytes` at `offset` with `max` fails with 'malformed_payload'. */
function expectMalformed(bytes: readonly number[], offset = 0, max = MAX): void {
  expectDecodeFailure(() => decodeVarint(Uint8Array.from(bytes), offset, max), 'malformed_payload');
}

/** Returns `count` copies of `byte`. */
function repeat(byte: number, count: number): number[] {
  return Array.from({ length: count }, () => byte);
}

// Canonical encodings: little-endian 7-bit groups, high bit set on every byte except the last.
const KNOWN_VECTORS: readonly { readonly value: number; readonly bytes: readonly number[] }[] = [
  { value: 0, bytes: [0x00] },
  { value: 1, bytes: [0x01] },
  { value: 127, bytes: [0x7f] },
  { value: 128, bytes: [0x80, 0x01] },
  { value: 300, bytes: [0xac, 0x02] },
  { value: 16_383, bytes: [0xff, 0x7f] },
  { value: 16_384, bytes: [0x80, 0x80, 0x01] },
  { value: 2 ** 32 - 1, bytes: [0xff, 0xff, 0xff, 0xff, 0x0f] },
  { value: Number.MAX_SAFE_INTEGER, bytes: [...repeat(0xff, 7), 0x0f] },
];

describe('encodeVarint', () => {
  it.each(KNOWN_VECTORS)('encodes $value as the canonical bytes', ({ value, bytes }) => {
    expect(encodeVarint(value)).toEqual(bytes);
  });

  it('uses 8 bytes for Number.MAX_SAFE_INTEGER', () => {
    expect(encodeVarint(Number.MAX_SAFE_INTEGER)).toHaveLength(8);
  });

  it.each([0, 1, 64, 127])('uses 1 byte for the small value %d', (value) => {
    expect(encodeVarint(value)).toHaveLength(1);
  });

  it.each([-1, 0.5, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, 2 ** 53])(
    'throws RangeError for %d',
    (value) => {
      expect(() => encodeVarint(value)).toThrow(RangeError);
    },
  );
});

describe('decodeVarint', () => {
  it.each(KNOWN_VECTORS)('round trips $value', ({ value, bytes }) => {
    const decoded = decodeVarint(Uint8Array.from(encodeVarint(value)), 0, MAX);
    expect(decoded.value).toBe(value);
    expect(decoded.nextOffset).toBe(bytes.length);
  });

  it('accepts the single byte [0x00] as 0', () => {
    expect(decodeVarint(Uint8Array.of(0x00), 0, MAX)).toEqual({ value: 0, nextOffset: 1 });
  });

  it('reads at a non-zero offset and stops after the varint', () => {
    const bytes = Uint8Array.of(0xaa, 0xac, 0x02, 0x07, 0xff);
    expect(decodeVarint(bytes, 1, MAX)).toEqual({ value: 300, nextOffset: 3 });
    expect(decodeVarint(bytes, 3, MAX)).toEqual({ value: 7, nextOffset: 4 });
  });

  it.each([
    { name: '[0x80, 0x00] (over-long zero)', bytes: [0x80, 0x00] },
    { name: '[0x81, 0x00] (over-long 1)', bytes: [0x81, 0x00] },
    { name: '[0xff, 0x80, 0x00] (over-long 127)', bytes: [0xff, 0x80, 0x00] },
    { name: '7 x 0x80 then 0x00 (8-byte over-long zero)', bytes: [...repeat(0x80, 7), 0x00] },
  ])('rejects the over-long form $name', ({ bytes }) => {
    expectMalformed(bytes);
  });

  it('rejects an 8th byte that still has the continuation flag', () => {
    expectMalformed([...repeat(0x80, 8), 0x01]);
    expectMalformed(repeat(0x80, 8));
  });

  it('rejects a varint encoding exactly 2^53', () => {
    // Groups 0 x 7 then 16: 16 * 128^7 = 2^4 * 2^49 = 2^53.
    expectMalformed([...repeat(0x80, 7), 0x10]);
  });

  it.each([0, 127, 280, 2 ** 32 - 1])('accepts max = %d itself and rejects max + 1', (max) => {
    expect(decodeVarint(Uint8Array.from(encodeVarint(max)), 0, max).value).toBe(max);
    expectMalformed(encodeVarint(max + 1), 0, max);
  });

  it.each([
    { name: 'empty bytes', bytes: [], offset: 0 },
    { name: 'offset equal to the length', bytes: [0x01], offset: 1 },
    { name: 'offset beyond the length', bytes: [0x01, 0x02], offset: 5 },
    { name: 'negative offset', bytes: [0x01], offset: -1 },
    { name: 'fractional offset', bytes: [0x01, 0x02], offset: 0.5 },
    { name: 'NaN offset', bytes: [0x01], offset: Number.NaN },
  ])('rejects a read outside bytes: $name', ({ bytes, offset }) => {
    expectMalformed(bytes, offset);
  });

  it.each([
    { name: '[0x80]', bytes: [0x80], offset: 0 },
    { name: '[0xff, 0xff]', bytes: [0xff, 0xff], offset: 0 },
    { name: '[0x05, 0x80] at offset 1', bytes: [0x05, 0x80], offset: 1 },
  ])('rejects a truncated varint $name', ({ bytes, offset }) => {
    expectMalformed(bytes, offset);
  });

  it.each([-1, 0.5, Number.NaN, 2 ** 53])('throws RangeError for max = %d', (max) => {
    expect(() => decodeVarint(Uint8Array.of(0x00), 0, max)).toThrow(RangeError);
  });
});
