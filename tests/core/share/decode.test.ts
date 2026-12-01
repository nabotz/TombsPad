// Unit tests for decode.ts (Requirements 3.3, 3.4, 4.4, 5.3, 5.4, 5.6, 5.7, 5.8, 5.9, 6.1, 7.1,
// 7.3): every boundary case of Requirement 11.5 and design.md, the order in which the reasons win,
// input normalization, and the Largest_Valid_State round trip.
//
// Failures are compared with toStrictEqual({ ok: false, reason }) and successes with
// toStrictEqual({ ok: true, state }), so a result with an extra key fails the test.

import { describe, expect, it } from 'vitest';
import {
  FORMAT_VERSION,
  GRID_MAX_SIZE,
  isValidState,
  MAX_CRITTERS,
  SEED_MAX,
  TEMPO_MAX,
} from '../../../src/core/model/index';
import type {
  Cell,
  ColorIndex,
  Critter,
  CritterType,
  Direction,
  Position,
  State,
} from '../../../src/core/model/index';
import { bytesToBase64url } from '../../../src/core/share/base64url';
import { encodePayload } from '../../../src/core/share/format';
import {
  decodeState,
  encodeState,
  SHARE_MAX_DECODED_BYTES,
  SHARE_MAX_INPUT_LENGTH,
} from '../../../src/core/share/index';
import type { DecodeError, DecodeResult } from '../../../src/core/share/index';

/**
 * Largest_Valid_State from "Perhitungan batas ukuran" in .kiro/specs/sharing/design.md: a 64×64
 * grid where every cell is a portal with a portalPair, 64 critters with 8-byte ids and both
 * counters at Number.MAX_SAFE_INTEGER, seed SEED_MAX, nextCritterId Number.MAX_SAFE_INTEGER, and
 * tempo TEMPO_MAX. Color, type, and direction values do not change the payload size (fixed-size
 * nibbles and bytes), so they cycle through every value for round-trip coverage.
 *
 * Self-contained, so it can be copied as-is into decode.test.ts and encode.prop.test.ts.
 */
function buildLargestValidState(): State {
  const size = GRID_MAX_SIZE;
  const colors: readonly ColorIndex[] = [0, 1, 2, 3, 4, 5, 6, 7];
  const types: readonly CritterType[] = ['ghost', 'pumpkin', 'bat', 'spider'];
  const directions: readonly Direction[] = ['up', 'down', 'left', 'right'];

  // Row-major, i = y * size + x. Each portal pairs with the mirrored cell, so every pair is
  // inside the grid. size - 1 - x is +0 at the edge, never -0.
  const cells = Array.from({ length: size * size }, (_, i): Cell => {
    const x = i % size;
    const y = Math.floor(i / size);
    return {
      colorIndex: colors[i % colors.length],
      special: 'portal',
      portalPair: { x: size - 1 - x, y: size - 1 - y },
    };
  });

  // Ids MAX_SAFE_INTEGER - 1 down to MAX_SAFE_INTEGER - 64: unique, below nextCritterId, and
  // above 2^49, so each takes an 8-byte varint. Positions are distinct, in columns 32..63 of
  // rows 62..63.
  const half = size / 2;
  const critters = Array.from({ length: MAX_CRITTERS }, (_, k): Critter => ({
    id: Number.MAX_SAFE_INTEGER - 1 - k,
    type: types[k % types.length],
    position: { x: size - 1 - (k % half), y: size - 1 - Math.floor(k / half) },
    direction: directions[Math.floor(k / types.length) % directions.length],
    counters: { slowBeatCounter: Number.MAX_SAFE_INTEGER, zigzagStep: Number.MAX_SAFE_INTEGER },
  }));

  return {
    version: FORMAT_VERSION,
    grid: { width: size, height: size, cells },
    critters,
    scaleId: 'phrygian',
    tempo: TEMPO_MAX,
    seed: SEED_MAX,
    nextCritterId: Number.MAX_SAFE_INTEGER,
  };
}

