// Property tests for decodeState (design.md "Correctness Properties"). The helpers at the top
// are shared by every property in this file.

import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  FORMAT_VERSION,
  GRID_MAX_SIZE,
  GRID_MIN_SIZE,
  isValidState,
  MAX_CRITTERS,
  SEED_MAX,
} from '../../../src/core/model/index';
import type { Critter, State } from '../../../src/core/model/index';
import { base64urlToBytes, bytesToBase64url } from '../../../src/core/share/base64url';
import {
  decodeState,
  encodeState,
  SHARE_MAX_DECODED_BYTES,
  SHARE_MAX_INPUT_LENGTH,
} from '../../../src/core/share/index';
import type { DecodeError, DecodeResult } from '../../../src/core/share/index';
import { BASE64URL_ALPHABET, VERSION_PREFIX } from '../../../src/core/share/limits';
import { stateArb } from '../model/arbitraries';

const NUM_RUNS = 200;

/** A Share_String for Format_Version 1: the prefix 'v1.' and then only base64url characters. */
const SHARE_STRING_PATTERN = /^v1\.[A-Za-z0-9_-]*$/;

/** Largest width and height of a crowded State, so many critters share few cells. */
const CROWDED_GRID_MAX_SIZE = 4;

/** Fewest critters of a crowded State: one more than the default maxCritters of stateArb. */
const CROWDED_MIN_CRITTERS = 9;

/** The ASCII whitespace that decodeState trims from both ends (Requirement 6.1). */
const ASCII_WHITESPACE = [' ', '\t', '\n', '\v', '\f', '\r'] as const;

/** 9 to MAX_CRITTERS critters on a grid of at most 4 × 4, so many critters share a cell. */
function crowdedStateArb(): fc.Arbitrary<State> {
  const side = fc.integer({ min: GRID_MIN_SIZE, max: CROWDED_GRID_MAX_SIZE });
  return fc
    .tuple(side, side)
    .chain(([width, height]) =>
      stateArb({ width, height, minCritters: CROWDED_MIN_CRITTERS, maxCritters: MAX_CRITTERS }),
    );
}

/**
 * A State whose width and height are each GRID_MIN_SIZE or GRID_MAX_SIZE: 1 × 1, 1 × 64,
 * 64 × 1, or 64 × 64, so the largest grid side and the largest grid come up.
 */
function edgeSizeStateArb(): fc.Arbitrary<State> {
  const side = fc.constantFrom(GRID_MIN_SIZE, GRID_MAX_SIZE);
  return fc.tuple(side, side).chain(([width, height]) => stateArb({ width, height }));
}

/** What toExtremes does to the critter at one index. */
interface CritterExtremes {
  readonly maxCounters: boolean;
  readonly largeId: boolean;
}

/**
 * `state` with seed = SEED_MAX and nextCritterId = Number.MAX_SAFE_INTEGER. The critter at
 * index i gets both counters at Number.MAX_SAFE_INTEGER when `choices[i].maxCounters`, and the
 * id Number.MAX_SAFE_INTEGER - 1 - i when `choices[i].largeId`. stateArb draws ids from 0 to
 * 999, so the large ids stay unique, and all of them are below the new nextCritterId.
 */
function toExtremes(state: State, choices: ReadonlyArray<CritterExtremes>): State {
  const critters = state.critters.map((critter, i): Critter => {
    const { maxCounters, largeId } = choices[i];
    return {
      ...critter,
      ...(largeId ? { id: Number.MAX_SAFE_INTEGER - 1 - i } : {}),
      ...(maxCounters
        ? {
            counters: {
              slowBeatCounter: Number.MAX_SAFE_INTEGER,
              zigzagStep: Number.MAX_SAFE_INTEGER,
            },
          }
        : {}),
    };
  });
  return { ...state, critters, seed: SEED_MAX, nextCritterId: Number.MAX_SAFE_INTEGER };
}

/** A State from stateArb() or crowdedStateArb() with the largest values, see toExtremes. */
function extremesStateArb(): fc.Arbitrary<State> {
  const choice = fc.record({ maxCounters: fc.boolean(), largeId: fc.boolean() });
  return fc
    .tuple(
      fc.oneof(stateArb(), crowdedStateArb()),
      fc.array(choice, { minLength: MAX_CRITTERS, maxLength: MAX_CRITTERS }),
    )
    .map(([state, choices]) => toExtremes(state, choices));
}

/**
 * Valid State for the share module: stateArb() with the stretch fields (special, portalPair,
 * counters), stateArb({ stretchFields: false }) without them, crowded States with more than 8
 * critters, States with a side of GRID_MAX_SIZE (now and then 64 × 64), and States with the
 * largest seed, nextCritterId, ids, and counters. The 64 × 64 grids are the slowest to build
 * and compare, so their source has a small weight.
 */
function validStateArb(): fc.Arbitrary<State> {
  return fc.oneof(
    { arbitrary: stateArb(), weight: 4 },
    { arbitrary: stateArb({ stretchFields: false }), weight: 2 },
    { arbitrary: crowdedStateArb(), weight: 1 },
    { arbitrary: edgeSizeStateArb(), weight: 1 },
    { arbitrary: extremesStateArb(), weight: 2 },
  );
}

/** A Share_String made by encodeState from a State of validStateArb(). */
function linkArb(): fc.Arbitrary<string> {
  return validStateArb().map(encodeState);
}

/**
 * What surrounds a Share_String in one decode call: ASCII whitespace, an optional '#', the
 * string, then ASCII whitespace. The '#' comes after the leading whitespace because decodeState
 * trims first and then strips at most one leading '#'.
 */
interface Affix {
  readonly leading: string;
  readonly hash: boolean;
  readonly trailing: string;
}

function affixArb(): fc.Arbitrary<Affix> {
  const whitespace = fc.string({ unit: fc.constantFrom(...ASCII_WHITESPACE), maxLength: 4 });
  return fc.record({ leading: whitespace, hash: fc.boolean(), trailing: whitespace });
}

function withAffix(text: string, { leading, hash, trailing }: Affix): string {
  return leading + (hash ? '#' : '') + text + trailing;
}

/** True when `text` holds ASCII whitespace other than the space. */
function hasControlWhitespace(text: string): boolean {
  return /[\t\n\v\f\r]/.test(text);
}

/**
 * Deep copy through JSON. Valid_State has no -0, NaN, or undefined field, so the copy is a
 * separate object tree that is Deep_Equal to `state`.
 */
function jsonCopy(state: State): State {
  return JSON.parse(JSON.stringify(state)) as State;
}

/** How often each case of Property 1 came up over one fc.assert run. */
interface RoundTripCoverage {
  extremes: number;
  statesWithCritters: number;
  maxSizeSides: number;
  specialCells: number;
  portalPairs: number;
  critterCounters: number;
  maxCounters: number;
  largeIds: number;
  affixesWithHash: number;
  affixesWithControlWhitespace: number;
}

function emptyRoundTripCoverage(): RoundTripCoverage {
  return {
    extremes: 0,
    statesWithCritters: 0,
    maxSizeSides: 0,
    specialCells: 0,
    portalPairs: 0,
    critterCounters: 0,
    maxCounters: 0,
    largeIds: 0,
    affixesWithHash: 0,
    affixesWithControlWhitespace: 0,
  };
}

/** Adds what `state` and `affix` hold to `coverage`. */
function recordRoundTrip(state: State, affix: Affix, coverage: RoundTripCoverage): void {
  // stateArb gives nextCritterId of at most 1000, so only toExtremes gives this one.
  if (state.seed === SEED_MAX && state.nextCritterId === Number.MAX_SAFE_INTEGER) {
    coverage.extremes += 1;
  }
  if (state.critters.length > 0) {
    coverage.statesWithCritters += 1;
  }
  if (state.grid.width === GRID_MAX_SIZE || state.grid.height === GRID_MAX_SIZE) {
    coverage.maxSizeSides += 1;
  }
  for (const cell of state.grid.cells) {
    if (cell.special !== undefined) {
      coverage.specialCells += 1;
    }
    if (cell.portalPair !== undefined) {
      coverage.portalPairs += 1;
    }
  }
  for (const { id, counters } of state.critters) {
    if (counters !== undefined) {
      coverage.critterCounters += 1;
      if (
        counters.slowBeatCounter === Number.MAX_SAFE_INTEGER &&
        counters.zigzagStep === Number.MAX_SAFE_INTEGER
      ) {
        coverage.maxCounters += 1;
      }
    }
    if (id >= Number.MAX_SAFE_INTEGER - MAX_CRITTERS) {
      coverage.largeIds += 1;
    }
  }
  if (affix.hash) {
    coverage.affixesWithHash += 1;
  }
  if (hasControlWhitespace(affix.leading) || hasControlWhitespace(affix.trailing)) {
    coverage.affixesWithControlWhitespace += 1;
  }
}

