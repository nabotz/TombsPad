// Unsigned base-128 varint: little-endian 7-bit groups, the high bit of each byte means
// "another byte follows". Values go up to Number.MAX_SAFE_INTEGER (2^53 - 1), which is beyond
// the 32-bit range of JavaScript bitwise operators, so this file uses only arithmetic
// (Math.floor, %, *, +). Internal module; not exported from index.ts.

import { fail } from './failure';

// Size of one 7-bit group (2^7).
const GROUP_BASE = 128;

// Continuation flag: the high bit of a byte (0x80). A byte >= this value has more bytes after it.
const CONTINUATION_FLAG = 0x80;

// 8 bytes x 7 bits = 56 bits, enough for 2^53 - 1. A ninth byte is never read.
const MAX_VARINT_BYTES = 8;

/**
 * Encodes `value` as the shortest varint (canonical form), 1 to 8 bytes.
 *
 * Precondition: `value` is an integer in 0..Number.MAX_SAFE_INTEGER. The encoder only sees valid
 * States, so a bad value is a bug in the caller and throws a RangeError instead of producing bytes.
 * `% 128` and `Math.floor(v / 128)` are exact for every safe integer.
 */
export function encodeVarint(value: number): number[] {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new RangeError(
      `encodeVarint: expected an integer in 0..Number.MAX_SAFE_INTEGER, got ${String(value)}`,
    );
  }
  const out: number[] = [];
  let rest = value;
  while (rest >= GROUP_BASE) {
    out.push((rest % GROUP_BASE) + CONTINUATION_FLAG);
    rest = Math.floor(rest / GROUP_BASE);
  }
  out.push(rest);
  return out;
}

/**
 * Reads one varint from `bytes` starting at `offset` and returns its value and the offset of the
 * byte after it. Fails with DecodeFailure('malformed_payload') when:
 * - `offset` is not a non-negative integer, or a byte would be read past the end of `bytes`;
 * - the 8th byte still has the continuation flag (a 9th byte is never read);
 * - the varint is over-long: 2 or more bytes and the last byte is 0x00 (e.g. [0x80, 0x00]);
 * - the value is greater than `max`.
 *
 * Precondition: `max` is an integer in 0..Number.MAX_SAFE_INTEGER. Callers pass per-field
 * constants, so a bad `max` is a bug and throws a RangeError.
 *
 * Exactness: `multiplier` is 128^i with i <= 7, so it is at most 2^49 and exact, and
 * `group * multiplier` (group <= 127) is a small integer times a power of two, which is also exact.
 * The loop keeps `value <= max <= MAX_SAFE_INTEGER`, so `max - value` is exact. The new group is
 * added only after checking `part <= max - value`, so `value + part` never passes `max` and never
 * rounds. Oversized input is rejected before any inexact sum exists.
 */
export function decodeVarint(
  bytes: Uint8Array,
  offset: number,
  max: number,
): { readonly value: number; readonly nextOffset: number } {
  if (!Number.isSafeInteger(max) || max < 0) {
    throw new RangeError(
      `decodeVarint: expected max in 0..Number.MAX_SAFE_INTEGER, got ${String(max)}`,
    );
  }
  if (!Number.isSafeInteger(offset) || offset < 0) {
    fail('malformed_payload');
  }

  let value = 0;
  let multiplier = 1;
  for (let i = 0; i < MAX_VARINT_BYTES; i += 1) {
    const position = offset + i;
    if (position >= bytes.length) {
      fail('malformed_payload');
    }
    const byte = bytes[position];
    const hasMore = byte >= CONTINUATION_FLAG;
    const group = hasMore ? byte - CONTINUATION_FLAG : byte;

    const part = group * multiplier;
    if (part > max - value) {
      fail('malformed_payload');
    }
    value += part;

    if (!hasMore) {
      // A multi-byte varint ending in 0x00 has a shorter form, so it is not canonical.
      if (i > 0 && byte === 0) {
        fail('malformed_payload');
      }
      return { value, nextOffset: position + 1 };
    }
    multiplier *= GROUP_BASE;
  }

  // The 8th byte still had the continuation flag.
  return fail('malformed_payload');
}