/** The failure result for `reason`: exactly the keys `ok` and `reason`. */
function rejected(reason: DecodeError): DecodeResult {
  return { ok: false, reason };
}

/** The state of an ok result. Throws with the reason otherwise, so the test fails clearly. */
function stateOf(result: DecodeResult): State {
  if (!result.ok) {
    throw new Error(`expected an ok result, got reason '${result.reason}'`);
  }
  return result.state;
}

/** Version_Prefix 'v1.' followed by the base64url of `bytes`, whether or not they are valid. */
function linkOf(bytes: readonly number[]): string {
  return 'v1.' + bytesToBase64url(Uint8Array.from(bytes));
}

/** Format v1 payload of `state` as a plain array. encodePayload does not call isValidState. */
function payloadOf(state: State): number[] {
  return Array.from(encodePayload(state));
}

/** Char codes of an ASCII string, one byte per character. */
function asciiBytes(text: string): number[] {
  return Array.from(text, (char) => char.charCodeAt(0));
}

/** Copy of `text` with the UTF-16 code unit at `index` replaced by `replacement`. */
function withCharAt(text: string, index: number, replacement: string): string {
  return text.slice(0, index) + replacement + text.slice(index + 1);
}

/**
 * Copy of `bytes` with the run `from` at `offset` replaced by `to`. Checks that `from` really is
 * at `offset` first, so a wrong offset fails the test instead of testing the wrong field.
 */
function replaced(
  bytes: readonly number[],
  offset: number,
  from: readonly number[],
  to: readonly number[],
): number[] {
  expect(bytes.slice(offset, offset + from.length), `bytes at offset ${offset}`).toStrictEqual(
    from,
  );
  return [...bytes.slice(0, offset), ...to, ...bytes.slice(offset + from.length)];
}

// 1×1 default State and its share string, both written out by hand (see encode.test.ts for the
// base64url arithmetic). Decoding the literal string tests decodeState without encodeState.
const ONE_BY_ONE: State = {
  version: FORMAT_VERSION,
  grid: { width: 1, height: 1, cells: [{ colorIndex: null }] },
  critters: [],
  scaleId: 'pentatonic_minor',
  tempo: 120,
  seed: 0,
  nextCritterId: 0,
};
const ONE_BY_ONE_LINK = 'v1.AAAAZAAAgAAA';
const ONE_BY_ONE_PAYLOAD = ONE_BY_ONE_LINK.slice('v1.'.length);

// 1×1 State whose link contains both '-' (sextet 62) and '_' (sextet 63), the two characters where
// base64url differs from standard base64 ('+' and '/'). seed 32 639 is the varint [0xff, 0xfe, 0x01],
// so the payload is [00 00 00 | 64 ff fe | 01 00 80 | 00 00] (11 bytes):
//   00 00 00 -> 'AAAA'
//   64 ff fe -> 011001|001111|111111|111110 -> 25, 15, 63, 62 -> 'ZP_-'
//   01 00 80 -> 000000|010000|000010|000000 -> 0, 16, 2, 0    -> 'AQCA'
//   00 00    -> 2-byte tail, leftover bits zero                -> 'AAA'
const DASH_UNDERSCORE: State = { ...ONE_BY_ONE, seed: 32_639 };
const DASH_UNDERSCORE_LINK = 'v1.AAAAZP_-AQCAAAA';

// 2×2 State that fills every payload section (same as format.test.ts). Its 26 payload bytes, by
// offset: 0-2 width-1, height-1, scaleId; 3-4 tempo; 5-6 seed; 7 nextCritterId 5; 8-9 colors;
// 10 specialCount 2; 11-14 cell 0 portal to (1, 1); 15-16 cell 3 tombstone; 17 critterCount 1;
// 18-25 the critter (id 4 at offset 21).
const TWO_BY_TWO: State = {
  version: FORMAT_VERSION,
  grid: {
    width: 2,
    height: 2,
    cells: [
      { colorIndex: null, special: 'portal', portalPair: { x: 1, y: 1 } },
      { colorIndex: 5 },
      { colorIndex: null },
      { colorIndex: null, special: 'tombstone' },
    ],
  },
  critters: [
    {
      id: 4,
      type: 'spider',
      position: { x: 1, y: 0 },
      direction: 'left',
      counters: { slowBeatCounter: 2, zigzagStep: 130 },
    },
  ],
  scaleId: 'phrygian',
  tempo: 200,
  seed: 300,
  nextCritterId: 5,
};

