// Shared fast-check generators for the core model (Requirement 11). Parts A, B, and C use them
// in their property tests.
//
// Every value they produce, including every value tried while shrinking, is valid when placed
// in a State. Validity comes from construction, not from filters: optional fields are assembled
// in `map` from a tuple, so an absent field is left out instead of set to undefined, and a
// portalPair only comes with special: 'portal'. All randomness comes from fast-check, so the
// same seed gives the same values.

import * as fc from 'fast-check';
import {
  DEFAULT_GRID_SIZE,
  FORMAT_VERSION,
  GRID_MAX_SIZE,
  GRID_MIN_SIZE,
  MAX_CRITTERS,
  SCALE_IDS,
  SEED_MAX,
  TEMPO_MAX,
  TEMPO_MIN,
} from '../../../src/core/model/index';
import type {
  Cell,
  CellSpecial,
  ColorIndex,
  Critter,
  CritterCounters,
  CritterType,
  Direction,
  Grid,
  Position,
  ScaleId,
  State,
} from '../../../src/core/model/index';

/** Options of gridArb. Fields that are not set, or set to undefined, use the default. */
export interface GridArbOptions {
  /** Exact grid width. Default: any integer from GRID_MIN_SIZE to DEFAULT_GRID_SIZE. */
  readonly width?: number;
  /** Exact grid height. Default: any integer from GRID_MIN_SIZE to DEFAULT_GRID_SIZE. */
  readonly height?: number;
  /** When false, no cell gets special or portalPair. Default: true. */
  readonly stretchFields?: boolean;
}

/** Options of stateArb: the GridArbOptions plus the range of the critter count. */
export interface StateArbOptions extends GridArbOptions {
  /** Fewest critters, an integer from 0 to MAX_CRITTERS. Default: 0. */
  readonly minCritters?: number;
  /** Most critters, an integer from 0 to MAX_CRITTERS. Default: 8. */
  readonly maxCritters?: number;
}

/** Default maxCritters of stateArb (Requirement 11.8). */
const DEFAULT_MAX_CRITTERS = 8;

/**
 * Largest critter id that stateArb draws. Small enough to read in a counterexample, and wide
 * enough that MAX_CRITTERS unique ids are found quickly and the ids are often not 0..n - 1.
 */
const STATE_CRITTER_ID_MAX = 999;

/** Same rule as isStrictInteger in validate.ts, which index.ts does not export. */
function isStrictInteger(v: unknown): v is number {
  return typeof v === 'number' && Number.isInteger(v) && !Object.is(v, -0);
}

/** Throws a RangeError naming `name` unless `value` is an integer from `min` to `max`. */
function checkIntegerOption(name: string, value: unknown, min: number, max: number): void {
  if (isStrictInteger(value) && value >= min && value <= max) {
    return;
  }
  const shown = typeof value !== 'number' ? typeof value : Object.is(value, -0) ? '-0' : `${value}`;
  throw new RangeError(`${name} must be an integer from ${min} to ${max}, got ${shown}`);
}

/** Throws a RangeError naming `name` unless `value` is an integer GRID_MIN_SIZE..GRID_MAX_SIZE. */
function checkGridSize(name: 'width' | 'height', value: unknown): void {
  checkIntegerOption(name, value, GRID_MIN_SIZE, GRID_MAX_SIZE);
}

/**
 * `arb` in about 1 of `1 + nullWeight` draws, null otherwise. Unlike fc.option, the value can
 * be the rare case. Cross-shrinking lets a failing value shrink to null.
 */
function sometimes<T>(arb: fc.Arbitrary<T>, nullWeight: number): fc.Arbitrary<T | null> {
  return fc.oneof(
    { withCrossShrink: true },
    { arbitrary: fc.constant(null), weight: nullWeight },
    { arbitrary: arb, weight: 1 },
  );
}

/** Integer 0..size - 1. One draw in four is an edge (0 or size - 1), so edges come up often. */
function coordinateArb(size: number): fc.Arbitrary<number> {
  return fc.oneof(
    { arbitrary: fc.integer({ min: 0, max: size - 1 }), weight: 3 },
    { arbitrary: fc.constantFrom(0, size - 1), weight: 1 },
  );
}

/** Position inside a width × height grid. Coordinates are never -0. */
function boundedPositionArb(width: number, height: number): fc.Arbitrary<Position> {
  return fc
    .tuple(coordinateArb(width), coordinateArb(height))
    .map(([x, y]): Position => ({ x, y }));
}

function cellSpecialArb(): fc.Arbitrary<CellSpecial> {
  return fc.constantFrom<CellSpecial>('tombstone', 'web', 'candle', 'portal');
}

