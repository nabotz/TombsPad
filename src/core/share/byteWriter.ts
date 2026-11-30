// Growing byte buffer for the encoder. format.ts writes the v1 payload through it, one byte or
// one varint at a time, then takes the result as a Uint8Array. A writer is created per
// encodePayload call, so its state never outlives one encode. Internal module; not exported
// from index.ts.

import { encodeVarint } from './varint';

// Largest value one byte holds.
const BYTE_MAX = 255;

export class ByteWriter {
  // Bytes written so far. A plain array grows cheaply; toBytes() packs it into a Uint8Array.
  readonly #bytes: number[] = [];

  /**
   * Appends one byte.
   *
   * Precondition: `value` is an integer in 0..255. The encoder only writes values from a valid
   * State, so a bad value is a bug in the caller and throws a RangeError. Without this check,
   * Uint8Array would silently wrap the value (256 → 0, -1 → 255, 1.5 → 1, NaN → 0) and produce
   * a corrupt link that still looks valid.
   */
  byte(value: number): void {
    if (!Number.isInteger(value) || value < 0 || value > BYTE_MAX) {
      throw new RangeError(`ByteWriter.byte: expected an integer in 0..255, got ${String(value)}`);
    }
    this.#bytes.push(value);
  }

  /**
   * Appends `value` as a canonical varint (1 to 8 bytes, see varint.ts).
   *
   * Precondition: `value` is an integer in 0..Number.MAX_SAFE_INTEGER; otherwise encodeVarint
   * throws a RangeError. encodeVarint builds the whole varint before anything is appended, so a
   * throw leaves the writer unchanged.
   */
  varint(value: number): void {
    this.#bytes.push(...encodeVarint(value));
  }

  /** Returns the bytes written so far as a new Uint8Array (a copy on every call). */
  toBytes(): Uint8Array {
    return Uint8Array.from(this.#bytes);
  }
}