/** TWO_BY_TWO with the portalPair of cell 0 set to `pair`. */
function withPortalPair(pair: Position): State {
  const [, ...rest] = TWO_BY_TWO.grid.cells;
  return {
    ...TWO_BY_TWO,
    grid: {
      ...TWO_BY_TWO.grid,
      cells: [{ colorIndex: null, special: 'portal', portalPair: pair }, ...rest],
    },
  };
}

// Base64url of SHARE_MAX_DECODED_BYTES + 1 zero bytes: 37 335 'A's, which implies 28 001 bytes.
const OVERSIZED_PAYLOAD = bytesToBase64url(new Uint8Array(SHARE_MAX_DECODED_BYTES + 1));
// Base64url of exactly SHARE_MAX_DECODED_BYTES zero bytes: 37 334 'A's.
const LIMIT_SIZED_PAYLOAD = bytesToBase64url(new Uint8Array(SHARE_MAX_DECODED_BYTES));

describe('test fixtures', () => {
  it('are valid States', () => {
    for (const state of [ONE_BY_ONE, DASH_UNDERSCORE, TWO_BY_TWO, buildLargestValidState()]) {
      expect(isValidState(state)).toBe(true);
    }
  });

  it('encode to the hand-computed share strings', () => {
    expect(encodeState(ONE_BY_ONE)).toBe(ONE_BY_ONE_LINK);
    expect(encodeState(DASH_UNDERSCORE)).toBe(DASH_UNDERSCORE_LINK);
  });

  it('size the oversized payloads from SHARE_MAX_DECODED_BYTES', () => {
    expect(SHARE_MAX_DECODED_BYTES).toBe(28_000);
    expect(OVERSIZED_PAYLOAD).toBe('A'.repeat(37_335));
    expect(LIMIT_SIZED_PAYLOAD).toBe('A'.repeat(37_334));
  });
});

describe('decodeState on valid share strings', () => {
  it.each([
    { name: '1×1 default (hand-written string)', input: ONE_BY_ONE_LINK, state: ONE_BY_ONE },
    {
      name: "1×1 with '-' and '_' (hand-written string)",
      input: DASH_UNDERSCORE_LINK,
      state: DASH_UNDERSCORE,
    },
    { name: '2×2 with every section', input: encodeState(TWO_BY_TWO), state: TWO_BY_TWO },
  ])('$name: returns { ok: true, state } Deep_Equal to the State', ({ input, state }) => {
    expect(decodeState(input)).toStrictEqual({ ok: true, state });
  });
});

describe('decodeState normalization (Requirement 6.1)', () => {
  const link = encodeState(TWO_BY_TWO);

  it.each([
    { name: "a leading '#'", input: '#' + link },
    { name: 'two spaces on both ends', input: '  ' + link + '  ' },
    { name: 'a tab before and a newline after', input: '\t' + link + '\n' },
    { name: 'CR LF on both ends', input: '\r\n' + link + '\r\n' },
    { name: 'vertical tab and form feed on both ends', input: '\v\f' + link + '\f\v' },
    { name: "whitespace, then '#', then whitespace after", input: ' \t#' + link + ' \r' },
    { name: "a leading '#' and trailing spaces", input: '#' + link + '   ' },
  ])('ignores $name', ({ input }) => {
    expect(decodeState(input)).toStrictEqual({ ok: true, state: TWO_BY_TWO });
  });

  it.each([
    { name: "a second '#'", input: '##' + link, reason: 'bad_prefix' },
    { name: "whitespace after the '#'", input: '# ' + link, reason: 'bad_prefix' },
    { name: "a tab after the '#'", input: '#\t' + link, reason: 'bad_prefix' },
    { name: 'a leading NBSP (U+00A0)', input: '\u00a0' + link, reason: 'bad_prefix' },
    { name: 'a leading BOM (U+FEFF)', input: '\ufeff' + link, reason: 'bad_prefix' },
    { name: 'a trailing NBSP (U+00A0)', input: link + '\u00a0', reason: 'malformed_payload' },
  ] as const)('keeps $name, so it fails as $reason', ({ input, reason }) => {
    expect(decodeState(input)).toStrictEqual(rejected(reason));
  });
});