/** Counters with each field present in 2 of 3 draws, so `{}` also comes up. */
function countersArb(): fc.Arbitrary<CritterCounters> {
  const counter = fc.option(fc.nat({ max: Number.MAX_SAFE_INTEGER }), { nil: null, freq: 3 });
  return fc.tuple(counter, counter).map(([slowBeatCounter, zigzagStep]): CritterCounters => ({
    ...(slowBeatCounter === null ? {} : { slowBeatCounter }),
    ...(zigzagStep === null ? {} : { zigzagStep }),
  }));
}

/** Any ColorIndex, 0 to COLOR_COUNT - 1. */
export function colorIndexArb(): fc.Arbitrary<ColorIndex> {
  return fc.constantFrom<ColorIndex>(0, 1, 2, 3, 4, 5, 6, 7);
}

/** Any ScaleId in SCALE_IDS. */
export function scaleIdArb(): fc.Arbitrary<ScaleId> {
  return fc.constantFrom(...SCALE_IDS);
}

export function directionArb(): fc.Arbitrary<Direction> {
  return fc.constantFrom<Direction>('up', 'down', 'left', 'right');
}

export function critterTypeArb(): fc.Arbitrary<CritterType> {
  return fc.constantFrom<CritterType>('ghost', 'pumpkin', 'bat', 'spider');
}

/**
 * Cell for a width × height grid. About 1 cell in 6 is empty. With stretchFields (default
 * true), about 1 cell in 10 has a special; a 'portal' gets a portalPair inside the grid in
 * 2 of 3 cases. Throws a RangeError naming `width` or `height` if either is not an integer
 * from GRID_MIN_SIZE to GRID_MAX_SIZE.
 */
export function cellArb(
  width: number,
  height: number,
  options: { readonly stretchFields?: boolean } = {},
): fc.Arbitrary<Cell> {
  checkGridSize('width', width);
  checkGridSize('height', height);
  const { stretchFields = true } = options;
  const colorIndex = fc.option(colorIndexArb(), { nil: null });
  if (!stretchFields) {
    return colorIndex.map((c): Cell => ({ colorIndex: c }));
  }
  return fc
    .tuple(
      colorIndex,
      sometimes(cellSpecialArb(), 9),
      fc.option(boundedPositionArb(width, height), { nil: null, freq: 3 }),
    )
    .map(([c, special, portalPair]): Cell => {
      if (special === null) {
        return { colorIndex: c };
      }
      if (special !== 'portal' || portalPair === null) {
        return { colorIndex: c, special };
      }
      return { colorIndex: c, special, portalPair };
    });
}

/**
 * Grid with `width × height` cells from cellArb. Unset dimensions are picked separately from
 * GRID_MIN_SIZE to DEFAULT_GRID_SIZE. The dimensions are drawn first and the cells are built
 * for those exact dimensions, so shrinking keeps the length of `cells` right. Throws a
 * RangeError naming `width` or `height` if a set dimension is not an integer from
 * GRID_MIN_SIZE to GRID_MAX_SIZE.
 */
export function gridArb(options: GridArbOptions = {}): fc.Arbitrary<Grid> {
  const { width, height, stretchFields = true } = options;
  if (width !== undefined) {
    checkGridSize('width', width);
  }
  if (height !== undefined) {
    checkGridSize('height', height);
  }
  const sizeArb = (size: number | undefined): fc.Arbitrary<number> =>
    size === undefined
      ? fc.integer({ min: GRID_MIN_SIZE, max: DEFAULT_GRID_SIZE })
      : fc.constant(size);
  return fc
    .tuple(sizeArb(width), sizeArb(height))
    .chain(([w, h]) =>
      fc
        .array(cellArb(w, h, { stretchFields }), { minLength: w * h, maxLength: w * h })
        .map((cells): Grid => ({ width: w, height: h, cells })),
    );
}

/** Position inside `grid`, with edge coordinates (0 and size - 1) favored. */
export function positionArb(grid: Grid): fc.Arbitrary<Position> {
  return boundedPositionArb(grid.width, grid.height);
}

/** Every Critter field except id. */
type CritterFields = Omit<Critter, 'id'>;

/** Critter fields inside `grid`. With stretchFields, about 1 in 3 has counters, sometimes `{}`. */
function critterFieldsArb(grid: Grid, stretchFields: boolean): fc.Arbitrary<CritterFields> {
  return fc
    .tuple(
      critterTypeArb(),
      positionArb(grid),
      directionArb(),
      stretchFields ? sometimes(countersArb(), 2) : fc.constant(null),
    )
    .map(([type, position, direction, counters]): CritterFields =>
      counters === null ? { type, position, direction } : { type, position, direction, counters },
    );
}

