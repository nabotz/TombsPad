import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { base64urlToBytes, bytesToBase64url } from '../../../src/core/share/base64url';
import { DecodeFailure } from '../../../src/core/share/failure';
import { SHARE_MAX_DECODED_BYTES } from '../../../src/core/share/index';
import type { DecodeError } from '../../../src/core/share/index';

/** Only characters of the base64url alphabet, which leaves out '=', '+', and '/'. */
const BASE64URL_PATTERN = /^[A-Za-z0-9_-]*$/;

/** Outcome of base64urlToBytes with a DecodeFailure caught and turned into its reason. */
type DecodeAttempt =
  | { readonly ok: true; readonly bytes: Uint8Array }
  | { readonly ok: false; readonly reason: DecodeError };

/**
 * Calls base64urlToBytes and returns its bytes, or the reason of the DecodeFailure it threw.
 * Any other thrown value is rethrown, so it still fails the property.
 */
function tryBase64urlToBytes(text: string, maxBytes: number): DecodeAttempt {
  try {
    return { ok: true, bytes: base64urlToBytes(text, maxBytes) };
  } catch (error) {
    if (error instanceof DecodeFailure) {
      return { ok: false, reason: error.reason };
    }
    throw error;
  }
}

/**
 * Byte arrays of three sizes: fc.uint8Array() with its default small lengths, arrays of up to
 * 4096 bytes, and arrays 2 bytes short of SHARE_MAX_DECODED_BYTES up to the limit itself. Each
 * source covers every tail (length mod 3 = 0, 1, 2). The near-limit source has the least weight
 * because it is the slowest to generate.
 */
function bytesArb(): fc.Arbitrary<Uint8Array> {
  return fc.oneof(
    { arbitrary: fc.uint8Array(), weight: 5 },
    { arbitrary: fc.uint8Array({ maxLength: 4096, size: 'max' }), weight: 4 },
    {
      arbitrary: fc.uint8Array({
        minLength: SHARE_MAX_DECODED_BYTES - 2,
        maxLength: SHARE_MAX_DECODED_BYTES,
      }),
      weight: 1,
    },
  );
}

/** True when no code unit of `text` belongs to the base64url alphabet. */
function isOutsideAlphabet(text: string): boolean {
  return /^[^A-Za-z0-9_-]+$/.test(text);
}

/**
 * One character outside the base64url alphabet: 1 code unit, or 2 for a surrogate pair. Mixes
 * the characters Requirement 8.2 names, whitespace, '.', non-ASCII samples (including a
 * surrogate pair and both kinds of lone surrogate), and single code points from fc.string.
 */
function invalidCharArb(): fc.Arbitrary<string> {
  return fc.oneof(
    fc.constantFrom(
      '+',
      '/',
      '=',
      ' ',
      '\t',
      '\n',
      '.',
      'é',
      '\u0080',
      '\u0141',
      '\u{1f383}', // jack-o'-lantern emoji, a surrogate pair
      '\ud83c', // lone high surrogate
      '\udf83', // lone low surrogate
    ),
    fc.string({ unit: 'binary-ascii', minLength: 1, maxLength: 1 }).filter(isOutsideAlphabet),
    fc.string({ unit: 'binary', minLength: 1, maxLength: 1 }).filter(isOutsideAlphabet),
  );
}

/** Up to 4 invalid characters, each with a raw position that is reduced modulo the text length. */
function editsArb(): fc.Arbitrary<readonly { readonly at: number; readonly char: string }[]> {
  return fc.array(fc.record({ at: fc.nat(), char: invalidCharArb() }), {
    minLength: 1,
    maxLength: 4,
  });
}

/**
 * Valid base64url of 1 to 48 bytes with characters overwritten by invalid ones of the same
 * length, so the text length (and its length mod 4) stays that of the valid text.
 */