describe("decodeState rejects an empty input as 'empty'", () => {
  it.each([
    { name: 'the empty string', input: '' },
    { name: "'#' alone", input: '#' },
    { name: 'one space', input: ' ' },
    { name: 'three spaces', input: '   ' },
    { name: 'every ASCII whitespace character', input: ' \t\n\v\f\r' },
    { name: "'#' between spaces", input: ' # ' },
    { name: "'#' with trailing spaces", input: '#   ' },
    { name: "'#' between a tab and a newline", input: '\t#\n' },
  ])('$name', ({ input }) => {
    expect(decodeState(input)).toStrictEqual(rejected('empty'));
  });
});

describe("decodeState rejects a wrong Version_Prefix as 'bad_prefix'", () => {
  it.each([
    { name: "uppercase 'V1.'", input: 'V1.' + ONE_BY_ONE_PAYLOAD },
    { name: "leading zero 'v01.'", input: 'v01.' + ONE_BY_ONE_PAYLOAD },
    { name: "version zero 'v0.'", input: 'v0.' + ONE_BY_ONE_PAYLOAD },
    { name: "no dot 'v1'", input: 'v1' + ONE_BY_ONE_PAYLOAD },
    { name: "no digits 'v.'", input: 'v.' + ONE_BY_ONE_PAYLOAD },
    { name: "a sign 'v-1.'", input: 'v-1.' + ONE_BY_ONE_PAYLOAD },
    { name: "a comma 'v1,'", input: 'v1,' + ONE_BY_ONE_PAYLOAD },
    { name: "a space 'v 1.'", input: 'v 1.' + ONE_BY_ONE_PAYLOAD },
    { name: "a fullwidth digit 'v\uff11.'", input: 'v\uff11.' + ONE_BY_ONE_PAYLOAD },
    { name: "a doubled 'vv1.'", input: 'vv1.' + ONE_BY_ONE_PAYLOAD },
    { name: "no 'v' ('1.')", input: '1.' + ONE_BY_ONE_PAYLOAD },
    { name: 'the payload without a prefix', input: ONE_BY_ONE_PAYLOAD },
    { name: 'a character before the prefix', input: 'x' + ONE_BY_ONE_LINK },
    { name: "'v' alone", input: 'v' },
    { name: "'v1' alone", input: 'v1' },
    { name: "'##' alone", input: '##' },
    { name: 'NBSP alone', input: '\u00a0' },
    { name: 'a JSON State', input: JSON.stringify(ONE_BY_ONE) },
  ])('$name', ({ input }) => {
    expect(decodeState(input)).toStrictEqual(rejected('bad_prefix'));
  });
});

describe("decodeState rejects another Format_Version as 'unsupported_version'", () => {
  it.each([
    { name: 'v2', version: '2' },
    { name: 'v9', version: '9' },
    { name: 'v10', version: '10' },
    { name: 'v11', version: '11' },
    { name: 'v1000', version: '1000' },
    { name: 'v99999999999999999999 (above Number.MAX_SAFE_INTEGER)', version: '9'.repeat(20) },
  ])('$name followed by a valid v1 payload', ({ version }) => {
    expect(decodeState('v' + version + '.' + ONE_BY_ONE_PAYLOAD)).toStrictEqual(
      rejected('unsupported_version'),
    );
  });

  it("applies normalization first ('#' and whitespace around a v2 link)", () => {
    expect(decodeState(' #v2.' + ONE_BY_ONE_PAYLOAD + '\n')).toStrictEqual(
      rejected('unsupported_version'),
    );
  });
});

