// Unit tests for base64url.ts (Requirement 8): hand-computed vectors and the 1, 2, and 3 byte
// tails, rejection of characters outside the alphabet, 1-character tails, and non-zero leftover
// bits as 'malformed_payload', and the maxBytes gate as 'too_large'.

import { describe, expect, it } from 'vitest';
import { base64urlToBytes, bytesToBase64url } from '../../../src/core/share/base64url';
import { DecodeFailure } from '../../../src/core/share/failure';
import { SHARE_MAX_DECODED_BYTES } from '../../../src/core/share/limits';
import type { DecodeError } from '../../../src/core/share/types';

/** Bytes of an ASCII string, one byte per char code. */
function asciiBytes(text: string): Uint8Array {
  return Uint8Array.from(text, (char) => char.charCodeAt(0));
}

/** Calls `run`, checks that it throws a DecodeFailure, and returns its reason. */
function failureReason(run: () => unknown): DecodeError {
  let thrown: unknown;
  try {
    run();
  } catch (error) {
    thrown = error;
  }
  expect(thrown).toBeInstanceOf(DecodeFailure);
  return (thrown as DecodeFailure).reason;
}

// Written out by hand so the test does not depend on the module's own constant.
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

/** The 48 bytes whose base64url is ALPHABET: group k packs the sextets 4k..4k+3. */
function alphabetBytes(): Uint8Array {
  const bytes: number[] = [];
  for (let k = 0; k < 16; k++) {
    const s = 4 * k;
    const bits = s * 2 ** 18 + (s + 1) * 2 ** 12 + (s + 2) * 2 ** 6 + (s + 3);
    bytes.push(Math.floor(bits / 2 ** 16), Math.floor(bits / 2 ** 8) % 256, bits % 256);
  }
  return Uint8Array.from(bytes);
}

describe('bytesToBase64url and base64urlToBytes on known vectors', () => {
  it.each([
    { label: 'empty array', bytes: new Uint8Array(0), text: '' },
    { label: '[0x00]', bytes: Uint8Array.from([0x00]), text: 'AA' },
    { label: '[0x01]', bytes: Uint8Array.from([0x01]), text: 'AQ' },
    { label: '[0xff]', bytes: Uint8Array.from([0xff]), text: '_w' },
    { label: '[0x00, 0x00]', bytes: Uint8Array.from([0x00, 0x00]), text: 'AAA' },
    { label: '[0x00, 0x01]', bytes: Uint8Array.from([0x00, 0x01]), text: 'AAE' },
    { label: '[0xfb, 0xff]', bytes: Uint8Array.from([0xfb, 0xff]), text: '-_8' },
    { label: '[0xff, 0xfe]', bytes: Uint8Array.from([0xff, 0xfe]), text: '__4' },
    { label: '[0x00, 0x00, 0x00]', bytes: Uint8Array.from([0x00, 0x00, 0x00]), text: 'AAAA' },
    { label: '[0xff, 0xff, 0xff]', bytes: Uint8Array.from([0xff, 0xff, 0xff]), text: '____' },
    { label: '[0xfb, 0xef, 0xbe]', bytes: Uint8Array.from([0xfb, 0xef, 0xbe]), text: '----' },
    // RFC 4648 section 10 vectors, written in base64url without padding.
    { label: 'RFC 4648 "f"', bytes: asciiBytes('f'), text: 'Zg' },
    { label: 'RFC 4648 "fo"', bytes: asciiBytes('fo'), text: 'Zm8' },
    { label: 'RFC 4648 "foo"', bytes: asciiBytes('foo'), text: 'Zm9v' },
    { label: 'RFC 4648 "foob"', bytes: asciiBytes('foob'), text: 'Zm9vYg' },
    { label: 'RFC 4648 "fooba"', bytes: asciiBytes('fooba'), text: 'Zm9vYmE' },
    { label: 'RFC 4648 "foobar"', bytes: asciiBytes('foobar'), text: 'Zm9vYmFy' },
  ])('$label encodes to the expected text and decodes back', ({ bytes, text }) => {
    expect(bytesToBase64url(bytes)).toBe(text);
    expect(base64urlToBytes(text, bytes.length)).toStrictEqual(bytes);
  });

  it.each([
    { length: 0, chars: 0 },
    { length: 1, chars: 2 },
    { length: 2, chars: 3 },
    { length: 3, chars: 4 },
    { length: 4, chars: 6 },
    { length: 5, chars: 7 },
    { length: 6, chars: 8 },
  ])('$length bytes give $chars characters with no padding', ({ length, chars }) => {
    const bytes = Uint8Array.from({ length }, (_, i) => (i * 37 + 200) % 256);
    const text = bytesToBase64url(bytes);
    expect(text).toHaveLength(chars);
    expect(text).toMatch(/^[A-Za-z0-9_-]*$/);
    expect(base64urlToBytes(text, bytes.length)).toStrictEqual(bytes);
  });

  it('maps all 64 sextets to the alphabet in order, both ways', () => {
    const bytes = alphabetBytes();
    expect(Array.from(bytes.subarray(0, 6))).toEqual([0x00, 0x10, 0x83, 0x10, 0x51, 0x87]);
    expect(bytesToBase64url(bytes)).toBe(ALPHABET);
    expect(base64urlToBytes(ALPHABET, bytes.length)).toStrictEqual(bytes);
  });
});

