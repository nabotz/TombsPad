// Share payload format v1: the binary layout of one State before base64url (see "Tata letak
// biner v1" in .kiro/specs/sharing/design.md). Internal module; not exported from index.ts.
//
// The layout is canonical: every valid State has exactly one v1 byte sequence. encodePayload
// writes that sequence, and decodePayload accepts nothing else. Every varint is minimal, every
// small field is range-checked, specials are listed in strictly increasing cell order, unused
// bits are zero, and no byte may follow the last critter.
//
// decodePayload only checks what the bytes and the header can show. Three cross-field rules are
// left to isValidState in decode.ts: critter id < nextCritterId, unique critter ids, and a
// portalPair inside the grid. A payload that breaks one of them decodes to a candidate State
// that isValidState rejects as 'invalid_state', so it never round-trips as ok.

import {
  COLOR_COUNT,
  FORMAT_VERSION,
  GRID_MAX_SIZE,
  MAX_CRITTERS,
  SCALE_IDS,
  SEED_MAX,
  TEMPO_MAX,
  TEMPO_MIN,
} from '../model/index';
import type {
  Cell,
  CellSpecial,
  ColorIndex,
  Critter,
  CritterCounters,
  CritterType,
  Direction,
  Position,
  State,
} from '../model/index';
import { ByteReader } from './byteReader';
import { ByteWriter } from './byteWriter';
import { fail } from './failure';

// Enum code tables. The index of each value is its code in format v1, so the order is frozen.
// The scaleId code is the index into SCALE_IDS from the core model.
const CRITTER_TYPE_CODES = [
  'ghost',
  'pumpkin',
  'bat',
  'spider',
] as const satisfies ReadonlyArray<CritterType>;
const DIRECTION_CODES = ['up', 'down', 'left', 'right'] as const satisfies ReadonlyArray<Direction>;

// Cell special codes 0..3. Code 3 is a portal without a portalPair.
const SPECIAL_CODES = [
  'tombstone',
  'web',
  'candle',
  'portal',
] as const satisfies ReadonlyArray<CellSpecial>;

// Cell special code 4: a portal with a portalPair. Its x and y bytes follow the code.
const PORTAL_WITH_PAIR_CODE = 4;

// Color nibble: 0..COLOR_COUNT - 1 is the colorIndex, COLOR_COUNT (8) is an empty cell, and
// 9..15 are illegal.
const EMPTY_COLOR_NIBBLE = COLOR_COUNT;

// Two nibbles per byte: the even cell in the high nibble, the odd cell in the low nibble.
const NIBBLE_BASE = 16;

// The header stores width - 1 and height - 1, so a dimension byte is 0..GRID_MAX_SIZE - 1.
const DIMENSION_BYTE_MAX = GRID_MAX_SIZE - 1;

// typeDir byte = typeCode * DIRECTION_COUNT + directionCode, so it is 0..15 and its high
// nibble is always zero.
const DIRECTION_COUNT = DIRECTION_CODES.length;
const TYPE_DIR_MAX = CRITTER_TYPE_CODES.length * DIRECTION_COUNT - 1;

// Critter flags. Bit 0: the counters field is present. Bit 1: counters.slowBeatCounter is
// present. Bit 2: counters.zigzagStep is present. A counter bit needs the counters bit, so only
// 0 (no counters), 1 (counters: {}), 3, 5, and 7 are legal. Flags are one byte, so bitwise
// operators on them are exact.
const FLAG_COUNTERS = 1;
const FLAG_SLOW_BEAT_COUNTER = 2;
const FLAG_ZIGZAG_STEP = 4;
const LEGAL_FLAGS: ReadonlyArray<number> = [0, 1, 3, 5, 7];

// Upper bound of critter ids, nextCritterId, and counters.
const SAFE_INTEGER_MAX = Number.MAX_SAFE_INTEGER;

/**
 * Writes `state` as a format v1 payload: header (A), color field (B), sparse special list (C),
 * then critters (D). Only reads `state`; never changes it.
 *
 * Precondition: `state` is a valid State (encodeState checks isValidState first). A value out of
 * range for its field is a bug in the caller and throws a RangeError from ByteWriter,
 * encodeVarint, or codeOf instead of producing a corrupt payload.
 */