describe("decodeState rejects a payload that is not canonical base64url as 'malformed_payload'", () => {
  it.each([
    { name: "'v1.' with an empty payload", input: 'v1.' },
    { name: "'#v1.' with an empty payload", input: '#v1.' },
    { name: "'v1.' between spaces", input: ' v1. ' },
    { name: "a second dot ('v1..')", input: 'v1..' + ONE_BY_ONE_PAYLOAD },
    { name: "a second prefix ('v1.v1.')", input: 'v1.' + ONE_BY_ONE_LINK },
    { name: "a version with a minor part ('v1.5.')", input: 'v1.5.' + ONE_BY_ONE_PAYLOAD },
  ])('$name', ({ input }) => {
    expect(decodeState(input)).toStrictEqual(rejected('malformed_payload'));
  });

  // Index 7 is the 'Z' of 'v1.AAAAZAAAgAAA'. Each replacement keeps the length, so the character is
  // the only thing wrong.
  it.each([
    { name: "'!'", char: '!' },
    { name: "'.'", char: '.' },
    { name: "'~'", char: '~' },
    { name: "'%'", char: '%' },
    { name: "'#'", char: '#' },
    { name: "padding '='", char: '=' },
    { name: "standard base64 '+'", char: '+' },
    { name: "standard base64 '/'", char: '/' },
    { name: 'a space', char: ' ' },
    { name: 'a tab', char: '\t' },
    { name: 'U+0000', char: '\u0000' },
    { name: 'U+007F', char: '\u007f' },
    { name: "'é' (U+00E9)", char: '\u00e9' },
    { name: 'NBSP (U+00A0)', char: '\u00a0' },
    { name: 'U+0100', char: '\u0100' },
    { name: 'a lone surrogate (U+D800)', char: '\ud800' },
  ])('a payload character replaced by $name', ({ char }) => {
    expect(decodeState(withCharAt(ONE_BY_ONE_LINK, 7, char))).toStrictEqual(
      rejected('malformed_payload'),
    );
  });

  it("'+' and '/' in place of '-' and '_' (the standard base64 alphabet)", () => {
    expect(decodeState(DASH_UNDERSCORE_LINK.replace('-', '+'))).toStrictEqual(
      rejected('malformed_payload'),
    );
    expect(decodeState(DASH_UNDERSCORE_LINK.replace('_', '/'))).toStrictEqual(
      rejected('malformed_payload'),
    );
    // The same bytes in padded standard base64.
    expect(decodeState('v1.AAAAZP/+AQCAAAA=')).toStrictEqual(rejected('malformed_payload'));
  });

  it("'=' padding after a valid payload", () => {
    // 11 bytes: standard base64 would end in one '='.
    expect(decodeState(DASH_UNDERSCORE_LINK + '=')).toStrictEqual(rejected('malformed_payload'));
    expect(decodeState(ONE_BY_ONE_LINK + '==')).toStrictEqual(rejected('malformed_payload'));
  });

  it('a 1-character tail, which no byte count gives', () => {
    expect(decodeState(ONE_BY_ONE_LINK + 'A')).toStrictEqual(rejected('malformed_payload'));
  });

  it('non-zero leftover bits in the last character', () => {
    // 'AAA' carries 2 bytes and 2 leftover bits; 'AAB' sets one of them.
    expect(
      decodeState(withCharAt(DASH_UNDERSCORE_LINK, DASH_UNDERSCORE_LINK.length - 1, 'B')),
    ).toStrictEqual(rejected('malformed_payload'));
  });

  it.each([
    { name: '1×1', link: ONE_BY_ONE_LINK },
    { name: "1×1 with '-' and '_'", link: DASH_UNDERSCORE_LINK },
    { name: '2×2 with every section', link: encodeState(TWO_BY_TWO) },
  ])('$name: every truncation of the payload', ({ link }) => {
    for (let end = 'v1.'.length; end < link.length; end++) {
      expect(decodeState(link.slice(0, end)), `first ${end} characters`).toStrictEqual(
        rejected('malformed_payload'),
      );
    }
  });
});

