// State factory: builds the starting State of a new creation from optional settings.

import {
  DEFAULT_GRID_SIZE,
  DEFAULT_SCALE_ID,
  DEFAULT_TEMPO,
  FORMAT_VERSION,
  GRID_MAX_SIZE,
  GRID_MIN_SIZE,
  SCALE_IDS,
  SEED_MAX,
  TEMPO_MAX,
  TEMPO_MIN,
} from './constants';
import type { Cell, ScaleId, State } from './types';
import { isStrictInteger } from './validate';

/** Settings for createInitialState. A missing or undefined option uses its default. */
export interface CreateInitialStateOptions {
  readonly width?: number;
  readonly height?: number;
  readonly scaleId?: ScaleId;
  readonly tempo?: number;
  readonly seed?: number;
}

type IntegerOptionName = 'width' | 'height' | 'tempo' | 'seed';

const DEFAULT_SEED = 0;

/**
 * Describes a received option value for an error message. Only numbers and strings are shown;
 * other values are named by type, so objects and symbols are never converted to strings.
 */
function describeValue(value: unknown): string {
  if (typeof value === 'number') {
    return Object.is(value, -0) ? '-0' : String(value);
  }
  if (typeof value === 'string') {
    return JSON.stringify(value);
  }
  return value === null ? 'null' : `a value of type ${typeof value}`;
}

/** Returns `fallback` for undefined, the value for a strict integer in min..max, else throws. */
function integerOption(
  name: IntegerOptionName,
  value: unknown,
  min: number,
  max: number,
  fallback: number,
): number {
  if (value === undefined) {
    return fallback;
  }
  if (isStrictInteger(value) && value >= min && value <= max) {
    return value;
  }
  throw new RangeError(
    `createInitialState: option "${name}" must be an integer from ${min} to ${max}, got ${describeValue(value)}`,
  );
}

function isScaleId(value: unknown): value is ScaleId {
  return typeof value === 'string' && (SCALE_IDS as ReadonlyArray<string>).includes(value);
}

/** Returns DEFAULT_SCALE_ID for undefined, the value when it is in SCALE_IDS, else throws. */
function scaleIdOption(value: unknown): ScaleId {
  if (value === undefined) {
    return DEFAULT_SCALE_ID;
  }
  if (isScaleId(value)) {
    return value;
  }
  throw new RangeError(
    `createInitialState: option "scaleId" must be one of ${SCALE_IDS.join(', ')}, got ${describeValue(value)}`,
  );
}

/**
 * Builds a new State: a width × height grid of empty cells, no critters, nextCritterId 0, and
 * version FORMAT_VERSION. Missing or undefined options use the defaults (16 × 16 grid,
 * DEFAULT_SCALE_ID, DEFAULT_TEMPO, seed 0).
 *
 * Options are checked in the order width, height, scaleId, tempo, seed. The first invalid one
 * throws a RangeError whose message names it. Integers must be strict (see isStrictInteger), so
 * NaN, Infinity, fractions, -0, numeric strings, and null are rejected. The options object is
 * only read, never changed.
 */
export function createInitialState(options?: CreateInitialStateOptions): State {
  const width = integerOption(
    'width',
    options?.width,
    GRID_MIN_SIZE,
    GRID_MAX_SIZE,
    DEFAULT_GRID_SIZE,
  );
  const height = integerOption(
    'height',
    options?.height,
    GRID_MIN_SIZE,
    GRID_MAX_SIZE,
    DEFAULT_GRID_SIZE,
  );
  const scaleId = scaleIdOption(options?.scaleId);
  const tempo = integerOption('tempo', options?.tempo, TEMPO_MIN, TEMPO_MAX, DEFAULT_TEMPO);
  const seed = integerOption('seed', options?.seed, 0, SEED_MAX, DEFAULT_SEED);

  // A new object per cell, so no two cells share a reference.
  const cells: Cell[] = Array.from({ length: width * height }, () => ({ colorIndex: null }));

  return {
    version: FORMAT_VERSION,
    grid: { width, height, cells },
    critters: [],
    scaleId,
    tempo,
    seed,
    nextCritterId: 0,
  };
}
