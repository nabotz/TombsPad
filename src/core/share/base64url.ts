// base64url (RFC 4648 section 5) without padding, written by hand so the core needs no
// btoa/atob, Buffer, or TextEncoder. Bitwise operators are safe here: they only combine
// groups of at most 24 bits (three bytes).

import { fail } from './failure';
import { BASE64URL_ALPHABET } from './limits';

// Char code (0..127) to sextet value 0..63, or -1 for characters outside the alphabet.
// Codes >= 128 are rejected before indexing, so the table never needs more entries.
const DECODE_TABLE: readonly number[] = Object.freeze(
  Array.from({ length: 128 }, (_, code) => BASE64URL_ALPHABET.indexOf(String.fromCharCode(code))),
);

/**
 * Encodes `bytes` as base64url without `=` padding. Each 3-byte group gives 4 characters;
 * a trailing group of 1 or 2 bytes gives 2 or 3 characters. Unused low bits are zero.
 */
export function bytesToBase64url(bytes: Uint8Array): string {
  const fullEnd = bytes.length - (bytes.length % 3);
  const parts: string[] = [];
  for (let i = 0; i < fullEnd; i += 3) {
    const bits = (bytes[i] << 16) | (bytes[i + 1] << 8) | bytes[i + 2];
    parts.push(
      sextetChar(bits >> 18),
      sextetChar((bits >> 12) & 63),
      sextetChar((bits >> 6) & 63),
      sextetChar(bits & 63),
    );
  }
  const rest = bytes.length - fullEnd;
  if (rest === 1) {
    const bits = bytes[fullEnd] << 4;
    parts.push(sextetChar(bits >> 6), sextetChar(bits & 63));
  } else if (rest === 2) {
    const bits = (bytes[fullEnd] << 10) | (bytes[fullEnd + 1] << 2);
    parts.push(sextetChar(bits >> 12), sextetChar((bits >> 6) & 63), sextetChar(bits & 63));
  }
  return parts.join('');
}

/**
 * Decodes unpadded base64url `text` into bytes. Only the canonical form is accepted, so each
 * byte sequence has exactly one accepted text.
 *
 * Fails through DecodeFailure (never a plain Error):
 * - 'too_large' when the byte length implied by `text.length` exceeds `maxBytes`. This is
 *   checked before the output buffer is allocated, so no buffer larger than `maxBytes` exists.
 * - 'malformed_payload' for a character outside the alphabet (including '=', '+', '/', spaces,
 *   and any non-ASCII code unit), a 1-character tail, or non-zero leftover bits in a 2- or
 *   3-character tail.
 *
 * `text` is untrusted; `maxBytes` is a trusted constant from the caller.
 */
export function base64urlToBytes(text: string, maxBytes: number): Uint8Array {
  const fullGroups = Math.floor(text.length / 4);
  const tail = text.length % 4;
  // Tails of 2 and 3 characters carry 1 and 2 bytes. A 1-character tail is invalid and
  // counts 0 here, then fails as malformed below.
  const byteLength = fullGroups * 3 + (tail === 0 ? 0 : tail - 1);
  if (byteLength > maxBytes) {
    fail('too_large');
  }
  if (tail === 1) {
    fail('malformed_payload');
  }

  const bytes = new Uint8Array(byteLength);
  let t = 0;
  let b = 0;
  for (let group = 0; group < fullGroups; group++) {
    const bits =
      (sextetAt(text, t) << 18) |
      (sextetAt(text, t + 1) << 12) |
      (sextetAt(text, t + 2) << 6) |
      sextetAt(text, t + 3);
    bytes[b] = bits >> 16;
    bytes[b + 1] = (bits >> 8) & 0xff;
    bytes[b + 2] = bits & 0xff;
    t += 4;
    b += 3;
  }
  if (tail === 2) {
    // 12 bits: one byte plus 4 leftover bits that must be zero.
    const bits = (sextetAt(text, t) << 6) | sextetAt(text, t + 1);
    if ((bits & 0x0f) !== 0) {
      fail('malformed_payload');
    }
    bytes[b] = bits >> 4;
  } else if (tail === 3) {
    // 18 bits: two bytes plus 2 leftover bits that must be zero.
    const bits = (sextetAt(text, t) << 12) | (sextetAt(text, t + 1) << 6) | sextetAt(text, t + 2);
    if ((bits & 0x03) !== 0) {
      fail('malformed_payload');
    }
    bytes[b] = bits >> 10;
    bytes[b + 1] = (bits >> 2) & 0xff;
  }
  return bytes;
}

/** Alphabet character for a sextet value 0..63. */
function sextetChar(value: number): string {
  return BASE64URL_ALPHABET.charAt(value);
}

/** Sextet value 0..63 of the character at `index`, or fails as 'malformed_payload'. */
function sextetAt(text: string, index: number): number {
  const code = text.charCodeAt(index);
  const value = code < DECODE_TABLE.length ? DECODE_TABLE[code] : -1;
  if (value < 0) {
    fail('malformed_payload');
  }
  return value;
}