describe("decodeState rejects valid base64url of bytes that are not a v1 payload as 'malformed_payload'", () => {
  it.each([
    { name: 'one byte 0xff (width byte above 63)', bytes: [0xff] },
    { name: 'the bytes de ad be ef', bytes: [0xde, 0xad, 0xbe, 0xef] },
    { name: "the ASCII bytes of 'Hello, world!'", bytes: asciiBytes('Hello, world!') },
    { name: 'the ASCII bytes of a JSON State', bytes: asciiBytes(JSON.stringify(ONE_BY_ONE)) },
    {
      name: '100 zero bytes (bytes left after the last critter)',
      bytes: new Array<number>(100).fill(0),
    },
    {
      name: 'a fixed pseudo-random run of 64 bytes',
      bytes: Array.from({ length: 64 }, (_, i) => (i * 167 + 13) % 256),
    },
  ])('$name', ({ bytes }) => {
    expect(decodeState(linkOf(bytes))).toStrictEqual(rejected('malformed_payload'));
  });

  it('a JSON State after the prefix, as text', () => {
    expect(decodeState('v1.' + JSON.stringify(ONE_BY_ONE))).toStrictEqual(
      rejected('malformed_payload'),
    );
  });
});

describe("decodeState rejects non-canonical v1 payloads as 'malformed_payload'", () => {
  const payload = payloadOf(TWO_BY_TWO);

  it.each([
    {
      name: 'an over-long varint (nextCritterId 5 as [0x85, 0x00])',
      offset: 7,
      from: [0x05],
      to: [0x85, 0x00],
    },
    {
      name: 'an over-long varint (tempo offset 180 as [0xb4, 0x81, 0x00])',
      offset: 3,
      from: [0xb4, 0x01],
      to: [0xb4, 0x81, 0x00],
    },
    {
      name: 'special indices out of order (cell 3 before cell 0)',
      offset: 11,
      from: [0x00, 0x04, 0x01, 0x01, 0x03, 0x00],
      to: [0x03, 0x00, 0x00, 0x04, 0x01, 0x01],
    },
    { name: 'a duplicate special index', offset: 15, from: [0x03], to: [0x00] },
  ])('$name', ({ offset, from, to }) => {
    expect(decodeState(linkOf(replaced(payload, offset, from, to)))).toStrictEqual(
      rejected('malformed_payload'),
    );
  });

  it('a byte left after the last critter', () => {
    expect(decodeState(linkOf([...payload, 0x00]))).toStrictEqual(rejected('malformed_payload'));
  });
});

// encodePayload writes these States without calling isValidState, and their bytes pass every
// canonical rule. Only the isValidState gate in decodeState can reject them (Requirement 7.3).
describe("decodeState rejects a canonical payload that breaks a cross-field rule as 'invalid_state'", () => {
  const [critter] = TWO_BY_TWO.critters;

  it.each([
    { name: 'a critter id equal to nextCritterId', state: { ...TWO_BY_TWO, nextCritterId: 4 } },
    { name: 'a critter id above nextCritterId', state: { ...TWO_BY_TWO, nextCritterId: 0 } },
    {
      name: 'duplicate critter ids',
      state: { ...TWO_BY_TWO, critters: [critter, { ...critter, position: { x: 0, y: 1 } }] },
    },
    { name: 'a portalPair at x = width', state: withPortalPair({ x: 2, y: 1 }) },
    { name: 'a portalPair at y = 255', state: withPortalPair({ x: 1, y: 255 }) },
  ])('$name', ({ state }) => {
    expect(isValidState(state)).toBe(false);
    expect(decodeState(linkOf(payloadOf(state)))).toStrictEqual(rejected('invalid_state'));
  });
});

