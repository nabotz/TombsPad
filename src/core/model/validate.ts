// State validator: a type guard that decides whether an unknown value is a valid State.
//
// It reads only the known fields of each type, and each known field has a fixed depth
// (State -> grid -> cells[i] -> portalPair, State -> critters[i] -> position / counters).
// It never recurses into anything else, so circular references, bigint, symbol, and sparse
// arrays cannot make it throw or loop. It never converts a value to a string.

import {
  COLOR_COUNT,
  FORMAT_VERSION,
  GRID_MAX_SIZE,
  GRID_MIN_SIZE,
  MAX_CRITTERS,
  SCALE_IDS,
  SEED_MAX,
  TEMPO_MAX,
  TEMPO_MIN,
} from './constants';
import type {
  Cell,
  CellSpecial,
  Critter,
  CritterCounters,
  CritterType,
  Direction,
  Grid,
  Position,
  ScaleId,
  State,
} from './types';

/**
 * True for a primitive number that is finite, has no fractional part, and is not -0.
 * Numeric strings, Number objects, bigint, NaN, Infinity, and -0 give false.
 */
export function isStrictInteger(v: unknown): v is number {
  return typeof v === 'number' && Number.isInteger(v) && !Object.is(v, -0);
}

/** Field names of one object type. Only `allowed` names may appear; `required` must be own. */
interface Shape {
  readonly required: ReadonlyArray<string>;
  readonly allowed: ReadonlySet<string>;
}

function defineShape<T>(
  required: ReadonlyArray<keyof T & string>,
  optional: ReadonlyArray<keyof T & string>,
): Shape {
  return { required, allowed: new Set<string>([...required, ...optional]) };
}

const STATE_SHAPE: Shape = defineShape<State>(
  ['version', 'grid', 'critters', 'scaleId', 'tempo', 'seed', 'nextCritterId'],
  [],
);
const GRID_SHAPE: Shape = defineShape<Grid>(['width', 'height', 'cells'], []);
const CELL_SHAPE: Shape = defineShape<Cell>(['colorIndex'], ['special', 'portalPair']);
const POSITION_SHAPE: Shape = defineShape<Position>(['x', 'y'], []);
const CRITTER_SHAPE: Shape = defineShape<Critter>(
  ['id', 'type', 'position', 'direction'],
  ['counters'],
);
const COUNTERS_SHAPE: Shape = defineShape<CritterCounters>([], ['slowBeatCounter', 'zigzagStep']);

const CELL_SPECIALS: ReadonlySet<CellSpecial> = new Set<CellSpecial>([
  'tombstone',
  'web',
  'candle',
  'portal',
]);
const CRITTER_TYPES: ReadonlySet<CritterType> = new Set<CritterType>([
  'ghost',
  'pumpkin',
  'bat',
  'spider',
]);
const DIRECTIONS: ReadonlySet<Direction> = new Set<Direction>(['up', 'down', 'left', 'right']);
const SCALE_ID_SET: ReadonlySet<ScaleId> = new Set<ScaleId>(SCALE_IDS);

/** An object that is not null and not an array. Holes in sparse arrays read as undefined. */
function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * True when every own key of `obj` is an allowed string name whose value is not undefined,
 * and every required name is an own key.
 *
 * Keys come from Reflect.ownKeys, not Object.keys, so symbol keys and non-enumerable keys
 * also count as own properties. A symbol key is never an allowed name, so it is rejected
 * (Requirement 4.18). Reflect.ownKeys cannot throw on a plain object; only a Proxy could.
 * The value is read only after the name passes, so an own `__proto__` key is never read.
 */
function hasShape(obj: Readonly<Record<string, unknown>>, shape: Shape): boolean {
  for (const key of Reflect.ownKeys(obj)) {
    if (typeof key !== 'string' || !shape.allowed.has(key) || obj[key] === undefined) {
      return false;
    }
  }
  for (const key of shape.required) {
    if (!Object.hasOwn(obj, key)) {
      return false;
    }
  }
  return true;
}

function isIntegerInRange(v: unknown, min: number, max: number): v is number {
  return isStrictInteger(v) && v >= min && v <= max;
}

function isMemberOf<T extends string>(set: ReadonlySet<T>, value: unknown): value is T {
  return typeof value === 'string' && (set as ReadonlySet<string>).has(value);
}

/** A Position whose x and y are strict integers inside a width × height grid. */
function isInBoundsPosition(value: unknown, width: number, height: number): boolean {
  return (
    isRecord(value) &&
    hasShape(value, POSITION_SHAPE) &&
    isIntegerInRange(value.x, 0, width - 1) &&
    isIntegerInRange(value.y, 0, height - 1)
  );
}