/** Number of sextet values 0..63; one base64url character holds one sextet. */
const SEXTET_BASE = BASE64URL_ALPHABET.length;

/** Number of byte values 0..255. */
const BYTE_BASE = 256;

/** Most characters or bytes that one 'append' edit adds. */
const APPEND_MAX_LENGTH = 4;

/** Most bytes of a random payload. */
const RANDOM_PAYLOAD_MAX_BYTES = 48;

/**
 * Largest byte of a small-value random payload. Header bytes, color bytes (two nibbles of at
 * most 8), counts, and coordinates of 0..8 are all in range, so such payloads decode more often
 * than uniform bytes.
 */
const SMALL_BYTE_MAX = 8;

/**
 * One small edit of a digit sequence in base `base`: the sextets of a payload text, or the
 * bytes of a payload. `at` and `value` are reduced modulo what the sequence allows, so one edit
 * fits a sequence of any length. Every edit of a non-empty sequence changes it.
 */
type Edit =
  | { readonly kind: 'replace'; readonly at: number; readonly value: number }
  | { readonly kind: 'insert'; readonly at: number; readonly value: number }
  | { readonly kind: 'delete'; readonly at: number }
  | { readonly kind: 'truncate'; readonly at: number }
  | { readonly kind: 'append'; readonly values: ReadonlyArray<number> };

/** An Edit. 'replace' has the largest weight because it keeps the length and decodes most. */
function editArb(): fc.Arbitrary<Edit> {
  const at = fc.nat();
  const value = fc.nat({ max: BYTE_BASE - 1 });
  const values = fc.array(value, { minLength: 1, maxLength: APPEND_MAX_LENGTH });
  return fc.oneof(
    { arbitrary: fc.record({ kind: fc.constant('replace' as const), at, value }), weight: 4 },
    { arbitrary: fc.record({ kind: fc.constant('insert' as const), at, value }), weight: 1 },
    { arbitrary: fc.record({ kind: fc.constant('delete' as const), at }), weight: 1 },
    { arbitrary: fc.record({ kind: fc.constant('truncate' as const), at }), weight: 1 },
    { arbitrary: fc.record({ kind: fc.constant('append' as const), values }), weight: 1 },
  );
}

/** `digits` after `edit`, as a new array of digits 0..base - 1. */
function applyEdit(digits: ReadonlyArray<number>, edit: Edit, base: number): number[] {
  const out = [...digits];
  switch (edit.kind) {
    case 'replace':
      if (out.length > 0) {
        // Adds 1..base - 1 modulo base, so the digit always changes.
        const i = edit.at % out.length;
        out[i] = (out[i] + 1 + (edit.value % (base - 1))) % base;
      }
      return out;
    case 'insert':
      out.splice(edit.at % (out.length + 1), 0, edit.value % base);
      return out;
    case 'delete':
      if (out.length > 0) {
        out.splice(edit.at % out.length, 1);
      }
      return out;
    case 'truncate':
      return out.slice(0, out.length === 0 ? 0 : edit.at % out.length);
    case 'append':
      return [...out, ...edit.values.map((v) => v % base)];
  }
}

/** The payload text of a Share_String: everything after VERSION_PREFIX. */
function payloadTextOf(link: string): string {
  return link.slice(VERSION_PREFIX.length);
}

/** `link` with one edit on the base64url characters of its payload. The prefix stays 'v1.'. */
function editPayloadText(link: string, edit: Edit): string {
  const sextets = Array.from(payloadTextOf(link), (char) => BASE64URL_ALPHABET.indexOf(char));
  const edited = applyEdit(sextets, edit, SEXTET_BASE);
  return VERSION_PREFIX + edited.map((sextet) => BASE64URL_ALPHABET.charAt(sextet)).join('');
}

/** `link` with one edit on the bytes of its payload, then base64url-encoded again. */
function editPayloadBytes(link: string, edit: Edit): string {
  const bytes = base64urlToBytes(payloadTextOf(link), SHARE_MAX_DECODED_BYTES);
  const edited = applyEdit(Array.from(bytes), edit, BYTE_BASE);
  return VERSION_PREFIX + bytesToBase64url(Uint8Array.from(edited));
}

/** VERSION_PREFIX followed by the base64url of random bytes, uniform or of small values. */
function randomPayloadLinkArb(): fc.Arbitrary<string> {
  return fc
    .oneof(
      fc.uint8Array({ maxLength: RANDOM_PAYLOAD_MAX_BYTES }),
      fc.uint8Array({ max: SMALL_BYTE_MAX, maxLength: RANDOM_PAYLOAD_MAX_BYTES }),
    )
    .map((bytes) => VERSION_PREFIX + bytesToBase64url(bytes));
}

/**
 * Decodes `candidate` and, when that succeeds, expects encodeState to give back exactly
 * `candidate`. The candidate has no '#' or whitespace, so it is its own normalized form.
 * Returns whether the decode succeeded.
 */
function expectCanonicalWhenDecoded(candidate: string): boolean {
  const result = decodeState(candidate);
  if (!result.ok) {
    return false;
  }
  expect(encodeState(result.state)).toBe(candidate);
  return true;
}

/** How many candidates of each kind decoded ok over one fc.assert run of Property 2. */
interface CanonicalCoverage {
  textEdits: number;
  byteEdits: number;
  randomPayloads: number;
}

/**
 * Runs of the decode totality properties (3, 4, and 5). Their inputs are cheap and their input
 * space is the widest (tasks.md Notes).
 */
const TOTALITY_NUM_RUNS = 1000;

/** Every DecodeError. */
const DECODE_ERRORS = [
  'empty',
  'too_long',
  'bad_prefix',
  'unsupported_version',
  'malformed_payload',
  'too_large',
  'invalid_state',
  'not_a_string',
] as const satisfies ReadonlyArray<DecodeError>;

/**
 * Fewest reasons Property 3 must see. A string input never gives 'not_a_string', and
 * 'invalid_state' needs a canonical payload that breaks a cross-field rule, which only the
 * byte-edited links give, and not on every run. Sources below are built for the other six.
 */
const MIN_REASONS_SEEN = 6;

/** Version_Prefix variants other than VERSION_PREFIX: unsupported versions, then bad prefixes. */
const OTHER_PREFIXES = ['v2.', 'v10.', 'V1.', 'v01.', 'v0.', 'v1', 'v', '1.', ''] as const;

/** Most whole 4-character groups of the random base64url text after a prefix. */
const RANDOM_TEXT_MAX_GROUPS = 16;

/** Short inputs at the edges of normalization, the prefix, and the payload. */
const EDGE_STRINGS = [
  '',
  '#',
  '##',
  '#v1.',
  'v1.',
  'v1.A',
  'v1.AA',
  'v1.AAA',
  'v1.AAAA',
  'v1.=',
  'v1.+/',
  'v2.',
  '{}',
  'null',
] as const;

/**
 * Characters that are not ASCII whitespace: NBSP, BOM, zero-width space, line separator,
 * ideographic space, an emoji (two UTF-16 code units), and both halves of a lone surrogate.
 */
const ODD_CHARACTERS = [
  '\u00a0',
  '\ufeff',
  '\u200b',
  '\u2028',
  '\u3000',
  '\u{1f383}',
  '\ud800',
  '\udc00',
] as const;

/** Where oddCharacterLinkArb puts its character. */
type Place = 'start' | 'inside' | 'end';

/** How jsonLikeArb presents its JSON text. */
type JsonForm = 'plain' | 'hash' | 'prefixed' | 'base64url';

/** Most characters above SHARE_MAX_INPUT_LENGTH of an over-long input. */
const OVER_LIMIT_MAX_EXTRA = 4;

/**
 * Fewest payload characters whose byte length (as base64urlToBytes computes it) exceeds
 * SHARE_MAX_DECODED_BYTES: ceil(4 × 28,001 / 3) = 37,335. Every longer payload exceeds it too.
 */