describe("decodeState rejects input longer than SHARE_MAX_INPUT_LENGTH as 'too_long'", () => {
  const max = SHARE_MAX_INPUT_LENGTH;

  it.each([
    { name: "'A' repeated", input: 'A'.repeat(max + 1) },
    { name: "'v1.' and base64url", input: 'v1.' + 'A'.repeat(max - 2) },
    { name: 'whitespace only', input: ' '.repeat(max + 1) },
    { name: "a bad prefix 'V1.'", input: 'V1.' + 'A'.repeat(max - 2) },
    { name: "an unsupported version 'v2.'", input: 'v2.' + 'A'.repeat(max - 2) },
    { name: 'a valid link padded with spaces', input: ONE_BY_ONE_LINK.padEnd(max + 1) },
    {
      name: "a valid '#' link padded with spaces",
      input: ('#' + ONE_BY_ONE_LINK).padStart(max + 1),
    },
    // 20 001 emoji are 40 002 UTF-16 code units: the limit counts code units.
    { name: 'emoji (two code units each)', input: '\u{1f383}'.repeat(max / 2 + 1) },
  ])('$name', ({ input }) => {
    expect(input.length).toBeGreaterThan(max);
    expect(decodeState(input)).toStrictEqual(rejected('too_long'));
  });

  // Exactly SHARE_MAX_INPUT_LENGTH is allowed, so the next check decides.
  it.each([
    { name: 'whitespace only', input: ' '.repeat(max), expected: rejected('empty') },
    {
      name: 'a valid link padded with spaces',
      input: ONE_BY_ONE_LINK.padEnd(max),
      expected: { ok: true, state: ONE_BY_ONE },
    },
    {
      name: "a bad prefix 'V1.'",
      input: 'V1.' + 'A'.repeat(max - 3),
      expected: rejected('bad_prefix'),
    },
    { name: 'emoji', input: '\u{1f383}'.repeat(max / 2), expected: rejected('bad_prefix') },
    {
      name: "'v1.' and base64url",
      input: 'v1.' + 'A'.repeat(max - 3),
      expected: rejected('too_large'),
    },
  ])('accepts exactly SHARE_MAX_INPUT_LENGTH characters: $name', ({ input, expected }) => {
    expect(input).toHaveLength(max);
    expect(decodeState(input)).toStrictEqual(expected);
  });
});

describe("decodeState rejects a payload above SHARE_MAX_DECODED_BYTES as 'too_large'", () => {
  it.each([
    { name: '37 335 characters (28 001 bytes)', input: 'v1.' + OVERSIZED_PAYLOAD },
    { name: '37 336 characters (28 002 bytes)', input: 'v1.' + 'A'.repeat(37_336) },
  ])('$name', ({ input }) => {
    expect(decodeState(input)).toStrictEqual(rejected('too_large'));
  });

  it('allows exactly SHARE_MAX_DECODED_BYTES, so the payload parser decides', () => {
    // 28 000 zero bytes read as a 1×1 State followed by leftover bytes.
    expect(decodeState('v1.' + LIMIT_SIZED_PAYLOAD)).toStrictEqual(rejected('malformed_payload'));
  });

  it('counts the payload after trimming whitespace', () => {
    // Untrimmed, the 8 spaces would push the implied size to 28 006 bytes.
    expect(decodeState('v1.' + LIMIT_SIZED_PAYLOAD + ' '.repeat(8))).toStrictEqual(
      rejected('malformed_payload'),
    );
  });
});

describe("decodeState rejects a value that is not a string as 'not_a_string'", () => {
  const values: readonly { readonly name: string; readonly value: unknown }[] = [
    { name: 'a number', value: 42 },
    { name: 'zero', value: 0 },
    { name: 'NaN', value: Number.NaN },
    { name: 'a boolean', value: true },
    { name: 'null', value: null },
    { name: 'undefined', value: undefined },
    { name: 'an empty object', value: {} },
    { name: 'an object without a prototype', value: Object.create(null) },
    { name: 'an object whose toString returns a link', value: { toString: () => ONE_BY_ONE_LINK } },
    { name: 'a String object holding a link', value: new String(ONE_BY_ONE_LINK) },
    { name: 'an array holding a link', value: [ONE_BY_ONE_LINK] },
    { name: 'a bigint', value: 1n },
    { name: 'a symbol', value: Symbol(ONE_BY_ONE_LINK) },
    { name: 'an arrow function', value: () => ONE_BY_ONE_LINK },
    { name: 'a function', value: function link() {} },
    { name: 'a decoded State', value: ONE_BY_ONE },
  ];

  it.each(values)('$name', ({ value }) => {
    expect(decodeState(value)).toStrictEqual(rejected('not_a_string'));
  });
});

