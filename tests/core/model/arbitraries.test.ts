// Unit and coverage tests for the shared fast-check generators in arbitraries.ts
// (Requirement 11). The universal properties of the generators are in arbitraries.prop.test.ts.
//
// @types/node is not installed, and tsconfig.json lists only vite/client in "types", so tsc
// cannot resolve node: modules. The directive above the node:fs import hides that one error.
// Once @types/node is added, tsc reports the directive as unused; delete it then.

// @ts-expect-error -- no @types/node, see the note above
import { readFileSync } from 'node:fs';
import * as fc from 'fast-check';
import { describe, expect, expectTypeOf, it } from 'vitest';
import { COLOR_COUNT, SCALE_IDS, isInBounds } from '../../../src/core/model/index';
import type {
  Cell,
  ColorIndex,
  Critter,
  CritterType,
  Direction,
  Grid,
  Position,
  ScaleId,
  State,
} from '../../../src/core/model/index';
import {
  cellArb,
  colorIndexArb,
  critterArb,
  critterTypeArb,
  directionArb,
  gridArb,
  positionArb,
  scaleIdArb,
  stateArb,
} from './arbitraries';
import type { GridArbOptions, StateArbOptions } from './arbitraries';

// ---------------------------------------------------------------------------------------------
// Exports (Requirement 11.1, 11.2)

/** The value type T of an fc.Arbitrary<T>, or never when A is not an arbitrary. */
type ArbValue<A> = A extends fc.Arbitrary<infer T> ? T : never;

/** A small grid for the arbitraries that take one. */
const SMALL_GRID: Grid = { width: 2, height: 1, cells: [{ colorIndex: null }, { colorIndex: 3 }] };

interface Factory {
  readonly name: string;
  readonly fn: unknown;
  readonly make: () => unknown;
}

const FACTORIES: ReadonlyArray<Factory> = [
  { name: 'colorIndexArb', fn: colorIndexArb, make: () => colorIndexArb() },
  { name: 'scaleIdArb', fn: scaleIdArb, make: () => scaleIdArb() },
  { name: 'directionArb', fn: directionArb, make: () => directionArb() },
  { name: 'critterTypeArb', fn: critterTypeArb, make: () => critterTypeArb() },
  { name: 'cellArb', fn: cellArb, make: () => cellArb(2, 3) },
  { name: 'gridArb', fn: gridArb, make: () => gridArb() },
  { name: 'positionArb', fn: positionArb, make: () => positionArb(SMALL_GRID) },
  { name: 'critterArb', fn: critterArb, make: () => critterArb(SMALL_GRID) },
  { name: 'stateArb', fn: stateArb, make: () => stateArb() },
];

describe('arbitraries.ts exports', () => {
  it.each(FACTORIES)('$name is a function that returns an fc.Arbitrary', ({ fn, make }) => {
    expect(fn).toBeTypeOf('function');
    expect(make()).toBeInstanceOf(fc.Arbitrary);
  });

  it('return fc.Arbitrary of the matching core model type', () => {
    expectTypeOf<ArbValue<ReturnType<typeof colorIndexArb>>>().toEqualTypeOf<ColorIndex>();
    expectTypeOf<ArbValue<ReturnType<typeof scaleIdArb>>>().toEqualTypeOf<ScaleId>();
    expectTypeOf<ArbValue<ReturnType<typeof directionArb>>>().toEqualTypeOf<Direction>();
    expectTypeOf<ArbValue<ReturnType<typeof critterTypeArb>>>().toEqualTypeOf<CritterType>();
    expectTypeOf<ArbValue<ReturnType<typeof cellArb>>>().toEqualTypeOf<Cell>();
    expectTypeOf<ArbValue<ReturnType<typeof gridArb>>>().toEqualTypeOf<Grid>();
    expectTypeOf<ArbValue<ReturnType<typeof positionArb>>>().toEqualTypeOf<Position>();
    expectTypeOf<ArbValue<ReturnType<typeof critterArb>>>().toEqualTypeOf<Critter>();
    expectTypeOf<ArbValue<ReturnType<typeof stateArb>>>().toEqualTypeOf<State>();
  });

  it('take the parameters and option types from the spec', () => {
    type StretchOptions = { readonly stretchFields?: boolean };
    expectTypeOf(colorIndexArb).parameters.toEqualTypeOf<[]>();
    expectTypeOf(scaleIdArb).parameters.toEqualTypeOf<[]>();
    expectTypeOf(directionArb).parameters.toEqualTypeOf<[]>();
    expectTypeOf(critterTypeArb).parameters.toEqualTypeOf<[]>();
    expectTypeOf(cellArb).parameters.toEqualTypeOf<
      [width: number, height: number, options?: StretchOptions]
    >();
    expectTypeOf(gridArb).parameters.toEqualTypeOf<[options?: GridArbOptions]>();
    expectTypeOf(positionArb).parameters.toEqualTypeOf<[grid: Grid]>();
    expectTypeOf(critterArb).parameters.toEqualTypeOf<[grid: Grid, options?: StretchOptions]>();
    expectTypeOf(stateArb).parameters.toEqualTypeOf<[options?: StateArbOptions]>();

    expectTypeOf<GridArbOptions>().toEqualTypeOf<{
      readonly width?: number;
      readonly height?: number;
      readonly stretchFields?: boolean;
    }>();
    expectTypeOf<StateArbOptions>().toEqualTypeOf<{
      readonly width?: number;
      readonly height?: number;
      readonly stretchFields?: boolean;
      readonly minCritters?: number;
      readonly maxCritters?: number;
    }>();
  });
});

