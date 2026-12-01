import { describe, expect, it } from 'vitest';
import { ByteReader } from '../../../src/core/share/byteReader';
import { ByteWriter } from '../../../src/core/share/byteWriter';
import { DecodeFailure } from '../../../src/core/share/failure';
import type { DecodeError } from '../../../src/core/share/types';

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

/** Checks that `run` throws DecodeFailure('malformed_payload'). */
function expectMalformed(run: () => unknown): void {
  expectDecodeFailure(run, 'malformed_payload');
}

/** Returns `count` copies of `byte`. */
function repeat(byte: number, count: number): number[] {
  return Array.from({ length: count }, () => byte);
}

/** Returns a reader over a new Uint8Array holding `bytes`. */
function readerOf(bytes: readonly number[]): ByteReader {
  return new ByteReader(Uint8Array.from(bytes));
}

// Canonical varints computed by hand: little-endian 7-bit groups, high bit set on every byte
// except the last.
const VARINT_VECTORS: readonly { readonly value: number; readonly bytes: readonly number[] }[] = [
  { value: 0, bytes: [0x00] },
  { value: 127, bytes: [0x7f] },
  { value: 128, bytes: [0x80, 0x01] },
  { value: 300, bytes: [0xac, 0x02] },
  { value: 16_384, bytes: [0x80, 0x80, 0x01] },
  { value: 2 ** 32 - 1, bytes: [0xff, 0xff, 0xff, 0xff, 0x0f] },
  { value: Number.MAX_SAFE_INTEGER, bytes: [...repeat(0xff, 7), 0x0f] },
];

describe('ByteReader on an empty buffer', () => {
  it('is at the end immediately', () => {
    expect(readerOf([]).atEnd()).toBe(true);
  });

  it('fails byte() and varint() with malformed_payload and stays at the end', () => {
    const reader = readerOf([]);
    expectMalformed(() => reader.byte());
    expectMalformed(() => reader.varint(MAX));
    expect(reader.atEnd()).toBe(true);
  });
});

describe('ByteReader.byte', () => {
  it('reads bytes in order and reports atEnd only after the last one', () => {
    const bytes = [0x00, 0x7f, 0x80, 0xff];
    const reader = readerOf(bytes);
    for (const expected of bytes) {
      expect(reader.atEnd()).toBe(false);
      expect(reader.byte()).toBe(expected);
    }
    expect(reader.atEnd()).toBe(true);
  });

  it('fails with malformed_payload on every call past the end', () => {
    const reader = readerOf([0x2a]);
    expect(reader.byte()).toBe(0x2a);
    expectMalformed(() => reader.byte());
    expectMalformed(() => reader.byte());
    expect(reader.atEnd()).toBe(true);
  });
});

