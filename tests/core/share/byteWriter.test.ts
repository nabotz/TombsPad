import { describe, expect, it } from 'vitest';
import { ByteWriter } from '../../../src/core/share/byteWriter';
import { encodeVarint } from '../../../src/core/share/varint';

/** Returns `count` copies of `byte`. */
function repeat(byte: number, count: number): number[] {
  return Array.from({ length: count }, () => byte);
}

// Bytes held by prefilledWriter(): 0x2a, then varint 300 = [0xac, 0x02].
const PREFILLED_BYTES: readonly number[] = [0x2a, 0xac, 0x02];

/** Returns a writer that already holds PREFILLED_BYTES, so a failed write has bytes to keep. */
function prefilledWriter(): ByteWriter {
  const writer = new ByteWriter();
  writer.byte(0x2a);
  writer.varint(300);
  return writer;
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

describe('ByteWriter.toBytes', () => {
  it('returns an empty Uint8Array for a new writer', () => {
    const bytes = new ByteWriter().toBytes();
    expect(bytes).toBeInstanceOf(Uint8Array);
    expect(bytes).toHaveLength(0);
  });

  it('returns a Uint8Array with the written content and length', () => {
    const bytes = prefilledWriter().toBytes();
    expect(bytes).toBeInstanceOf(Uint8Array);
    expect(bytes).toHaveLength(PREFILLED_BYTES.length);
    expect(bytes).toStrictEqual(Uint8Array.from(PREFILLED_BYTES));
  });

  it('returns a new copy on every call', () => {
    const writer = prefilledWriter();
    const first = writer.toBytes();
    const second = writer.toBytes();
    expect(first).not.toBe(second);

    // Mutating a returned array does not reach the writer.
    first[0] = 0xff;
    expect(writer.toBytes()).toStrictEqual(Uint8Array.from(PREFILLED_BYTES));

    // A later write does not reach an earlier copy.
    writer.byte(0x07);
    expect(second).toStrictEqual(Uint8Array.from(PREFILLED_BYTES));
    expect(writer.toBytes()).toStrictEqual(Uint8Array.from([...PREFILLED_BYTES, 0x07]));
  });
});

describe('ByteWriter.byte', () => {
  it('appends exactly one byte per call', () => {
    const writer = new ByteWriter();
    writer.byte(0x07);
    expect(writer.toBytes()).toStrictEqual(Uint8Array.of(0x07));
    writer.byte(0xc8);
    expect(writer.toBytes()).toStrictEqual(Uint8Array.of(0x07, 0xc8));
  });

  it.each([0, 255])('accepts the boundary value %s', (value) => {
    const writer = new ByteWriter();
    writer.byte(value);
    expect(writer.toBytes()).toStrictEqual(Uint8Array.of(value));
  });

  it.each([256, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY])(
    'throws RangeError for %s and leaves the buffer unchanged',
    (value) => {
      const writer = prefilledWriter();
      expect(() => writer.byte(value)).toThrow(RangeError);
      expect(writer.toBytes()).toStrictEqual(Uint8Array.from(PREFILLED_BYTES));
    },
  );
});

describe('ByteWriter.varint', () => {
  it.each(VARINT_VECTORS)('appends $value as the canonical bytes', ({ value, bytes }) => {
    const writer = new ByteWriter();
    writer.varint(value);
    expect(writer.toBytes()).toStrictEqual(Uint8Array.from(bytes));
  });

  it('appends the same bytes as encodeVarint', () => {
    const values = [0, 1, 127, 128, 300, 16_383, 16_384, 2 ** 32 - 1, Number.MAX_SAFE_INTEGER];
    for (const value of values) {
      const writer = prefilledWriter();
      writer.varint(value);
      expect(writer.toBytes(), `varint(${String(value)})`).toStrictEqual(
        Uint8Array.from([...PREFILLED_BYTES, ...encodeVarint(value)]),
      );
    }
  });

  it.each([-1, 0.5, Number.MAX_SAFE_INTEGER + 1, Number.NaN])(
    'throws RangeError for %s and leaves the buffer unchanged',
    (value) => {
      const writer = prefilledWriter();
      expect(() => writer.varint(value)).toThrow(RangeError);
      expect(writer.toBytes()).toStrictEqual(Uint8Array.from(PREFILLED_BYTES));
    },
  );
});

describe('ByteWriter mixed writes', () => {
  it('keeps byte() and varint() writes in call order', () => {
    const writer = new ByteWriter();
    writer.byte(0x01);
    writer.varint(300);
    writer.byte(0xff);
    writer.varint(0);
    writer.varint(128);
    writer.byte(0x00);
    expect(writer.toBytes()).toStrictEqual(
      Uint8Array.of(0x01, 0xac, 0x02, 0xff, 0x00, 0x80, 0x01, 0x00),
    );
  });
});