// ---------------------------------------------------------------------------------------------
// Coverage of the default stateArb() (Requirement 11.8, 11.9)

/**
 * Seed of the coverage sample. If a case stops appearing, fix the bias of the generator in
 * arbitraries.ts; do not pick another seed.
 */
const COVERAGE_SEED = 20261130;
const COVERAGE_RUNS = 1000;
/** Default maxCritters of stateArb (Requirement 11.8). */
const DEFAULT_MAX_CRITTERS = 8;

/** One cell forward in each Direction (up is y - 1). As a Record, tsc rejects a missing key. */
const FORWARD: Readonly<Record<Direction, Position>> = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
};
const DIRECTIONS = Object.keys(FORWARD) as Direction[];

/** Every CritterType. As a Record, tsc rejects a missing or misspelled type. */
const CRITTER_TYPE_SET: Readonly<Record<CritterType, true>> = {
  ghost: true,
  pumpkin: true,
  bat: true,
  spider: true,
};
const CRITTER_TYPES = Object.keys(CRITTER_TYPE_SET) as CritterType[];

/** Every ColorIndex, 0 to COLOR_COUNT - 1. */
const COLOR_INDICES: readonly number[] = Array.from({ length: COLOR_COUNT }, (_, i) => i);

/** True when the cell one step ahead of the critter is outside the grid. */
function facesOutOfGrid(grid: Grid, { position, direction }: Critter): boolean {
  const ahead = FORWARD[direction];
  return !isInBounds(grid, position.x + ahead.x, position.y + ahead.y);
}

function hasSharedPosition(critters: ReadonlyArray<Critter>): boolean {
  return critters.some((a, i) =>
    critters
      .slice(i + 1)
      .some((b) => a.position.x === b.position.x && a.position.y === b.position.y),
  );
}

function hasCell(state: State, test: (cell: Cell) => boolean): boolean {
  return state.grid.cells.some(test);
}

function hasCritter(state: State, test: (critter: Critter) => boolean): boolean {
  return state.critters.some(test);
}

interface CoverageCase {
  readonly name: string;
  readonly matches: (state: State) => boolean;
}

/** Requirement 11.9, one entry per case, with "every X" split into one entry per value. */
const COVERAGE_CASES: ReadonlyArray<CoverageCase> = [
  {
    name: 'a grid with width 1 or height 1',
    matches: ({ grid }) => grid.width === 1 || grid.height === 1,
  },
  {
    name: 'a grid whose width and height differ',
    matches: ({ grid }) => grid.width !== grid.height,
  },
  {
    name: 'a state with no critters',
    matches: ({ critters }) => critters.length === 0,
  },
  {
    name: 'a critter whose next cell in its direction is outside the grid',
    matches: (s) => hasCritter(s, (critter) => facesOutOfGrid(s.grid, critter)),
  },
  {
    name: 'two critters on the same position',
    matches: (s) => hasSharedPosition(s.critters),
  },
  ...COLOR_INDICES.map((colorIndex): CoverageCase => ({
    name: `a cell with colorIndex ${colorIndex}`,
    matches: (s) => hasCell(s, (cell) => cell.colorIndex === colorIndex),
  })),
  {
    name: 'an empty cell',
    matches: (s) => hasCell(s, (cell) => cell.colorIndex === null),
  },
  ...SCALE_IDS.map((scaleId): CoverageCase => ({
    name: `scaleId ${scaleId}`,
    matches: (s) => s.scaleId === scaleId,
  })),
  ...CRITTER_TYPES.map((type): CoverageCase => ({
    name: `a critter of type ${type}`,
    matches: (s) => hasCritter(s, (critter) => critter.type === type),
  })),
  ...DIRECTIONS.map((direction): CoverageCase => ({
    name: `a critter facing ${direction}`,
    matches: (s) => hasCritter(s, (critter) => critter.direction === direction),
  })),
  {
    name: 'a cell with special',
    matches: (s) => hasCell(s, (cell) => Object.hasOwn(cell, 'special')),
  },
  {
    name: 'a cell with portalPair',
    matches: (s) => hasCell(s, (cell) => Object.hasOwn(cell, 'portalPair')),
  },
  {
    name: 'a critter with counters',
    matches: (s) => hasCritter(s, (critter) => Object.hasOwn(critter, 'counters')),
  },
];