const TOO_LARGE_MIN_PAYLOAD_LENGTH = Math.ceil(((SHARE_MAX_DECODED_BYTES + 1) * 4) / 3);

/** Most payload characters after VERSION_PREFIX that keep the input within the input limit. */
const MAX_PAYLOAD_LENGTH = SHARE_MAX_INPUT_LENGTH - VERSION_PREFIX.length;

/** Most characters of the chunk that a long input repeats. */
const CHUNK_MAX_LENGTH = 8;

const UTF8 = new TextEncoder();

/** One character of the base64url alphabet. */
function base64urlCharArb(): fc.Arbitrary<string> {
  return fc.constantFrom(...Array.from(BASE64URL_ALPHABET));
}

/** `arb` with ASCII whitespace and an optional '#' around it, see withAffix. */
function affixed(arb: fc.Arbitrary<string>): fc.Arbitrary<string> {
  return fc.tuple(arb, affixArb()).map(([text, affix]) => withAffix(text, affix));
}

/**
 * Random base64url text of 0 to 67 characters. The length is 4 × groups + tail, with the tail
 * 0..3 drawn on its own, so every length modulo 4 comes up, including the invalid tail of 1.
 */
function base64urlTextArb(): fc.Arbitrary<string> {
  return fc
    .tuple(fc.nat({ max: RANDOM_TEXT_MAX_GROUPS }), fc.nat({ max: 3 }))
    .chain(([groups, tail]) => {
      const length = groups * 4 + tail;
      return fc.string({ unit: base64urlCharArb(), minLength: length, maxLength: length });
    });
}

/** VERSION_PREFIX or one of OTHER_PREFIXES, then random base64url text. */
function prefixedTextArb(): fc.Arbitrary<string> {
  const prefix = fc.oneof(fc.constant(VERSION_PREFIX), fc.constantFrom(...OTHER_PREFIXES));
  return fc.tuple(prefix, base64urlTextArb()).map(([p, text]) => p + text);
}

/** A link from linkArb() with one edit on its payload text or on its payload bytes. */
function editedLinkArb(): fc.Arbitrary<string> {
  return fc
    .tuple(linkArb(), editArb(), fc.boolean())
    .map(([link, edit, onBytes]) =>
      onBytes ? editPayloadBytes(link, edit) : editPayloadText(link, edit),
    );
}

/** A link from linkArb() with one of ODD_CHARACTERS at its start, at its end, or inside it. */
function oddCharacterLinkArb(): fc.Arbitrary<string> {
  return fc
    .tuple(
      linkArb(),
      fc.constantFrom(...ODD_CHARACTERS),
      fc.constantFrom<Place>('start', 'inside', 'end'),
      fc.nat(),
    )
    .map(([link, odd, place, at]) => {
      let i = at % (link.length + 1);
      if (place === 'start') {
        i = 0;
      } else if (place === 'end') {
        i = link.length;
      }
      return link.slice(0, i) + odd + link.slice(i);
    });
}

/**
 * JSON text of a valid State, of a random object, or of a random JSON value: as is, after '#',
 * after VERSION_PREFIX, or as VERSION_PREFIX and the base64url of its UTF-8 bytes.
 */
function jsonLikeArb(): fc.Arbitrary<string> {
  const json = fc.oneof(
    validStateArb().map((s) => JSON.stringify(s)),
    fc.object().map((o) => JSON.stringify(o)),
    fc.json(),
  );
  const form = fc.constantFrom<JsonForm>('plain', 'hash', 'prefixed', 'base64url');
  return fc.tuple(json, form).map(([text, f]) => {
    switch (f) {
      case 'plain':
        return text;
      case 'hash':
        return '#' + text;
      case 'prefixed':
        return VERSION_PREFIX + text;
      case 'base64url':
        return VERSION_PREFIX + bytesToBase64url(UTF8.encode(text));
    }
  });
}

/** `chunk` (not empty) repeated and cut to exactly `length` UTF-16 code units. */
function repeatTo(chunk: string, length: number): string {
  return chunk.repeat(Math.ceil(length / chunk.length)).slice(0, length);
}

/** A short chunk that a long input repeats: base64url, any code points, or one whitespace. */
function chunkArb(): fc.Arbitrary<string> {
  return fc.oneof(
    fc.string({ unit: base64urlCharArb(), minLength: 1, maxLength: CHUNK_MAX_LENGTH }),
    fc.string({ unit: 'binary', minLength: 1, maxLength: CHUNK_MAX_LENGTH }),
    fc.constantFrom(...ASCII_WHITESPACE),
  );
}

/**
 * An input of 1 to OVER_LIMIT_MAX_EXTRA characters over SHARE_MAX_INPUT_LENGTH: a repeated
 * chunk after '', '#', or VERSION_PREFIX, or a valid link padded with ASCII whitespace.
 * decodeState checks the raw length before it trims, so the padded link is over the limit too.
 */
function overInputLimitArb(): fc.Arbitrary<string> {
  const length = fc.integer({
    min: SHARE_MAX_INPUT_LENGTH + 1,
    max: SHARE_MAX_INPUT_LENGTH + OVER_LIMIT_MAX_EXTRA,
  });
  const start = fc.constantFrom('', '#', VERSION_PREFIX);
  const repeated = fc
    .tuple(length, start, chunkArb())
    .map(([n, s, chunk]) => s + repeatTo(chunk, n - s.length));
  // encodeState stays within SHARE_MAX_INPUT_LENGTH (Property 11), so the padding is not empty.
  const padded = fc
    .tuple(length, linkArb(), fc.constantFrom(...ASCII_WHITESPACE))
    .map(([n, link, space]) => link + space.repeat(n - link.length));
  return fc.oneof(repeated, padded);
}

/**
 * VERSION_PREFIX and a repeated base64url chunk of a length within 2 of
 * TOO_LARGE_MIN_PAYLOAD_LENGTH, so on both sides of the SHARE_MAX_DECODED_BYTES limit, or of
 * any length from TOO_LARGE_MIN_PAYLOAD_LENGTH to MAX_PAYLOAD_LENGTH.
 */
function nearDecodedLimitArb(): fc.Arbitrary<string> {
  const length = fc.oneof(
    fc.integer({ min: TOO_LARGE_MIN_PAYLOAD_LENGTH - 2, max: TOO_LARGE_MIN_PAYLOAD_LENGTH + 2 }),
    fc.integer({ min: TOO_LARGE_MIN_PAYLOAD_LENGTH, max: MAX_PAYLOAD_LENGTH }),
  );
  const chunk = fc.string({ unit: base64urlCharArb(), minLength: 1, maxLength: CHUNK_MAX_LENGTH });
  return fc.tuple(length, chunk).map(([n, c]) => VERSION_PREFIX + repeatTo(c, n));
}

/**
 * Every source of Property 3: fc.string() with three units, then the biased sources. The long
 * inputs and the sources built on linkArb() cost the most, so their weights are small.
 */
function anyStringArb(): fc.Arbitrary<string> {
  return fc.oneof(
    { arbitrary: fc.string(), weight: 3 },
    { arbitrary: fc.string({ unit: 'binary' }), weight: 2 },
    { arbitrary: fc.string({ unit: 'grapheme' }), weight: 2 },
    { arbitrary: affixed(fc.constantFrom(...EDGE_STRINGS)), weight: 1 },
    { arbitrary: affixed(prefixedTextArb()), weight: 4 },
    { arbitrary: affixed(randomPayloadLinkArb()), weight: 2 },
    { arbitrary: affixed(linkArb()), weight: 2 },
    { arbitrary: editedLinkArb(), weight: 2 },
    { arbitrary: oddCharacterLinkArb(), weight: 1 },
    { arbitrary: jsonLikeArb(), weight: 2 },
    { arbitrary: overInputLimitArb(), weight: 1 },
    { arbitrary: nearDecodedLimitArb(), weight: 1 },
  );
}

/**
 * decodeState(input), with a throw turned into an error that names the input by its length and
 * start, since the long inputs are too big to read in a counterexample.
 */
function decodeWithoutThrow(input: string): DecodeResult {
  try {
    return decodeState(input);
  } catch (error: unknown) {
    const start = JSON.stringify(input.slice(0, 40));
    throw new Error(
      `decodeState threw for an input of length ${input.length} starting ${start}: ${String(error)}`,
      { cause: error },
    );
  }
}

/** How often each kind of DecodeResult came up over one fc.assert run of Property 3. */
interface TotalityCoverage {
  ok: number;
  reasons: Record<DecodeError, number>;
}