export function encodePayload(state: State): Uint8Array {
  const { width, height, cells } = state.grid;
  const cellCount = width * height;
  const out = new ByteWriter();

  // A. Header.
  out.byte(width - 1);
  out.byte(height - 1);
  out.byte(codeOf(SCALE_IDS, state.scaleId));
  out.varint(state.tempo - TEMPO_MIN);
  out.varint(state.seed);
  out.varint(state.nextCritterId);

  // B. Color field: one nibble per cell. When cellCount is odd, the low nibble of the last
  // byte is 0.
  for (let i = 0; i < cellCount; i += 2) {
    const high = colorNibble(cells[i]);
    const low = i + 1 < cellCount ? colorNibble(cells[i + 1]) : 0;
    out.byte(high * NIBBLE_BASE + low);
  }

  // C. Special list: only cells with a special, in increasing cell index order.
  let specialCount = 0;
  for (let i = 0; i < cellCount; i++) {
    if (cells[i].special !== undefined) {
      specialCount += 1;
    }
  }
  out.varint(specialCount);
  for (let i = 0; i < cellCount; i++) {
    const { special, portalPair } = cells[i];
    if (special === undefined) {
      continue;
    }
    out.varint(i);
    if (special === 'portal' && portalPair !== undefined) {
      out.byte(PORTAL_WITH_PAIR_CODE);
      out.byte(portalPair.x);
      out.byte(portalPair.y);
    } else {
      out.byte(codeOf(SPECIAL_CODES, special));
    }
  }

  // D. Critters, in State order.
  out.byte(state.critters.length);
  for (const critter of state.critters) {
    writeCritter(out, critter);
  }

  return out.toBytes();
}

/**
 * Reads a format v1 payload into a candidate State with `version: FORMAT_VERSION` (the version
 * travels in the Version_Prefix, not in the payload). Every cell, critter, position, and
 * counters object is a new plain object, and optional fields that are absent are left out.
 *
 * Fails with DecodeFailure('malformed_payload') when the bytes are not the canonical v1 form:
 * a read past the end, an over-long varint, a field out of its range (grid size, scaleId,
 * tempo, seed, nextCritterId, counters, critter count, critter position), a color nibble
 * 9..15, a non-zero padding nibble, special indices that are not strictly increasing, a
 * special code >= 5, a typeDir byte > 15, illegal flags, or bytes left after the last critter.
 *
 * Does not call isValidState; decode.ts does (see the file comment for the rules left to it).
 */
export function decodePayload(bytes: Uint8Array): State {
  const reader = new ByteReader(bytes);

  // A. Header.
  const width = readDimension(reader);
  const height = readDimension(reader);
  const scaleId = lookup(SCALE_IDS, reader.byte());
  const tempo = TEMPO_MIN + reader.varint(TEMPO_MAX - TEMPO_MIN);
  const seed = reader.varint(SEED_MAX);
  const nextCritterId = reader.varint(SAFE_INTEGER_MAX);
  const cellCount = width * height;

  // B. Color field. Cells are created as bytes are read, so a truncated payload fails before
  // the whole grid is allocated.
  const cells: Cell[] = [];
  for (let i = 0; i < cellCount; i += 2) {
    const byte = reader.byte();
    const low = byte % NIBBLE_BASE;
    cells.push({ colorIndex: colorFromNibble(Math.floor(byte / NIBBLE_BASE)) });
    if (i + 1 < cellCount) {
      cells.push({ colorIndex: colorFromNibble(low) });
    } else if (low !== 0) {
      fail('malformed_payload');
    }
  }

  // C. Special list. Strictly increasing indices rule out duplicates and other orders.
  const specialCount = reader.varint(cellCount);
  let previousIndex = -1;
  for (let n = 0; n < specialCount; n++) {
    const index = reader.varint(cellCount - 1);
    if (index <= previousIndex) {
      fail('malformed_payload');
    }
    previousIndex = index;
    const { colorIndex } = cells[index];
    const code = reader.byte();
    if (code === PORTAL_WITH_PAIR_CODE) {
      // Range 0..255 only; isValidState checks that the pair is inside the grid.
      const x = reader.byte();
      const y = reader.byte();
      const portalPair: Position = { x, y };
      cells[index] = { colorIndex, special: 'portal', portalPair };
    } else {
      cells[index] = { colorIndex, special: lookup(SPECIAL_CODES, code) };
    }
  }

  // D. Critters, in payload order.
  const critterCount = reader.byte();
  if (critterCount > MAX_CRITTERS) {
    fail('malformed_payload');
  }
  const critters: Critter[] = [];
  for (let n = 0; n < critterCount; n++) {
    critters.push(readCritter(reader, width, height));
  }

  if (!reader.atEnd()) {
    fail('malformed_payload');
  }

  return {
    version: FORMAT_VERSION,
    grid: { width, height, cells },
    critters,
    scaleId,
    tempo,
    seed,
    nextCritterId,
  };
}