describe(`${COVERAGE_RUNS} default stateArb() samples with seed ${COVERAGE_SEED}`, () => {
  const samples = fc.sample(stateArb(), { seed: COVERAGE_SEED, numRuns: COVERAGE_RUNS });

  it(`each have 0 to ${DEFAULT_MAX_CRITTERS} critters`, () => {
    expect(samples).toHaveLength(COVERAGE_RUNS);
    const outOfRange = samples
      .map(({ critters }) => critters.length)
      .filter((count) => count < 0 || count > DEFAULT_MAX_CRITTERS);
    expect(outOfRange).toEqual([]);
  });

  it.each(COVERAGE_CASES)('include $name', ({ matches }) => {
    expect(samples.some(matches)).toBe(true);
  });
});

// ---------------------------------------------------------------------------------------------
// Option errors (Requirement 11.12)

interface OptionCall {
  readonly label: string;
  readonly call: () => unknown;
}

interface BadOptionCall extends OptionCall {
  /** The option the RangeError message must name. */
  readonly name: string;
}

/** Grid sizes that are not strict integers from GRID_MIN_SIZE (1) to GRID_MAX_SIZE (64). */
const BAD_GRID_SIZES: ReadonlyArray<readonly [label: string, value: number]> = [
  ['0', 0],
  ['65', 65],
  ['2.5', 2.5],
  ['-0', -0],
  ['NaN', NaN],
];

/** Critter counts that are not integers from 0 to MAX_CRITTERS (64). */
const BAD_CRITTER_COUNTS: ReadonlyArray<readonly [label: string, value: number]> = [
  ['-1', -1],
  ['65', 65],
  ['0.5', 0.5],
  ['NaN', NaN],
];

const BAD_OPTION_CALLS: ReadonlyArray<BadOptionCall> = [
  ...BAD_GRID_SIZES.flatMap(([label, value]): BadOptionCall[] => [
    { label: `cellArb(${label}, 1)`, name: 'width', call: () => cellArb(value, 1) },
    { label: `cellArb(1, ${label})`, name: 'height', call: () => cellArb(1, value) },
    { label: `gridArb({ width: ${label} })`, name: 'width', call: () => gridArb({ width: value }) },
    {
      label: `gridArb({ height: ${label} })`,
      name: 'height',
      call: () => gridArb({ height: value }),
    },
    {
      label: `stateArb({ width: ${label} })`,
      name: 'width',
      call: () => stateArb({ width: value }),
    },
    {
      label: `stateArb({ height: ${label} })`,
      name: 'height',
      call: () => stateArb({ height: value }),
    },
  ]),
  ...BAD_CRITTER_COUNTS.flatMap(([label, value]): BadOptionCall[] => [
    {
      label: `stateArb({ minCritters: ${label} })`,
      name: 'minCritters',
      call: () => stateArb({ minCritters: value }),
    },
    {
      label: `stateArb({ maxCritters: ${label} })`,
      name: 'maxCritters',
      call: () => stateArb({ maxCritters: value }),
    },
  ]),
  {
    label: 'stateArb({ minCritters: 9 }), above the default maxCritters 8',
    name: 'minCritters',
    call: () => stateArb({ minCritters: 9 }),
  },
  {
    label: 'stateArb({ minCritters: 3, maxCritters: 2 })',
    name: 'minCritters',
    call: () => stateArb({ minCritters: 3, maxCritters: 2 }),
  },
];

/** Valid edge values: these calls must build an arbitrary without throwing. */
const EDGE_OPTION_CALLS: ReadonlyArray<OptionCall> = [
  { label: 'cellArb(1, 64)', call: () => cellArb(1, 64) },
  { label: 'cellArb(64, 1)', call: () => cellArb(64, 1) },
  { label: 'gridArb({ width: 1, height: 64 })', call: () => gridArb({ width: 1, height: 64 }) },
  {
    label: 'gridArb({ width: undefined, height: undefined })',
    call: () => gridArb({ width: undefined, height: undefined }),
  },
  {
    label: 'stateArb({ width: 64, height: 1, minCritters: 0, maxCritters: 64 })',
    call: () => stateArb({ width: 64, height: 1, minCritters: 0, maxCritters: 64 }),
  },
  { label: 'stateArb({ minCritters: 8 })', call: () => stateArb({ minCritters: 8 }) },
  {
    label: 'stateArb({ minCritters: 64, maxCritters: 64 })',
    call: () => stateArb({ minCritters: 64, maxCritters: 64 }),
  },
];