describe('base64urlToBytes rejects characters outside the alphabet', () => {
  it.each([
    { label: "'+' in a full group", text: '+m9v' },
    { label: "'/' in a full group", text: 'Zm/v' },
    { label: "'+' in a 2-character tail", text: 'AAAA+A' },
    { label: "'/' in a 3-character tail", text: 'AAAAAA/' },
    { label: "'=' padding after a 1-byte group", text: 'Zg==' },
    { label: "'=' padding after a 2-byte group", text: 'Zm8=' },
    { label: 'a space', text: 'Zm9 ' },
    { label: 'a space between groups', text: 'Zm9v Zg' },
    { label: 'a newline', text: 'Zm9v\nZg' },
    { label: 'a tab', text: '\tAA' },
    { label: "'.'", text: 'Zm9.' },
    { label: 'NUL (U+0000)', text: 'AA\u0000' },
    { label: 'DEL (U+007F)', text: '\u007fAAA' },
    { label: 'U+0080, the first non-ASCII code unit', text: '\u0080AAA' },
    { label: "'é' (U+00E9)", text: 'Zm9\u00e9' },
    { label: 'U+0141, whose low byte is the code of A', text: 'Zm9v\u0141A' },
    { label: "fullwidth 'Ａ' (U+FF21)", text: 'Zm\uff21' },
    { label: 'an emoji (surrogate pair)', text: 'AA\u{1F383}' },
    { label: 'a lone high surrogate', text: 'AAA\ud83c' },
  ])('$label gives malformed_payload', ({ text }) => {
    // Lengths avoid a 1-character tail, so the reason comes from the character.
    expect(text.length % 4).not.toBe(1);
    expect(failureReason(() => base64urlToBytes(text, SHARE_MAX_DECODED_BYTES))).toBe(
      'malformed_payload',
    );
  });
});

describe('base64urlToBytes rejects a 1-character tail', () => {
  it.each(['A', 'Z', '_', 'AAAAA', 'Zm9vYmFyZ'])('%j gives malformed_payload', (text) => {
    expect(failureReason(() => base64urlToBytes(text, SHARE_MAX_DECODED_BYTES))).toBe(
      'malformed_payload',
    );
  });

  it('counts no byte for the 1-character tail, so it is malformed, not too_large', () => {
    // 'AAAAA' is one full group (3 bytes) plus a 1-character tail.
    expect(failureReason(() => base64urlToBytes('AAAAA', 3))).toBe('malformed_payload');
  });
});

describe('base64urlToBytes rejects non-zero leftover bits', () => {
  it.each([
    { text: 'AB', canonical: 'AA' },
    { text: 'AP', canonical: 'AA' },
    { text: 'Zh', canonical: 'Zg' },
    { text: 'AAB', canonical: 'AAA' },
    { text: 'AAD', canonical: 'AAA' },
    { text: 'Zm9', canonical: 'Zm8' },
    { text: 'Zm9vYh', canonical: 'Zm9vYg' },
    { text: 'Zm9vYmF', canonical: 'Zm9vYmE' },
  ])('$text gives malformed_payload, while $canonical is accepted', ({ text, canonical }) => {
    expect(failureReason(() => base64urlToBytes(text, SHARE_MAX_DECODED_BYTES))).toBe(
      'malformed_payload',
    );
    const bytes = base64urlToBytes(canonical, SHARE_MAX_DECODED_BYTES);
    expect(bytesToBase64url(bytes)).toBe(canonical);
  });
});

describe('base64urlToBytes maxBytes gate', () => {
  it.each([
    { text: 'AA', maxBytes: 0 },
    { text: 'Zm9v', maxBytes: 2 },
    { text: 'Zm9vYg', maxBytes: 3 },
    { text: 'Zm9vYmE', maxBytes: 4 },
    { text: 'Zm9vYmFy', maxBytes: 5 },
  ])('$text with maxBytes $maxBytes gives too_large', ({ text, maxBytes }) => {
    expect(failureReason(() => base64urlToBytes(text, maxBytes))).toBe('too_large');
  });

  it.each([
    { text: '', maxBytes: 0, bytes: new Uint8Array(0) },
    { text: 'AA', maxBytes: 1, bytes: Uint8Array.from([0x00]) },
    { text: 'Zm9v', maxBytes: 3, bytes: asciiBytes('foo') },
    { text: 'Zm9vYg', maxBytes: 4, bytes: asciiBytes('foob') },
    { text: 'Zm9vYmE', maxBytes: 5, bytes: asciiBytes('fooba') },
    { text: 'Zm9vYmFy', maxBytes: 6, bytes: asciiBytes('foobar') },
  ])('$text with maxBytes equal to its byte length is accepted', ({ text, maxBytes, bytes }) => {
    expect(base64urlToBytes(text, maxBytes)).toStrictEqual(bytes);
  });

  it.each([
    { label: "'+' characters", text: '++++', maxBytes: 2 },
    { label: "'=' padding", text: 'Zg==', maxBytes: 2 },
    { label: 'emoji', text: '\u{1F383}\u{1F383}', maxBytes: 2 },
    { label: 'a 1-character tail', text: 'AAAAA', maxBytes: 2 },
  ])('checks the size before the characters: $label gives too_large', ({ text, maxBytes }) => {
    expect(failureReason(() => base64urlToBytes(text, maxBytes))).toBe('too_large');
  });

  it('accepts exactly SHARE_MAX_DECODED_BYTES and rejects one byte more', () => {
    // 28 000 bytes = 9 333 full groups (27 999 bytes) + a 2-character tail (1 byte).
    expect(SHARE_MAX_DECODED_BYTES).toBe(28_000);
    const atLimit = 'A'.repeat(9_333 * 4 + 2);
    expect(base64urlToBytes(atLimit, SHARE_MAX_DECODED_BYTES)).toStrictEqual(
      new Uint8Array(SHARE_MAX_DECODED_BYTES),
    );
    const overLimit = 'A'.repeat(9_333 * 4 + 3);
    expect(failureReason(() => base64urlToBytes(overLimit, SHARE_MAX_DECODED_BYTES))).toBe(
      'too_large',
    );
  });
});