function emptyTotalityCoverage(): TotalityCoverage {
  return {
    ok: 0,
    reasons: {
      empty: 0,
      too_long: 0,
      bad_prefix: 0,
      unsupported_version: 0,
      malformed_payload: 0,
      too_large: 0,
      invalid_state: 0,
      not_a_string: 0,
    },
  };
}

/**
 * Characters that one mutation of a whole link puts in: the base64url alphabet (which holds the
 * 'v' and '1' of VERSION_PREFIX), '.', '#', '=', '+', '/', the ASCII whitespace, and
 * ODD_CHARACTERS (NBSP, an emoji pair, lone surrogates, and other non-ASCII characters). Every
 * character of a Share_String is in this list, so a link is a sequence of indices into it.
 */
const MUTATION_CHARACTERS: ReadonlyArray<string> = [
  ...Array.from(BASE64URL_ALPHABET),
  '.',
  '#',
  '=',
  '+',
  '/',
  ...ASCII_WHITESPACE,
  ...ODD_CHARACTERS,
];

/** Index of '#' in MUTATION_CHARACTERS. */
const HASH_DIGIT = MUTATION_CHARACTERS.indexOf('#');

/** Indices of the ASCII whitespace in MUTATION_CHARACTERS. */
const WHITESPACE_DIGITS = ASCII_WHITESPACE.map((char) => MUTATION_CHARACTERS.indexOf(char));

/**
 * `link` with `edit` applied to its characters, each read as its index in MUTATION_CHARACTERS.
 * The edit can land anywhere, VERSION_PREFIX included, and a 'truncate' can cut the link down to
 * the empty string or to part of the prefix.
 */
function mutateLink(link: string, edit: Edit): string {
  const digits = Array.from(link, (char) => {
    const digit = MUTATION_CHARACTERS.indexOf(char);
    if (digit < 0) {
      throw new Error(`${JSON.stringify(char)} is not in MUTATION_CHARACTERS`);
    }
    return digit;
  });
  return applyEdit(digits, edit, MUTATION_CHARACTERS.length)
    .map((digit) => MUTATION_CHARACTERS[digit])
    .join('');
}

/**
 * An Edit of a whole link. editArb() reduces `at` modulo the link length, so few of its edits
 * land in VERSION_PREFIX, the first 3 characters. One Edit in four therefore has `at` set to
 * 0..VERSION_PREFIX.length: it lands in or right after the prefix, and a 'truncate' leaves '',
 * 'v', 'v1', or 'v1.'.
 */
function linkEditArb(): fc.Arbitrary<Edit> {
  const nearPrefix = fc
    .tuple(editArb(), fc.nat({ max: VERSION_PREFIX.length }))
    .map(([edit, at]): Edit => (edit.kind === 'append' ? edit : { ...edit, at }));
  return fc.oneof({ arbitrary: editArb(), weight: 3 }, { arbitrary: nearPrefix, weight: 1 });
}

/**
 * An Edit that decodeState must ignore (Requirement 6.1): one '#' or one ASCII whitespace
 * inserted before the link, or 1 to APPEND_MAX_LENGTH ASCII whitespace appended after it.
 */
function neutralEditArb(): fc.Arbitrary<Edit> {
  const space = fc.constantFrom(...WHITESPACE_DIGITS);
  return fc.oneof(
    fc.record({
      kind: fc.constant('insert' as const),
      at: fc.constant(0),
      value: fc.constantFrom(HASH_DIGIT, ...WHITESPACE_DIGITS),
    }),
    fc.record({
      kind: fc.constant('append' as const),
      values: fc.array(space, { minLength: 1, maxLength: APPEND_MAX_LENGTH }),
    }),
  );
}

/** ASCII whitespace at the start or at the end of a string. */
const OUTER_WHITESPACE = /^[\t\n\v\f\r ]+|[\t\n\v\f\r ]+$/g;

/**
 * True when Requirement 6.1 makes `mutated` mean `link`: trimming ASCII whitespace from both
 * ends and then removing at most one leading '#' gives `link`.
 */
function meansLink(mutated: string, link: string): boolean {
  const trimmed = mutated.replace(OUTER_WHITESPACE, '');
  return (trimmed.startsWith('#') ? trimmed.slice(1) : trimmed) === link;
}

/** Characters that only a mutation puts in a link, since a Share_String never holds them. */
interface AddedCharacters {
  whitespace: number;
  punctuation: number;
  nonAscii: number;
}

/** What the random mutations of one fc.assert run of Property 4 gave. */
interface MutationCoverage {
  /** DecodeResults of the random mutations (the neutral sub-case is not counted). */
  readonly results: TotalityCoverage;
  readonly kinds: Record<Edit['kind'], number>;
  /** Mutated links that no longer start with VERSION_PREFIX. */
  prefixDamaged: number;
  /** Truncations that left '' or part of VERSION_PREFIX. */
  cutIntoPrefix: number;
  /** Mutated links holding ASCII whitespace, one of '#=+/', or a non-ASCII code unit. */
  readonly added: AddedCharacters;
  /** Random mutations that meant the link itself, see meansLink. */
  neutral: number;
}

function emptyMutationCoverage(): MutationCoverage {
  return {
    results: emptyTotalityCoverage(),
    kinds: { replace: 0, insert: 0, delete: 0, truncate: 0, append: 0 },
    prefixDamaged: 0,
    cutIntoPrefix: 0,
    added: { whitespace: 0, punctuation: 0, nonAscii: 0 },
    neutral: 0,
  };
}