function replacedTextArb(): fc.Arbitrary<string> {
  return fc
    .record({ bytes: fc.uint8Array({ minLength: 1, maxLength: 48 }), edits: editsArb() })
    .map(({ bytes, edits }) => {
      let text = bytesToBase64url(bytes);
      for (const { at, char } of edits) {
        // The valid text has at least 2 characters, so a 2-unit character always fits.
        const start = at % (text.length - char.length + 1);
        text = text.slice(0, start) + char + text.slice(start + char.length);
      }
      return text;
    });
}

/**
 * Valid base64url of 0 to 48 bytes with invalid characters inserted. When the length mod 4
 * would be 1, one more invalid character is inserted, which makes it 2 or 3.
 */
function insertedTextArb(): fc.Arbitrary<string> {
  return fc
    .record({
      bytes: fc.uint8Array({ maxLength: 48 }),
      edits: editsArb(),
      spare: fc.record({ at: fc.nat(), char: invalidCharArb() }),
    })
    .map(({ bytes, edits, spare }) => {
      let text = bytesToBase64url(bytes);
      const inserts = [...edits];
      const insertedLength = inserts.reduce((sum, { char }) => sum + char.length, 0);
      if ((text.length + insertedLength) % 4 === 1) {
        inserts.push(spare);
      }
      for (const { at, char } of inserts) {
        const start = at % (text.length + 1);
        text = text.slice(0, start) + char + text.slice(start);
      }
      return text;
    });
}

describe('base64url properties', () => {
  // **Validates: Requirements 8.1, 8.3**
  it('Feature: sharing, Property 6: Round trip base64url dan alfabet', () => {
    const runsPerTail = [0, 0, 0];
    let longestLength = 0;

    fc.assert(
      fc.property(bytesArb(), (bytes) => {
        runsPerTail[bytes.length % 3] += 1;
        longestLength = Math.max(longestLength, bytes.length);

        const text = bytesToBase64url(bytes);

        expect(text).toMatch(BASE64URL_PATTERN);
        expect(text).not.toContain('=');
        // Unpadded length: 4 characters per 3 bytes, and 2 or 3 for a 1- or 2-byte tail.
        expect(text).toHaveLength(Math.ceil((4 * bytes.length) / 3));

        // maxBytes equal to the byte count is the tightest limit that must still succeed.
        expect(tryBase64urlToBytes(text, bytes.length)).toStrictEqual({ ok: true, bytes });
      }),
      { numRuns: 200 },
    );

    for (const runs of runsPerTail) {
      expect(runs).toBeGreaterThan(0);
    }
    expect(longestLength).toBeGreaterThanOrEqual(SHARE_MAX_DECODED_BYTES - 2);
  });

  // **Validates: Requirements 8.2**
  it('Feature: sharing, Property 7: base64url menolak karakter di luar alfabet tanpa melempar ke pemanggil publik', () => {
    const runsPerKind = { replace: 0, insert: 0 };

    fc.assert(
      fc.property(
        fc.oneof(
          replacedTextArb().map((text) => ({ kind: 'replace' as const, text })),
          insertedTextArb().map((text) => ({ kind: 'insert' as const, text })),
        ),
        ({ kind, text }) => {
          runsPerKind[kind] += 1;

          // The size check runs first and a length mod 4 of 1 fails the tail check, so keep
          // both out of the way: texts stay under 80 characters, far below the size limit,
          // and the only cause left for the failure is the invalid character.
          expect(text).not.toMatch(BASE64URL_PATTERN);
          expect(text.length % 4).not.toBe(1);
          expect(text.length).toBeLessThan(80);

          expect(tryBase64urlToBytes(text, SHARE_MAX_DECODED_BYTES)).toStrictEqual({
            ok: false,
            reason: 'malformed_payload',
          });
        },
      ),
      { numRuns: 1000 },
    );

    expect(runsPerKind.replace).toBeGreaterThan(0);
    expect(runsPerKind.insert).toBeGreaterThan(0);
  });
});