/**
 * Critter inside `grid`. The id is any integer from 0 to 2^31 - 1, so a State that holds the
 * critter can use `id + 1` as nextCritterId and still allocate many more ids. With
 * stretchFields (default true), about 1 critter in 3 has counters, sometimes `{}`.
 */
export function critterArb(
  grid: Grid,
  options: { readonly stretchFields?: boolean } = {},
): fc.Arbitrary<Critter> {
  const { stretchFields = true } = options;
  return fc
    .tuple(fc.nat(), critterFieldsArb(grid, stretchFields))
    .map(([id, fields]): Critter => ({ id, ...fields }));
}

/** The critters of one State and the nextCritterId that goes with them. */
interface StateCritters {
  readonly critters: ReadonlyArray<Critter>;
  readonly nextCritterId: number;
}

/**
 * minCritters..maxCritters critters inside `grid`, with unique ids from 0 to
 * STATE_CRITTER_ID_MAX, and nextCritterId = max(ids) + 1, or 0 when there are none.
 *
 * fc.uniqueArray keeps the ids unique and the count inside the range, also while shrinking:
 * a shrink that would repeat an id drops that critter, and fast-check's own length filter
 * rejects any result shorter than minCritters. nextCritterId is computed in `map`, so it
 * follows the ids down when they shrink. `size: 'max'` lets the count use the whole range
 * instead of fast-check's default cap of 10 items.
 *
 * Each critter draws its own position with no uniqueness rule, so critters on the same
 * position (Requirement 4.19) come up often: positionArb favors edge coordinates, and many
 * grids are small.
 */
function stateCrittersArb(
  grid: Grid,
  minCritters: number,
  maxCritters: number,
  stretchFields: boolean,
): fc.Arbitrary<StateCritters> {
  const entry = fc.tuple(
    fc.nat({ max: STATE_CRITTER_ID_MAX }),
    critterFieldsArb(grid, stretchFields),
  );
  return fc
    .uniqueArray(entry, {
      minLength: minCritters,
      maxLength: maxCritters,
      selector: ([id]) => id,
      size: 'max',
    })
    .map((entries): StateCritters => {
      const critters = entries.map(([id, fields]): Critter => ({ id, ...fields }));
      const nextCritterId = critters.reduce((next, { id }) => Math.max(next, id + 1), 0);
      return { critters, nextCritterId };
    });
}

/**
 * Valid State. The grid comes from gridArb(options), then the critters are built for that
 * exact grid, so shrinking the grid never leaves a critter outside it. scaleId, tempo
 * (TEMPO_MIN..TEMPO_MAX), and seed (0..SEED_MAX) are drawn on their own, and version is
 * FORMAT_VERSION. Defaults: minCritters 0, maxCritters 8, stretchFields true.
 *
 * Throws a RangeError naming the option, before any value is drawn, if `width` or `height`
 * is set and not an integer from GRID_MIN_SIZE to GRID_MAX_SIZE, if `minCritters` or
 * `maxCritters` is not an integer from 0 to MAX_CRITTERS, or if `minCritters` is greater than
 * `maxCritters` once the defaults are applied.
 */
export function stateArb(options: StateArbOptions = {}): fc.Arbitrary<State> {
  const { stretchFields = true, minCritters = 0, maxCritters = DEFAULT_MAX_CRITTERS } = options;
  const grids = gridArb(options); // checks width and height
  checkIntegerOption('minCritters', minCritters, 0, MAX_CRITTERS);
  checkIntegerOption('maxCritters', maxCritters, 0, MAX_CRITTERS);
  if (minCritters > maxCritters) {
    throw new RangeError(
      `minCritters (${minCritters}) must not be greater than maxCritters (${maxCritters})`,
    );
  }
  const gridsWithCritters = grids.chain((grid) =>
    stateCrittersArb(grid, minCritters, maxCritters, stretchFields).map(
      ({ critters, nextCritterId }) => ({ grid, critters, nextCritterId }),
    ),
  );
  return fc
    .tuple(
      gridsWithCritters,
      scaleIdArb(),
      fc.integer({ min: TEMPO_MIN, max: TEMPO_MAX }),
      fc.nat({ max: SEED_MAX }),
    )
    .map(([{ grid, critters, nextCritterId }, scaleId, tempo, seed]): State => ({
      version: FORMAT_VERSION,
      grid,
      critters,
      scaleId,
      tempo,
      seed,
      nextCritterId,
    }));
}