/** Adds what an Edit of kind `kind` made of a link, `mutated`, to `coverage`. */
function recordMutation(mutated: string, kind: Edit['kind'], coverage: MutationCoverage): void {
  coverage.kinds[kind] += 1;
  if (!mutated.startsWith(VERSION_PREFIX)) {
    coverage.prefixDamaged += 1;
  }
  if (kind === 'truncate' && mutated.length < VERSION_PREFIX.length) {
    coverage.cutIntoPrefix += 1;
  }
  if (/[\t\n\v\f\r ]/.test(mutated)) {
    coverage.added.whitespace += 1;
  }
  if (/[#=+/]/.test(mutated)) {
    coverage.added.punctuation += 1;
  }
  if (/[\u0080-\uffff]/.test(mutated)) {
    coverage.added.nonAscii += 1;
  }
}

/**
 * Expects `result` to be a DecodeResult, checked as Property 3 checks it: a success has exactly
 * the keys `ok` and `state` and a Valid_State, and a failure has exactly the keys `ok` and
 * `reason` and one of the eight DecodeErrors. Adds the result to `coverage`.
 */
function expectDecodeResultShape(result: DecodeResult, coverage: TotalityCoverage): void {
  expect(typeof result).toBe('object');
  expect(result).not.toBeNull();
  if (result.ok) {
    expect(result.ok).toBe(true);
    expect(Object.keys(result).sort()).toStrictEqual(['ok', 'state']);
    expect(isValidState(result.state)).toBe(true);
    coverage.ok += 1;
  } else {
    expect(result.ok).toBe(false);
    expect(Object.keys(result).sort()).toStrictEqual(['ok', 'reason']);
    expect(DECODE_ERRORS).toContain(result.reason);
    coverage.reasons[result.reason] += 1;
  }
}

/** Every result of the typeof operator. */
const TYPEOF_RESULTS = [
  'string',
  'number',
  'bigint',
  'boolean',
  'symbol',
  'undefined',
  'object',
  'function',
] as const;

type TypeofResult = (typeof TYPEOF_RESULTS)[number];

/** The fc.anything() options of fast-check 4 that add kinds of values. */
const ANYTHING_WITH_EVERY_OPTION = {
  withBigInt: true,
  withBoxedValues: true,
  withDate: true,
  withMap: true,
  withSet: true,
  withNullPrototype: true,
  withObjectString: true,
  withSparseArray: true,
  withTypedArray: true,
  stringUnit: 'binary',
} as const satisfies fc.ObjectConstraints;

/** Sources of Property 5 whose value the recipe holds as is. */
const PLAIN_SOURCES = ['anything', 'bigint', 'symbol', 'undefined'] as const;

type PlainSource = (typeof PLAIN_SOURCES)[number];

/** Sources of Property 5 whose value is a function that returns or yields a valid link. */
const FUNCTION_SOURCES = [
  'arrowFunction',
  'plainFunction',
  'asyncFunction',
  'generatorFunction',
  'class',
] as const;

type FunctionSource = (typeof FUNCTION_SOURCES)[number];

/**
 * Sources of Property 5 that put a valid link, or the State behind it, in a value that is not a
 * string: the functions, `new String(link)`, a plain or null-prototype object whose conversion
 * methods return the link, an array that holds the link, and the valid State itself.
 */
const DISGUISE_SOURCES = [
  ...FUNCTION_SOURCES,
  'boxedLink',
  'convertibleObject',
  'nullPrototypeObject',
  'linkArray',
  'state',
] as const;

type DisguiseSource = (typeof DISGUISE_SOURCES)[number];

/**
 * Sources of Property 5 that throw when touched: a Proxy whose every trap throws, and an object
 * whose toString throws. Requirement 6.2 is about plain data, so these two are a
 * defense-in-depth check that decodeState looks at nothing but typeof.
 */
const HOSTILE_SOURCES = ['throwingProxy', 'throwingToString'] as const;

type HostileSource = (typeof HOSTILE_SOURCES)[number];

const VALUE_SOURCES = [...PLAIN_SOURCES, ...DISGUISE_SOURCES, ...HOSTILE_SOURCES] as const;

type ValueSource = (typeof VALUE_SOURCES)[number];

/** Most items besides the link in a 'linkArray' value. */
const LINK_ARRAY_MAX_OTHERS = 3;

/** A value of Property 5 that holds a valid link. */
interface DisguiseRecipe {
  readonly source: DisguiseSource;
  readonly state: State;
  /** encodeState(state). */
  readonly link: string;
  /** Whether the value gets the conversion hooks of addConversionHooks. */
  readonly hooked: boolean;
  /** For 'linkArray': the other items, and where the link goes among them. */
  readonly items: ReadonlyArray<unknown>;
  readonly at: number;
}

/**
 * How to build one value of Property 5. The arbitraries give only this data and the predicate
 * builds the value, so fast-check never touches a hook or a hostile object, and a counterexample
 * prints the recipe.
 */
type ValueRecipe =
  | { readonly source: PlainSource; readonly value: unknown }
  | DisguiseRecipe
  | { readonly source: HostileSource };

/**
 * How often the conversion methods of a value of Property 5 ran, and for the Proxy, how often
 * one of its traps ran. decodeState must leave every count at 0.
 */
interface Touches {
  toString: number;
  valueOf: number;
  toPrimitive: number;
  traps: number;
}

type ConversionMethod = Exclude<keyof Touches, 'traps'>;

function noTouches(): Touches {
  return { toString: 0, valueOf: 0, toPrimitive: 0, traps: 0 };
}

/**
 * Gives `target` own toString, valueOf, and Symbol.toPrimitive methods that count their calls in
 * `touches` and return `link`. Every conversion of `target` to a primitive then gives the link,
 * so a decodeState that converted its argument would decode it. The methods are not enumerable,
 * so an array keeps its items and an object still looks empty.
 */
function addConversionHooks(target: object, link: string, touches: Touches): void {
  const counted = (method: ConversionMethod): PropertyDescriptor => ({
    value: (): string => {
      touches[method] += 1;
      return link;
    },
  });
  Object.defineProperties(target, {
    toString: counted('toString'),
    valueOf: counted('valueOf'),
    [Symbol.toPrimitive]: counted('toPrimitive'),
  });
}

/** A function of kind `source` that returns or yields `link`, or a class that holds it. */
function functionWithLink(source: FunctionSource, link: string): object {
  switch (source) {
    case 'arrowFunction':
      return () => link;
    case 'plainFunction':
      return function () {
        return link;
      };
    case 'asyncFunction':
      return async () => link;
    case 'generatorFunction':
      return function* () {
        yield link;
      };
    case 'class':
      return class {
        readonly shareLink = link;
      };
  }
}

/** The value of `recipe`, before any hooks. */
function disguise(recipe: DisguiseRecipe): object {
  const { source, link } = recipe;
  switch (source) {
    case 'boxedLink':
      return new String(link);
    case 'convertibleObject':
      return {};
    case 'nullPrototypeObject':
      return Object.create(null) as object;
    case 'linkArray': {
      const i = recipe.at % (recipe.items.length + 1);
      return [...recipe.items.slice(0, i), link, ...recipe.items.slice(i)];
    }
    case 'state':
      return recipe.state;
    default:
      return functionWithLink(source, link);
  }
}

/**
 * A Proxy whose 13 traps each count into `touches.traps` and throw. Its target is a function, so
 * the apply and construct traps exist too. typeof runs no trap.
 */
function throwingProxy(touches: Touches): object {
  const trap = (): never => {
    touches.traps += 1;
    throw new Error('a trap of the throwing Proxy ran');
  };
  const handler: Required<ProxyHandler<object>> = {
    apply: trap,
    construct: trap,
    defineProperty: trap,
    deleteProperty: trap,
    get: trap,
    getOwnPropertyDescriptor: trap,
    getPrototypeOf: trap,
    has: trap,
    isExtensible: trap,
    ownKeys: trap,
    preventExtensions: trap,
    set: trap,
    setPrototypeOf: trap,
  };
  return new Proxy<object>(function target(): void {}, handler);
}

/** An object whose toString counts into `touches.toString` and throws. */
function throwingToStringObject(touches: Touches): object {
  return {
    toString(): never {
      touches.toString += 1;
      throw new Error('toString of the throwing object ran');
    },
  };
}

/** The value that `recipe` describes. Its hooks and traps count into `touches`. */
function buildValue(recipe: ValueRecipe, touches: Touches): unknown {
  switch (recipe.source) {
    case 'anything':
    case 'bigint':
    case 'symbol':
    case 'undefined':
      return recipe.value;
    case 'throwingProxy':
      return throwingProxy(touches);
    case 'throwingToString':
      return throwingToStringObject(touches);
    default: {
      const value = disguise(recipe);
      if (recipe.hooked) {
        addConversionHooks(value, recipe.link, touches);
      }
      return value;
    }
  }
}

/** Symbols with a description, from the global registry, and well-known ones. */
function symbolArb(): fc.Arbitrary<symbol> {
  return fc.oneof(
    fc.string().map((description) => Symbol(description)),
    fc.string().map((key) => Symbol.for(key)),
    fc.constantFrom(Symbol.iterator, Symbol.toPrimitive, Symbol.asyncIterator),
  );
}

/**
 * A DisguiseRecipe. The plain and null-prototype objects always get the hooks, since the hooks
 * are their point. The State never does: isValidState rejects any extra own key, even one that
 * is not enumerable, so a hooked State would no longer be a valid State.
 */
function disguiseRecipeArb(): fc.Arbitrary<DisguiseRecipe> {
  return fc
    .record({
      source: fc.constantFrom(...DISGUISE_SOURCES),
      state: validStateArb(),
      hooked: fc.boolean(),
      items: fc.array(fc.anything(), { maxLength: LINK_ARRAY_MAX_OTHERS }),
      at: fc.nat(),
    })
    .map(({ source, state, hooked, items, at }) => ({
      source,
      state,
      link: encodeState(state),
      hooked:
        source === 'convertibleObject' ||
        source === 'nullPrototypeObject' ||
        (source !== 'state' && hooked),
      items,
      at,
    }));
}

/**
 * Every source of Property 5: fc.anything() as is and with every option, bigint, symbol,
 * undefined, the disguised links, and the hostile objects. The disguised links cost the most,
 * since each one encodes and decodes a State, but they are the closest to a string.
 */
function valueRecipeArb(): fc.Arbitrary<ValueRecipe> {
  const plain = (source: PlainSource, arb: fc.Arbitrary<unknown>): fc.Arbitrary<ValueRecipe> =>
    arb.map((value) => ({ source, value }));
  const anything = fc.oneof(fc.anything(), fc.anything(ANYTHING_WITH_EVERY_OPTION));
  const hostile = fc.constantFrom(...HOSTILE_SOURCES).map((source): ValueRecipe => ({ source }));
  return fc.oneof(
    { arbitrary: plain('anything', anything), weight: 4 },
    { arbitrary: plain('bigint', fc.bigInt()), weight: 1 },
    { arbitrary: plain('symbol', symbolArb()), weight: 1 },
    { arbitrary: plain('undefined', fc.constant(undefined)), weight: 1 },
    { arbitrary: disguiseRecipeArb(), weight: 6 },
    { arbitrary: hostile, weight: 2 },
  );
}

/**
 * decodeState(value), with a throw turned into an error that names the source of the value. The
 * message never converts the value, which may be the throwing Proxy.
 */
function decodeValueWithoutThrow(value: unknown, source: ValueSource): DecodeResult {
  try {
    return decodeState(value);
  } catch (error: unknown) {
    throw new Error(`decodeState threw for a value from the '${source}' source: ${String(error)}`, {
      cause: error,
    });
  }
}

/** A count of 0 for each of `keys`. */
function zeroCounts<K extends string>(keys: ReadonlyArray<K>): Record<K, number> {
  return Object.fromEntries(keys.map((key) => [key, 0])) as Record<K, number>;
}

/** What one fc.assert run of Property 5 gave. */
interface AnyValueCoverage {
  readonly sources: Record<ValueSource, number>;
  readonly types: Record<TypeofResult, number>;
  /** Values that got the conversion hooks. */
  hooked: number;
  /** DecodeResults of the primitive strings that fc.anything gives. */
  readonly strings: TotalityCoverage;
}

function emptyAnyValueCoverage(): AnyValueCoverage {
  return {
    sources: zeroCounts(VALUE_SOURCES),
    types: zeroCounts(TYPEOF_RESULTS),
    hooked: 0,
    strings: emptyTotalityCoverage(),
  };
}

/**
 * Inputs of Property 10: the strings of Property 3 that fit SHARE_MAX_INPUT_LENGTH, mixed with
 * links that encodeState makes from stateArb(). Only overInputLimitArb gives longer strings, so
 * the filter drops about 1 draw of anyStringArb() in 23. nearDecodedLimitArb still gives inputs
 * of up to exactly SHARE_MAX_INPUT_LENGTH characters.
 */
function boundedStringArb(): fc.Arbitrary<string> {
  return fc.oneof(
    {
      arbitrary: anyStringArb().filter((x) => x.length <= SHARE_MAX_INPUT_LENGTH),
      weight: 3,
    },
    { arbitrary: stateArb().map(encodeState), weight: 1 },
  );
}

/**
 * Number of objects reachable from two or more of `roots`. The results of separate decodeState
 * calls must share no object, so changing one result can never change another.
 */
function countSharedObjects(roots: ReadonlyArray<object>): number {
  const owners = new Map<object, number>();
  let shared = 0;
  roots.forEach((root, owner) => {
    const stack: unknown[] = [root];
    while (stack.length > 0) {
      const value = stack.pop();
      if (typeof value !== 'object' || value === null) {
        continue;
      }
      const seenIn = owners.get(value);
      if (seenIn === undefined) {
        owners.set(value, owner);
        stack.push(...Object.values(value));
      } else if (seenIn !== owner) {
        shared += 1;
      }
    }
  });
  return shared;
}

/**
 * A key that two DecodeResults share when they hold the same outcome: the reason of a failure,
 * or the Share_String of the State of a success. encodeState is canonical (Property 2), and a
 * Share_String starts with 'v1.', which no reason does.
 */
function outcomeKey(result: DecodeResult): string {
  return result.ok ? encodeState(result.state) : result.reason;
}

/** What one fc.assert run of Property 10 gave. */
interface DeterminismCoverage {
  /** DecodeResults of the inputs `x`. */
  readonly results: TotalityCoverage;
  /** Runs whose `y` gave a different outcome than their `x`, see outcomeKey. */
  differentPairs: number;
}

/** The version digits of VERSION_PREFIX, the only version that decodeState accepts. */
const SUPPORTED_VERSION = String(FORMAT_VERSION);

/** Smallest and largest version of Property 13 as design.md states it. */
const UNSUPPORTED_VERSION_MIN = FORMAT_VERSION + 1;
const UNSUPPORTED_VERSION_MAX = 1000;

/** Most digits of a version from manyDigitVersionArb. */
const VERSION_MAX_DIGITS = 30;

/**
 * Digits of Number.MAX_SAFE_INTEGER. A version with more digits has no exact number value, so
 * only a check on the digits themselves rejects it correctly.
 */
const SAFE_INTEGER_DIGITS = String(Number.MAX_SAFE_INTEGER).length;

/** The version of a Version_Prefix (Requirement 3.3): decimal digits without a leading zero. */
const VERSION_DIGITS_PATTERN = /^[1-9][0-9]*$/;

/**
 * Versions that a careless check could take for 1: two that start with '1', and 2^32 + 1 and
 * 2^64 + 1, which a 32-bit or a 64-bit wrap turns into 1.
 */
const LOOKALIKE_VERSIONS = ['10', '11', String(2 ** 32 + 1), String(2n ** 64n + 1n)];

/**
 * Characters outside the base64url alphabet that normalization keeps: '=', '+', '/', '.', '#',
 * '%', and ODD_CHARACTERS. ASCII whitespace is left out, since decodeState trims it when it ends
 * the payload.
 */
const NON_ALPHABET_CHARACTERS = ['=', '+', '/', '.', '#', '%', ...ODD_CHARACTERS] as const;

/** Where the payload of a Property 13 input comes from. */
const PAYLOAD_KINDS = ['valid', 'randomText', 'randomBytes', 'empty', 'nonAlphabet'] as const;

type PayloadKind = (typeof PAYLOAD_KINDS)[number];

/** The payload after a Version_Prefix. A 'valid' payload is the payload of encodeState(state). */
type PayloadCase =
  | { readonly kind: 'valid'; readonly state: State; readonly payload: string }
  | { readonly kind: Exclude<PayloadKind, 'valid'>; readonly payload: string };

/** A version of 2 to VERSION_MAX_DIGITS digits without a leading zero, so never '1'. */
function manyDigitVersionArb(): fc.Arbitrary<string> {
  const lead = fc.constantFrom(...Array.from('123456789'));
  const digit = fc.constantFrom(...Array.from('0123456789'));
  return fc
    .tuple(lead, fc.integer({ min: 1, max: VERSION_MAX_DIGITS - 1 }))
    .chain(([first, rest]) =>
      fc.string({ unit: digit, minLength: rest, maxLength: rest }).map((tail) => first + tail),
    );
}

/**
 * The digits of an unsupported version: UNSUPPORTED_VERSION_MIN to UNSUPPORTED_VERSION_MAX as
 * design.md states Property 13, both ends of that range on their own, versions of up to
 * VERSION_MAX_DIGITS digits, and LOOKALIKE_VERSIONS.
 */
function unsupportedVersionArb(): fc.Arbitrary<string> {
  const range = fc.integer({ min: UNSUPPORTED_VERSION_MIN, max: UNSUPPORTED_VERSION_MAX });
  const ends = fc.constantFrom(UNSUPPORTED_VERSION_MIN, UNSUPPORTED_VERSION_MAX);
  return fc.oneof(
    { arbitrary: range.map(String), weight: 4 },
    { arbitrary: ends.map(String), weight: 1 },
    { arbitrary: manyDigitVersionArb(), weight: 2 },
    { arbitrary: fc.constantFrom(...LOOKALIKE_VERSIONS), weight: 1 },
  );
}

/**
 * A PayloadCase: the payload of a link from validStateArb(), random base64url text (every
 * length modulo 4), the base64url of random bytes, the empty payload, or random base64url text
 * with one of NON_ALPHABET_CHARACTERS inside or at either end.
 */
function payloadCaseArb(): fc.Arbitrary<PayloadCase> {
  const other = (
    kind: Exclude<PayloadKind, 'valid'>,
    arb: fc.Arbitrary<string>,
  ): fc.Arbitrary<PayloadCase> => arb.map((payload) => ({ kind, payload }));
  const valid = validStateArb().map((state): PayloadCase => ({
    kind: 'valid',
    state,
    payload: payloadTextOf(encodeState(state)),
  }));
  const nonAlphabet = fc
    .tuple(base64urlTextArb(), fc.constantFrom(...NON_ALPHABET_CHARACTERS), base64urlTextArb())
    .map(([before, char, after]) => before + char + after);
  return fc.oneof(
    { arbitrary: valid, weight: 3 },
    { arbitrary: other('randomText', base64urlTextArb()), weight: 2 },
    { arbitrary: other('randomBytes', randomPayloadLinkArb().map(payloadTextOf)), weight: 2 },
    { arbitrary: other('empty', fc.constant('')), weight: 1 },
    { arbitrary: other('nonAlphabet', nonAlphabet), weight: 2 },
  );
}

/** What one fc.assert run of Property 13 gave. */
interface VersionCoverage {
  /** Runs with the version UNSUPPORTED_VERSION_MIN and with UNSUPPORTED_VERSION_MAX. */
  smallest: number;
  largest: number;
  /** Runs with a version of more than SAFE_INTEGER_DIGITS digits. */
  long: number;
  readonly payloads: Record<PayloadKind, number>;
  /** Payloads that VERSION_PREFIX followed by the payload fails to decode, by kind. */
  readonly invalidPayloads: Record<PayloadKind, number>;
}

function emptyVersionCoverage(): VersionCoverage {
  return {
    smallest: 0,
    largest: 0,
    long: 0,
    payloads: zeroCounts(PAYLOAD_KINDS),
    invalidPayloads: zeroCounts(PAYLOAD_KINDS),
  };
}

describe('decodeState properties', () => {
  // **Validates: Requirements 4.1, 4.2, 4.3, 5.1, 2.1, 2.2, 3.1, 6.1, 9.5**
  it('Feature: sharing, Property 1: Round trip encode lalu decode', () => {
    const coverage = emptyRoundTripCoverage();

    fc.assert(
      fc.property(validStateArb(), affixArb(), (s, affix) => {
        // The generator itself must give what the property is about.
        expect(isValidState(s)).toBe(true);
        recordRoundTrip(s, affix, coverage);

        const t = encodeState(s);
        expect(t).toMatch(SHARE_STRING_PATTERN);

        // toStrictEqual also rejects a `reason` key on the success result (Requirement 5.1).
        const expected = { ok: true, state: s };
        const result = decodeState(t);
        expect(result).toStrictEqual(expected);
        expect(result.ok && isValidState(result.state)).toBe(true);

        // Requirement 6.1: one leading '#' and ASCII whitespace at either end are ignored.
        expect(decodeState('#' + t)).toStrictEqual(expected);
        expect(decodeState('  ' + t + '  ')).toStrictEqual(expected);
        expect(decodeState(withAffix(t, affix))).toStrictEqual(expected);

        // Requirement 9.5: the same flow on a separate Deep_Equal copy gives the same result.
        expect(decodeState(encodeState(jsonCopy(s)))).toStrictEqual(expected);
      }),
      { numRuns: NUM_RUNS },
    );

    // The extremes, a grid side of GRID_MAX_SIZE, States with critters, every stretch field,
    // and both kinds of affix must have come up.
    expect(coverage.extremes).toBeGreaterThan(0);
    expect(coverage.maxCounters).toBeGreaterThan(0);
    expect(coverage.largeIds).toBeGreaterThan(0);
    expect(coverage.maxSizeSides).toBeGreaterThan(0);
    expect(coverage.statesWithCritters).toBeGreaterThan(0);
    expect(coverage.specialCells).toBeGreaterThan(0);
    expect(coverage.portalPairs).toBeGreaterThan(0);
    expect(coverage.critterCounters).toBeGreaterThan(0);
    expect(coverage.affixesWithHash).toBeGreaterThan(0);
    expect(coverage.affixesWithControlWhitespace).toBeGreaterThan(0);
  });

  // **Validates: Requirements 2.1, 2.5**
  it('Feature: sharing, Property 2: Decode lalu encode identik (kanonik)', () => {
    const decodedOk: CanonicalCoverage = { textEdits: 0, byteEdits: 0, randomPayloads: 0 };

    fc.assert(
      fc.property(
        linkArb(),
        editArb(),
        editArb(),
        randomPayloadLinkArb(),
        (t, textEdit, byteEdit, randomLink) => {
          // Every link from encodeState decodes, and encoding the result gives the same link.
          const result = decodeState(t);
          expect(result.ok).toBe(true);
          if (result.ok) {
            expect(encodeState(result.state)).toBe(t);
          }

          // design.md states Property 2 for every string that decodes, not only for links from
          // encodeState: edited links and random payloads that still decode must be canonical.
          const textEdited = editPayloadText(t, textEdit);
          const byteEdited = editPayloadBytes(t, byteEdit);
          // Every edit changes the link, so a candidate that decodes is a different State.
          expect(textEdited).not.toBe(t);
          expect(byteEdited).not.toBe(t);
          if (expectCanonicalWhenDecoded(textEdited)) {
            decodedOk.textEdits += 1;
          }
          if (expectCanonicalWhenDecoded(byteEdited)) {
            decodedOk.byteEdits += 1;
          }
          if (expectCanonicalWhenDecoded(randomLink)) {
            decodedOk.randomPayloads += 1;
          }
        },
      ),
      { numRuns: NUM_RUNS },
    );

    // Some edited links must have decoded, or the stronger form was never checked.
    expect(decodedOk.textEdits + decodedOk.byteEdits).toBeGreaterThan(0);
  });

  // **Validates: Requirements 6.2, 6.3, 5.2, 5.6, 7.3**
  it('Feature: sharing, Property 3: Decode total untuk string apa pun', () => {
    const coverage = emptyTotalityCoverage();

    fc.assert(
      fc.property(anyStringArb(), (x) => {
        // Requirement 6.2: a DecodeResult comes back, and nothing is thrown.
        const result = decodeWithoutThrow(x);
        expect(typeof result).toBe('object');
        expect(result).not.toBeNull();
        if (result.ok) {
          // Requirement 6.3 and 7.3: a success holds a Valid_State and no other key.
          expect(result.ok).toBe(true);
          expect(Object.keys(result).sort()).toStrictEqual(['ok', 'state']);
          expect(isValidState(result.state)).toBe(true);
          coverage.ok += 1;
        } else {
          // Requirement 5.2: a failure holds one of the eight DecodeErrors and no `state`.
          expect(result.ok).toBe(false);
          expect(Object.keys(result).sort()).toStrictEqual(['ok', 'reason']);
          expect(DECODE_ERRORS).toContain(result.reason);
          coverage.reasons[result.reason] += 1;
        }
      }),
      { numRuns: TOTALITY_NUM_RUNS },
    );

    // Successes must have come up, and at least MIN_REASONS_SEEN reasons: the sources give
    // 'empty', 'too_long', 'bad_prefix', 'unsupported_version', 'malformed_payload', and
    // 'too_large' on every run. Byte-edited links give 'invalid_state' only now and then, and
    // 'not_a_string' never comes up for a string.
    expect(coverage.ok).toBeGreaterThan(0);
    const seen = DECODE_ERRORS.filter((reason) => coverage.reasons[reason] > 0);
    expect(seen.length, `reasons seen: ${seen.join(', ')}`).toBeGreaterThanOrEqual(
      MIN_REASONS_SEEN,
    );
  });

  // **Validates: Requirements 6.2, 6.3**
  it('Feature: sharing, Property 4: Decode tahan terhadap link valid yang dimutasi', () => {
    const coverage = emptyMutationCoverage();

    fc.assert(
      fc.property(validStateArb(), linkEditArb(), neutralEditArb(), (s, edit, neutralEdit) => {
        // Unlike Property 2, the edit works on the whole link, VERSION_PREFIX included.
        const link = encodeState(s);
        const mutated = mutateLink(link, edit);
        // Every Edit of a non-empty sequence changes it, so each run decodes a real mutation.
        expect(mutated).not.toBe(link);
        recordMutation(mutated, edit.kind, coverage);

        // Requirements 6.2 and 6.3: a DecodeResult comes back without a throw, and a success
        // holds a Valid_State.
        const result = decodeWithoutThrow(mutated);
        expectDecodeResultShape(result, coverage.results);

        // Requirement 6.1: a mutation that only adds what normalization removes still gives s.
        const expected = { ok: true, state: s };
        if (meansLink(mutated, link)) {
          coverage.neutral += 1;
          expect(result).toStrictEqual(expected);
        }

        // The same on a mutation built to be neutral: '#' or ASCII whitespace before the link,
        // or ASCII whitespace after it.
        const neutral = mutateLink(link, neutralEdit);
        expect(neutral).not.toBe(link);
        expect(meansLink(neutral, link)).toBe(true);
        expect(decodeWithoutThrow(neutral)).toStrictEqual(expected);
      }),
      { numRuns: TOTALITY_NUM_RUNS },
    );

    // Every kind of Edit, a damaged prefix, a truncation into the prefix, and every class of
    // added character must have come up.
    for (const [kind, count] of Object.entries(coverage.kinds)) {
      expect(count, `${kind} edits`).toBeGreaterThan(0);
    }
    expect(coverage.prefixDamaged).toBeGreaterThan(0);
    expect(coverage.cutIntoPrefix).toBeGreaterThan(0);
    for (const [name, count] of Object.entries(coverage.added)) {
      expect(count, `mutations adding ${name}`).toBeGreaterThan(0);
    }
  });

  // **Validates: Requirements 5.9, 6.2**
  it('Feature: sharing, Property 5: Decode total untuk nilai non-string', () => {
    const coverage = emptyAnyValueCoverage();

    fc.assert(
      fc.property(valueRecipeArb(), (recipe) => {
        const touches = noTouches();
        const value = buildValue(recipe, touches);
        coverage.sources[recipe.source] += 1;
        coverage.types[typeof value] += 1;

        // Requirement 6.2: a DecodeResult comes back, and nothing is thrown.
        const result = decodeValueWithoutThrow(value, recipe.source);
        if (typeof value === 'string') {
          // Only a primitive string may decode. fc.anything gives some; Property 3 covers them.
          expectDecodeResultShape(result, coverage.strings);
        } else {
          // Requirement 5.9: any other value, however close to a link, is 'not_a_string'.
          expect(result).toStrictEqual({ ok: false, reason: 'not_a_string' });
        }
        // decodeState checks typeof first, so no conversion method and no Proxy trap ran.
        expect(touches).toStrictEqual(noTouches());

        if ('link' in recipe) {
          // The hidden link is valid: as a primitive string it decodes to its State.
          expect(decodeState(recipe.link)).toStrictEqual({ ok: true, state: recipe.state });
          if (recipe.hooked) {
            // The hooks work, so the 0 counts above mean something: String() runs
            // Symbol.toPrimitive, which gives the link.
            coverage.hooked += 1;
            expect(String(value)).toBe(recipe.link);
            expect(touches.toPrimitive).toBe(1);
          }
        }
        if (recipe.source === 'state') {
          expect(isValidState(value)).toBe(true);
        }
        if (recipe.source === 'throwingProxy' || recipe.source === 'throwingToString') {
          // The hostile value is hostile: converting it throws, and the throw is counted.
          expect(() => String(value)).toThrow();
          expect(touches).not.toStrictEqual(noTouches());
        }
      }),
      { numRuns: TOTALITY_NUM_RUNS },
    );

    // Every source and every result of typeof must have come up, and some hooked values.
    for (const [source, count] of Object.entries(coverage.sources)) {
      expect(count, `values from the '${source}' source`).toBeGreaterThan(0);
    }
    for (const [type, count] of Object.entries(coverage.types)) {
      expect(count, `values of typeof '${type}'`).toBeGreaterThan(0);
    }
    expect(coverage.hooked).toBeGreaterThan(0);
  });

  // **Validates: Requirements 6.4, 6.5, 9.5**
  it('Feature: sharing, Property 10: Decode deterministik', () => {
    const coverage: DeterminismCoverage = { results: emptyTotalityCoverage(), differentPairs: 0 };

    fc.assert(
      fc.property(boundedStringArb(), boundedStringArb(), (x, y) => {
        // Requirement 6.5 is about inputs within the input limit.
        expect(x.length).toBeLessThanOrEqual(SHARE_MAX_INPUT_LENGTH);
        expect(y.length).toBeLessThanOrEqual(SHARE_MAX_INPUT_LENGTH);
        // A separately built string with the same UTF-16 code units, lone surrogates included,
        // so the result cannot depend on which string object holds the input.
        const xCopy = x.split('').join('');
        expect(xCopy).toBe(x);

        // Requirement 6.5: two calls in a row give Deep_Equal results.
        const first = decodeWithoutThrow(x);
        const again = decodeWithoutThrow(x);
        // Requirement 6.4: decoding another string in between changes nothing, so no call
        // leaves state behind for the next one.
        const other = decodeWithoutThrow(y);
        const later = decodeWithoutThrow(x);
        const fromCopy = decodeWithoutThrow(xCopy);
        const otherAgain = decodeWithoutThrow(y);

        expectDecodeResultShape(first, coverage.results);
        expect(again).toStrictEqual(first);
        expect(later).toStrictEqual(first);
        expect(fromCopy).toStrictEqual(first);
        expect(otherAgain).toStrictEqual(other);

        // Every success is a new object tree: no result object, State, grid, cell, critter, or
        // nested object is shared with another call's result.
        const successes = [first, again, later, fromCopy, other, otherAgain].filter((r) => r.ok);
        expect(countSharedObjects(successes), 'objects shared by two results').toBe(0);

        if (outcomeKey(first) !== outcomeKey(other)) {
          coverage.differentPairs += 1;
        }
      }),
      { numRuns: NUM_RUNS },
    );

    // Successes and failures must both have come up, and pairs whose y decodes differently
    // from x, or the decode in between could not have disturbed anything.
    const failures = DECODE_ERRORS.reduce(
      (sum, reason) => sum + coverage.results.reasons[reason],
      0,
    );
    expect(coverage.results.ok).toBeGreaterThan(0);
    expect(failures).toBeGreaterThan(0);
    expect(coverage.differentPairs).toBeGreaterThan(0);
  });

  // **Validates: Requirements 3.4**
  it('Feature: sharing, Property 13: Versi tak didukung ditolak sebagai unsupported_version', () => {
    const coverage = emptyVersionCoverage();

    fc.assert(
      fc.property(
        unsupportedVersionArb(),
        payloadCaseArb(),
        affixArb(),
        (version, payloadCase, affix) => {
          // Requirement 3.4 is about a Version_Prefix that matches the pattern of Requirement
          // 3.3 and holds a version other than FORMAT_VERSION.
          expect(version).toMatch(VERSION_DIGITS_PATTERN);
          expect(version).not.toBe(SUPPORTED_VERSION);
          if (version === String(UNSUPPORTED_VERSION_MIN)) {
            coverage.smallest += 1;
          }
          if (version === String(UNSUPPORTED_VERSION_MAX)) {
            coverage.largest += 1;
          }
          if (version.length > SAFE_INTEGER_DIGITS) {
            coverage.long += 1;
          }
          coverage.payloads[payloadCase.kind] += 1;

          const { payload } = payloadCase;
          const input = 'v' + version + '.' + payload;
          const wrapped = withAffix(input, affix);
          // Within the input limit, so 'too_long' cannot come first.
          expect(wrapped.length).toBeLessThanOrEqual(SHARE_MAX_INPUT_LENGTH);

          // Requirement 3.4: the version alone gives the reason, whatever the payload holds.
          expect(decodeWithoutThrow(input)).toStrictEqual({
            ok: false,
            reason: 'unsupported_version',
          });
          // Normalization (Requirement 6.1) runs before the prefix check, so '#' and ASCII
          // whitespace around the input change nothing.
          expect(decodeWithoutThrow(wrapped)).toStrictEqual({
            ok: false,
            reason: 'unsupported_version',
          });

          // Control: the same payload after VERSION_PREFIX. A payload from a valid State
          // decodes, so only the version made the decode above fail. An empty payload or one
          // with a character outside the alphabet is malformed, so the version was checked
          // before the payload.
          const control = decodeWithoutThrow(VERSION_PREFIX + payload);
          if (payloadCase.kind === 'valid') {
            expect(control).toStrictEqual({ ok: true, state: payloadCase.state });
          } else if (payloadCase.kind === 'empty' || payloadCase.kind === 'nonAlphabet') {
            expect(control).toStrictEqual({ ok: false, reason: 'malformed_payload' });
          }
          if (!control.ok) {
            coverage.invalidPayloads[payloadCase.kind] += 1;
          }
        },
      ),
      { numRuns: NUM_RUNS },
    );

    // Both ends of the design.md range and a version longer than any safe integer must have
    // come up.
    expect(coverage.smallest).toBeGreaterThan(0);
    expect(coverage.largest).toBeGreaterThan(0);
    expect(coverage.long).toBeGreaterThan(0);
    // Every kind of payload must have come up, and every kind but 'valid' must have given
    // payloads that fail to decode after VERSION_PREFIX too.
    for (const kind of PAYLOAD_KINDS) {
      expect(coverage.payloads[kind], `${kind} payloads`).toBeGreaterThan(0);
      if (kind !== 'valid') {
        expect(coverage.invalidPayloads[kind], `invalid ${kind} payloads`).toBeGreaterThan(0);
      }
    }
  });
});