describe('ByteReader.varint', () => {
  it.each(VARINT_VECTORS)('reads $value and moves past exactly its bytes', ({ value, bytes }) => {
    // The trailing 0x5a shows the reader stopped right after the varint.
    const reader = readerOf([...bytes, 0x5a]);
    expect(reader.varint(MAX)).toBe(value);
    expect(reader.atEnd()).toBe(false);
    expect(reader.byte()).toBe(0x5a);
    expect(reader.atEnd()).toBe(true);
  });

  it('reads consecutive varints in order and reports atEnd only after the last one', () => {
    const reader = readerOf(VARINT_VECTORS.flatMap(({ bytes }) => bytes));
    for (const { value } of VARINT_VECTORS) {
      expect(reader.atEnd()).toBe(false);
      expect(reader.varint(MAX)).toBe(value);
    }
    expect(reader.atEnd()).toBe(true);
  });

  // The reader sits after a leading 0x07 when the bad varint is read. Reading the remaining bytes
  // one by one afterwards proves the failed varint() did not move the position.
  it.each([
    { name: 'truncated [0x80]', bytes: [0x80] },
    { name: 'truncated [0xff, 0xff]', bytes: [0xff, 0xff] },
    { name: 'truncated 7 of 8 bytes', bytes: repeat(0xff, 7) },
    { name: 'over-long [0x80, 0x00]', bytes: [0x80, 0x00] },
    { name: 'over-long 300 [0xac, 0x82, 0x00]', bytes: [0xac, 0x82, 0x00] },
    { name: 'continuation flag on the 8th byte', bytes: [...repeat(0x80, 8), 0x01] },
  ])('rejects $name with malformed_payload and keeps the position', ({ bytes }) => {
    const reader = readerOf([0x07, ...bytes]);
    expect(reader.byte()).toBe(0x07);
    expectMalformed(() => reader.varint(MAX));
    for (const expected of bytes) {
      expect(reader.byte()).toBe(expected);
    }
    expect(reader.atEnd()).toBe(true);
  });

  it.each([
    { value: 1, bytes: [0x01] },
    { value: 300, bytes: [0xac, 0x02] },
    { value: Number.MAX_SAFE_INTEGER, bytes: [...repeat(0xff, 7), 0x0f] },
  ])(
    'rejects $value when max is one less, then reads it when max equals it',
    ({ value, bytes }) => {
      const reader = readerOf(bytes);
      expectMalformed(() => reader.varint(value - 1));
      expect(reader.atEnd()).toBe(false);
      expect(reader.varint(value)).toBe(value);
      expect(reader.atEnd()).toBe(true);
    },
  );

  // A bad max is a bug in the caller (format.ts passes per-field constants), so it throws a
  // RangeError instead of a DecodeFailure. The position must still stay where it was.
  it.each([-1, 0.5, Number.NaN, 2 ** 53])(
    'throws RangeError for max = %s and keeps the position',
    (max) => {
      const reader = readerOf([0xac, 0x02]);
      expect(() => reader.varint(max)).toThrow(RangeError);
      expect(reader.varint(MAX)).toBe(300);
      expect(reader.atEnd()).toBe(true);
    },
  );
});

describe('ByteReader with ByteWriter output', () => {
  // A mixed sequence of writes, read back with the matching reads in the same order.
  const OPS: readonly { readonly kind: 'byte' | 'varint'; readonly value: number }[] = [
    { kind: 'byte', value: 0x01 },
    { kind: 'varint', value: 300 },
    { kind: 'byte', value: 0xff },
    { kind: 'varint', value: 0 },
    { kind: 'varint', value: Number.MAX_SAFE_INTEGER },
    { kind: 'byte', value: 0x00 },
    { kind: 'varint', value: 128 },
    { kind: 'byte', value: 0x80 },
  ];

  /** Writes OPS with a ByteWriter and returns the bytes. */
  function writeOps(): Uint8Array {
    const writer = new ByteWriter();
    for (const { kind, value } of OPS) {
      if (kind === 'byte') {
        writer.byte(value);
      } else {
        writer.varint(value);
      }
    }
    return writer.toBytes();
  }

  /** Reads one value the way `kind` was written. */
  function readOp(reader: ByteReader, kind: 'byte' | 'varint'): number {
    return kind === 'byte' ? reader.byte() : reader.varint(MAX);
  }

  it('reads back every written value in order', () => {
    const reader = new ByteReader(writeOps());
    for (const { kind, value } of OPS) {
      expect(reader.atEnd()).toBe(false);
      expect(readOp(reader, kind)).toBe(value);
    }
    expect(reader.atEnd()).toBe(true);
  });

  it('leaves the input array unchanged after successful and failed reads', () => {
    const bytes = writeOps();
    const copy = bytes.slice();
    const reader = new ByteReader(bytes);

    // OPS[1] is varint 300: a too-small max fails, then the same varint reads with a valid max.
    expect(reader.byte()).toBe(0x01);
    expectMalformed(() => reader.varint(299));
    for (const { kind, value } of OPS.slice(1)) {
      expect(readOp(reader, kind)).toBe(value);
    }
    expectMalformed(() => reader.byte());
    expectMalformed(() => reader.varint(MAX));

    expect(bytes).toStrictEqual(copy);
  });
});