/**
 * True when `value` is a valid Cell for a `width` × `height` grid, by the same rules
 * isValidState applies to each cell (Requirement 4.3, 4.7, 4.8, 4.9, 4.18, 4.21): only the
 * Cell field names, `colorIndex` null or a strict integer 0..COLOR_COUNT − 1, `special` an
 * exact CellSpecial name, no optional field set to undefined, and `portalPair` only with
 * `special: 'portal'` and inside the grid. The portalPair coordinates use the strict integer
 * rule, so -0 is rejected here, unlike the public isInBounds helper.
 *
 * Never throws for the same values as isValidState. `width` and `height` are not checked;
 * callers pass the dimensions of a grid they already trust. Exported for grid.ts (withCell)
 * but not re-exported from index.ts, so like isStrictInteger it is not public API.
 */
export function isValidCell(value: unknown, width: number, height: number): boolean {
  if (!isRecord(value) || !hasShape(value, CELL_SHAPE)) {
    return false;
  }
  const { colorIndex } = value;
  if (colorIndex !== null && !isIntegerInRange(colorIndex, 0, COLOR_COUNT - 1)) {
    return false;
  }
  const hasSpecial = Object.hasOwn(value, 'special');
  if (hasSpecial && !isMemberOf(CELL_SPECIALS, value.special)) {
    return false;
  }
  if (Object.hasOwn(value, 'portalPair')) {
    if (!hasSpecial || value.special !== 'portal') {
      return false;
    }
    if (!isInBoundsPosition(value.portalPair, width, height)) {
      return false;
    }
  }
  return true;
}

function isValidGrid(value: unknown): value is Grid {
  if (!isRecord(value) || !hasShape(value, GRID_SHAPE)) {
    return false;
  }
  const { width, height, cells } = value;
  if (
    !isIntegerInRange(width, GRID_MIN_SIZE, GRID_MAX_SIZE) ||
    !isIntegerInRange(height, GRID_MIN_SIZE, GRID_MAX_SIZE)
  ) {
    return false;
  }
  // Length first, so the loop below runs at most GRID_MAX_SIZE² times.
  if (!Array.isArray(cells) || cells.length !== width * height) {
    return false;
  }
  // Index loop: a hole reads as undefined and fails isValidCell.
  for (let i = 0; i < cells.length; i++) {
    if (!isValidCell(cells[i], width, height)) {
      return false;
    }
  }
  return true;
}

function isValidCounters(value: unknown): boolean {
  if (!isRecord(value) || !hasShape(value, COUNTERS_SHAPE)) {
    return false;
  }
  for (const key of COUNTERS_SHAPE.allowed) {
    if (Object.hasOwn(value, key) && !isIntegerInRange(value[key], 0, Number.MAX_SAFE_INTEGER)) {
      return false;
    }
  }
  return true;
}

/** Checks one critter except id uniqueness, which needs the whole list. */
function isValidCritter(value: unknown, grid: Grid, nextCritterId: number): value is Critter {
  if (!isRecord(value) || !hasShape(value, CRITTER_SHAPE)) {
    return false;
  }
  return (
    isMemberOf(CRITTER_TYPES, value.type) &&
    isMemberOf(DIRECTIONS, value.direction) &&
    isInBoundsPosition(value.position, grid.width, grid.height) &&
    isIntegerInRange(value.id, 0, nextCritterId - 1) &&
    (!Object.hasOwn(value, 'counters') || isValidCounters(value.counters))
  );
}

function areValidCritters(value: unknown, grid: Grid, nextCritterId: number): boolean {
  // Count first, so the loop below runs at most MAX_CRITTERS times.
  if (!Array.isArray(value) || value.length > MAX_CRITTERS) {
    return false;
  }
  const seenIds = new Set<number>();
  // Index loop: a hole reads as undefined and fails isValidCritter.
  for (let i = 0; i < value.length; i++) {
    const critter: unknown = value[i];
    if (!isValidCritter(critter, grid, nextCritterId) || seenIds.has(critter.id)) {
      return false;
    }
    seenIds.add(critter.id);
  }
  return true;
}

/**
 * True when `value` is a valid State (Requirement 4). Never throws for values built from
 * plain objects, arrays (sparse ones too), and primitives, including circular structures.
 *
 * Every "integer" here is a strict integer (see isStrictInteger), so -0 is rejected even in
 * positions, unlike the public isInBounds helper.
 */
export function isValidState(value: unknown): value is State {
  if (!isRecord(value) || !hasShape(value, STATE_SHAPE)) {
    return false;
  }
  const { version, grid, critters, scaleId, tempo, seed, nextCritterId } = value;
  return (
    version === FORMAT_VERSION &&
    isMemberOf(SCALE_ID_SET, scaleId) &&
    isIntegerInRange(tempo, TEMPO_MIN, TEMPO_MAX) &&
    isIntegerInRange(seed, 0, SEED_MAX) &&
    isIntegerInRange(nextCritterId, 0, Number.MAX_SAFE_INTEGER) &&
    isValidGrid(grid) &&
    areValidCritters(critters, grid, nextCritterId)
  );
}