/** Writes one critter record: typeDir, x, y, id, flags, then the counters that are present. */
function writeCritter(out: ByteWriter, critter: Critter): void {
  const typeCode = codeOf(CRITTER_TYPE_CODES, critter.type);
  const directionCode = codeOf(DIRECTION_CODES, critter.direction);
  out.byte(typeCode * DIRECTION_COUNT + directionCode);
  out.byte(critter.position.x);
  out.byte(critter.position.y);
  out.varint(critter.id);

  const { counters } = critter;
  if (counters === undefined) {
    out.byte(0);
    return;
  }
  const { slowBeatCounter, zigzagStep } = counters;
  out.byte(
    FLAG_COUNTERS +
      (slowBeatCounter === undefined ? 0 : FLAG_SLOW_BEAT_COUNTER) +
      (zigzagStep === undefined ? 0 : FLAG_ZIGZAG_STEP),
  );
  if (slowBeatCounter !== undefined) {
    out.varint(slowBeatCounter);
  }
  if (zigzagStep !== undefined) {
    out.varint(zigzagStep);
  }
}

/** Reads one critter record. Its position must be inside the width × height grid. */
function readCritter(reader: ByteReader, width: number, height: number): Critter {
  const typeDir = reader.byte();
  if (typeDir > TYPE_DIR_MAX) {
    fail('malformed_payload');
  }
  const type = lookup(CRITTER_TYPE_CODES, Math.floor(typeDir / DIRECTION_COUNT));
  const direction = lookup(DIRECTION_CODES, typeDir % DIRECTION_COUNT);
  const x = readCoordinate(reader, width);
  const y = readCoordinate(reader, height);
  const position: Position = { x, y };
  const id = reader.varint(SAFE_INTEGER_MAX);

  const flags = reader.byte();
  if (!LEGAL_FLAGS.includes(flags)) {
    fail('malformed_payload');
  }
  if ((flags & FLAG_COUNTERS) === 0) {
    return { id, type, position, direction };
  }
  // slowBeatCounter comes before zigzagStep in the payload.
  const slowBeatCounter =
    (flags & FLAG_SLOW_BEAT_COUNTER) !== 0 ? reader.varint(SAFE_INTEGER_MAX) : undefined;
  const zigzagStep = (flags & FLAG_ZIGZAG_STEP) !== 0 ? reader.varint(SAFE_INTEGER_MAX) : undefined;
  const counters: CritterCounters = {
    ...(slowBeatCounter === undefined ? {} : { slowBeatCounter }),
    ...(zigzagStep === undefined ? {} : { zigzagStep }),
  };
  return { id, type, position, direction, counters };
}

/** Reads a stored `size - 1` byte and returns the grid dimension 1..GRID_MAX_SIZE. */
function readDimension(reader: ByteReader): number {
  const stored = reader.byte();
  if (stored > DIMENSION_BYTE_MAX) {
    fail('malformed_payload');
  }
  return stored + 1;
}

/** Reads a coordinate byte that must be less than `size`. */
function readCoordinate(reader: ByteReader, size: number): number {
  const value = reader.byte();
  if (value >= size) {
    fail('malformed_payload');
  }
  return value;
}

/** Color nibble of a cell: its colorIndex, or EMPTY_COLOR_NIBBLE for an empty cell. */
function colorNibble(cell: Cell): number {
  return cell.colorIndex === null ? EMPTY_COLOR_NIBBLE : cell.colorIndex;
}

/** colorIndex of a color nibble, null for EMPTY_COLOR_NIBBLE, or fails for 9..15. */
function colorFromNibble(nibble: number): ColorIndex | null {
  if (nibble === EMPTY_COLOR_NIBBLE) {
    return null;
  }
  if (!isColorIndex(nibble)) {
    fail('malformed_payload');
  }
  return nibble;
}

/** True for 0..COLOR_COUNT - 1. Callers pass a nibble, which is already a non-negative integer. */
function isColorIndex(nibble: number): nibble is ColorIndex {
  return nibble < COLOR_COUNT;
}

/**
 * Code of `value` in `table`. Throws a RangeError when `value` has no code, which only happens
 * if encodePayload is called with an invalid State.
 */
function codeOf<T>(table: ReadonlyArray<T>, value: T): number {
  const code = table.indexOf(value);
  if (code < 0) {
    throw new RangeError(`encodePayload: no format v1 code for ${String(value)}`);
  }
  return code;
}

/** Value of `code` in `table`, or fails as 'malformed_payload' when the code is out of range. */
function lookup<T>(table: ReadonlyArray<T>, code: number): T {
  if (code >= table.length) {
    fail('malformed_payload');
  }
  return table[code];
}
