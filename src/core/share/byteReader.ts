// Bounded byte reader for the decoder. format.ts reads the v1 payload through it, one byte or
// one varint at a time. Every read checks the position against the buffer length and stops with
// DecodeFailure('malformed_payload') instead of reading past the end, so a truncated or hostile
// link never reaches undefined bytes. A reader is created per decodePayload call, so its state
// never outlives one decode. Internal module; not exported from index.ts.

import { fail } from './failure';
import { decodeVarint } from './varint';

export class ByteReader {
  // The payload being read. Kept by reference: the reader never copies or writes to it.
  readonly #bytes: Uint8Array;

  // Index of the next byte to read. Always in 0..#bytes.length.
  #offset = 0;

  constructor(bytes: Uint8Array) {
    this.#bytes = bytes;
  }

  /**
   * Reads the next byte (0..255) and moves past it.
   *
   * Fails with DecodeFailure('malformed_payload') when no byte is left. The position only moves
   * after a successful read, so a failure leaves it unchanged.
   */
  byte(): number {
    if (this.#offset >= this.#bytes.length) {
      fail('malformed_payload');
    }
    const value = this.#bytes[this.#offset];
    this.#offset += 1;
    return value;
  }

  /**
   * Reads the next canonical varint whose value is at most `max`, and moves past it.
   *
   * Fails with DecodeFailure('malformed_payload') for every case decodeVarint rejects: a read past
   * the end, a varint longer than 8 bytes, an over-long form, or a value greater than `max`.
   * decodeVarint throws before returning, so a failure leaves the position unchanged.
   *
   * Precondition: `max` is an integer in 0..Number.MAX_SAFE_INTEGER. Callers pass per-field
   * constants, so a bad `max` is a bug and decodeVarint throws a RangeError.
   */
  varint(max: number): number {
    const { value, nextOffset } = decodeVarint(this.#bytes, this.#offset, max);
    this.#offset = nextOffset;
    return value;
  }

  /** Returns true when every byte has been read. */
  atEnd(): boolean {
    return this.#offset >= this.#bytes.length;
  }
}