describe('decodeState reason precedence', () => {
  const max = SHARE_MAX_INPUT_LENGTH;

  it.each([
    {
      name: "'too_long' before 'bad_prefix'",
      input: 'V1.' + '!'.repeat(max - 2),
      reason: 'too_long',
    },
    { name: "'too_long' before 'empty'", input: ' '.repeat(max + 1), reason: 'too_long' },
    { name: "'empty' before 'bad_prefix'", input: '\t#\r\n', reason: 'empty' },
    {
      name: "'bad_prefix' before the payload",
      input: 'V1.' + '!!!',
      reason: 'bad_prefix',
    },
    {
      name: "'unsupported_version' before an empty payload",
      input: 'v2.',
      reason: 'unsupported_version',
    },
    {
      name: "'unsupported_version' before 'malformed_payload'",
      input: 'v2.!!!',
      reason: 'unsupported_version',
    },
    {
      name: "'unsupported_version' before 'too_large'",
      input: 'v2.' + OVERSIZED_PAYLOAD,
      reason: 'unsupported_version',
    },
    {
      name: "'unsupported_version' before 'invalid_state'",
      input: 'v2.' + linkOf(payloadOf({ ...TWO_BY_TWO, nextCritterId: 4 })).slice('v1.'.length),
      reason: 'unsupported_version',
    },
    {
      name: "'too_large' before a bad character at the end",
      input: 'v1.' + OVERSIZED_PAYLOAD + '!',
      reason: 'too_large',
    },
    {
      name: "'too_large' before a bad character at the start",
      input: 'v1.!' + OVERSIZED_PAYLOAD,
      reason: 'too_large',
    },
  ] as const)('$name', ({ input, reason }) => {
    expect(decodeState(input)).toStrictEqual(rejected(reason));
  });
});

describe('decodeState results', () => {
  it.each([
    { name: 'a valid link', input: ONE_BY_ONE_LINK },
    { name: 'a malformed link', input: 'v1.!' },
    { name: 'an empty string', input: '' },
    { name: 'a non-string', input: 42 },
  ])('$name: every call returns a new, equal object', ({ input }) => {
    const first = decodeState(input);
    const second = decodeState(input);
    expect(second).toStrictEqual(first);
    expect(second).not.toBe(first);
  });

  it('every call on a valid link returns a new State', () => {
    const link = encodeState(TWO_BY_TWO);
    const first = stateOf(decodeState(link));
    const second = stateOf(decodeState(link));
    expect(second).toStrictEqual(first);
    expect(second).not.toBe(first);
    expect(second.grid).not.toBe(first.grid);
    expect(second.critters).not.toBe(first.critters);
    expect(first).not.toBe(TWO_BY_TWO);
  });
});

describe('decodeState on the Largest_Valid_State (Requirement 4.4)', () => {
  it("round-trips without 'too_long' or 'too_large'", () => {
    const largest = buildLargestValidState();
    const link = encodeState(largest);
    expect(link).toHaveLength(32_287);
    expect(link.length).toBeLessThanOrEqual(SHARE_MAX_INPUT_LENGTH);
    expect(decodeState(link)).toStrictEqual({ ok: true, state: largest });
  });

  it("round-trips with a '#' and whitespace up to exactly SHARE_MAX_INPUT_LENGTH", () => {
    const largest = buildLargestValidState();
    const input = ('#' + encodeState(largest)).padEnd(SHARE_MAX_INPUT_LENGTH);
    expect(input).toHaveLength(SHARE_MAX_INPUT_LENGTH);
    expect(decodeState(input)).toStrictEqual({ ok: true, state: largest });
  });
});