describe('generator option errors', () => {
  // Each call only builds the arbitrary and never samples it, so a passing test shows the
  // error comes from the call itself, before any value is drawn.
  it.each(BAD_OPTION_CALLS)('$label throws a RangeError naming $name', ({ call, name }) => {
    expect(call).toThrow(RangeError);
    expect(call).toThrow(name);
  });

  it.each(EDGE_OPTION_CALLS)('$label builds an arbitrary without throwing', ({ call }) => {
    expect(call()).toBeInstanceOf(fc.Arbitrary);
  });
});

// ---------------------------------------------------------------------------------------------
// Reproducible sampling (Requirement 11.13)

describe('sampling', () => {
  it('gives Deep_Equal lists for the same seed and numRuns', () => {
    const params = { seed: 1130, numRuns: 50 };
    const first = fc.sample(stateArb(), params);
    const second = fc.sample(stateArb(), params);
    expect(second).toStrictEqual(first);
    // Guards against a generator that ignores the seed and always gives the same list.
    expect(fc.sample(stateArb(), { ...params, seed: params.seed + 1 })).not.toStrictEqual(first);
  });
});

// ---------------------------------------------------------------------------------------------
// Source of arbitraries.ts (Requirement 11.10)

// Each pattern captures a quoted module specifier in group 2: import and export lists that end
// in from, side-effect imports, and dynamic imports with a literal specifier. Comments are
// scanned too, so an import-like comment counts as an import; that errs toward failing.
const SPECIFIER_PATTERNS: readonly RegExp[] = [
  /\bfrom\s*(['"])(.*?)\1/g,
  /\bimport\s*(['"])(.*?)\1/g,
  /\bimport\s*\(\s*(['"`])(.*?)\1/g,
];

function findSpecifiers(source: string): string[] {
  return SPECIFIER_PATTERNS.flatMap((pattern) =>
    [...source.matchAll(pattern)].map((match) => match[2]),
  );
}

/** src/core/model as seen from tests/core/model. */
const MODEL_DIR_SPECIFIER = '../../../src/core/model';

/** fast-check, or a path that stays inside src/core/model. */
function isAllowedGeneratorImport(specifier: string): boolean {
  if (specifier === 'fast-check' || specifier === MODEL_DIR_SPECIFIER) {
    return true;
  }
  if (!specifier.startsWith(`${MODEL_DIR_SPECIFIER}/`)) {
    return false;
  }
  const rest = specifier.slice(MODEL_DIR_SPECIFIER.length + 1).split('/');
  return rest.every((part) => part !== '' && part !== '.' && part !== '..');
}

/** Sources of randomness or time that the generators must not use. Comments are scanned too. */
const FORBIDDEN_NAMES: ReadonlyArray<{ readonly label: string; readonly pattern: RegExp }> = [
  { label: 'Math.random', pattern: /\bMath\s*\.\s*random\b/ },
  { label: 'Date', pattern: /\bDate\b/ },
  { label: 'performance', pattern: /\bperformance\b/ },
];

function findForbiddenNames(source: string): string[] {
  return FORBIDDEN_NAMES.filter(({ pattern }) => pattern.test(source)).map(({ label }) => label);
}

describe('arbitraries.ts source', () => {
  const source: string = readFileSync(new URL('./arbitraries.ts', import.meta.url), 'utf8');

  it('imports only fast-check and src/core/model/', () => {
    const specifiers = findSpecifiers(source);
    expect(specifiers).toContain('fast-check');
    expect(specifiers.filter((specifier) => !isAllowedGeneratorImport(specifier))).toEqual([]);
  });

  it('uses no Math.random, Date, or performance', () => {
    expect(findForbiddenNames(source)).toEqual([]);
  });

  it('is checked by rules that reject the forbidden imports and names', () => {
    expect(findSpecifiers("import * as fc from 'fast-check';\nimport('./x');")).toEqual([
      'fast-check',
      './x',
    ]);
    for (const specifier of ['fast-check', `${MODEL_DIR_SPECIFIER}/index`, MODEL_DIR_SPECIFIER]) {
      expect(isAllowedGeneratorImport(specifier), specifier).toBe(true);
    }
    const outside = [
      'vitest',
      'node:fs',
      './helpers',
      '../../../src/core/scale',
      `${MODEL_DIR_SPECIFIER}/../scale`,
      `${MODEL_DIR_SPECIFIER}x/index`,
    ];
    for (const specifier of outside) {
      expect(isAllowedGeneratorImport(specifier), specifier).toBe(false);
    }
    expect(findForbiddenNames('Math.random(); new Date(); performance.now();')).toEqual([
      'Math.random',
      'Date',
      'performance',
    ]);
    expect(findForbiddenNames('DEFAULT_GRID_SIZE; update(); toDate();')).toEqual([]);
  });
});
