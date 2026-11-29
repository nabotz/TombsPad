// Property tests for the shared fast-check generators in ./arbitraries.ts (Requirement 11).
// Properties 21 to 27 of the core-model design go in the one describe block below. The option
// arbitraries draw only valid options, and each option may be left out, set to undefined, or set
// to a value, so every property covers the defaults as well.

import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_GRID_SIZE,
  DEFAULT_SCALE_ID,
  DEFAULT_TEMPO,
  FORMAT_VERSION,
  GRID_MAX_SIZE,
  GRID_MIN_SIZE,
  MAX_CRITTERS,
  isValidState,
} from '../../../src/core/model/index';
import type { Cell, Critter, Grid, State } from '../../../src/core/model/index';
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

/** Iterations per property. The spec asks for at least 100. */
const NUM_RUNS = 100;

/** Default maxCritters of stateArb (Requirement 11.8). minCritters must not exceed it. */
const DEFAULT_MAX_CRITTERS = 8;

/** Four drawn grid sizes in five are at most this, so grids stay small and the tests fast. */
const SMALL_GRID_SIZE = 8;

/** A value from `arb`, or undefined, which the generators treat as "not set". */
function orUndefined<T>(arb: fc.Arbitrary<T>): fc.Arbitrary<T | undefined> {
  return fc.option(arb, { nil: undefined });
}

/** Grid size from GRID_MIN_SIZE to `maxSize`, at most SMALL_GRID_SIZE in four draws of five. */
function gridSizeArb(maxSize: number): fc.Arbitrary<number> {
  const smallMax = Math.min(SMALL_GRID_SIZE, maxSize);
  return fc.oneof(
    { arbitrary: fc.integer({ min: GRID_MIN_SIZE, max: smallMax }), weight: 4 },
    { arbitrary: fc.integer({ min: GRID_MIN_SIZE, max: maxSize }), weight: 1 },
  );
}

/**
 * Valid GridArbOptions: width, height, and stretchFields, each left out, undefined, or set.
 * A set width or height is at most `maxGridSize`.
 */
function validGridArbOptionsArb(maxGridSize = GRID_MAX_SIZE): fc.Arbitrary<GridArbOptions> {
  return fc.record(
    {
      width: orUndefined(gridSizeArb(maxGridSize)),
      height: orUndefined(gridSizeArb(maxGridSize)),
      stretchFields: orUndefined(fc.boolean()),
    },
    { requiredKeys: [] },
  );
}

/**
 * Valid StateArbOptions: the grid options plus minCritters and maxCritters, each left out,
 * undefined, or an integer from 0 to MAX_CRITTERS. maxCritters is drawn first, so minCritters
 * never exceeds it once the default maxCritters is applied. A set width or height is at most
 * `maxGridSize`.
 */
function validStateArbOptionsArb(maxGridSize = GRID_MAX_SIZE): fc.Arbitrary<StateArbOptions> {
  const maxPartArb = fc.record(
    { maxCritters: orUndefined(fc.integer({ min: 0, max: MAX_CRITTERS })) },
    { requiredKeys: [] },
  );
  return fc
    .tuple(validGridArbOptionsArb(maxGridSize), maxPartArb)
    .chain(([gridOptions, maxPart]) => {
      const maxCritters = maxPart.maxCritters ?? DEFAULT_MAX_CRITTERS;
      return fc
        .record(
          { minCritters: orUndefined(fc.integer({ min: 0, max: maxCritters })) },
          { requiredKeys: [] },
        )
        .map((minPart): StateArbOptions => ({ ...gridOptions, ...maxPart, ...minPart }));
    });
}

/** Which grid dimensions `options` sets. A dimension set to undefined counts as not set. */
function setDimensions({ width, height }: GridArbOptions): 'width' | 'height' | 'both' | 'none' {
  if (width === undefined) {
    return height === undefined ? 'none' : 'height';
  }
  return height === undefined ? 'width' : 'both';
}

/**
 * Property 22 for one generator. Draws valid options from `optionsArb` that set width,
 * height, or both, then one grid from `gridOf(options)`, and checks that every set dimension
 * is kept and the grid has width × height cells. The grid is drawn only for options that pass
 * the filter. Set sizes come from gridSizeArb, so they cover 1 to GRID_MAX_SIZE while most
 * grids stay small.
 */
function checkDimensionsFollowOptions<O extends GridArbOptions>(
  optionsArb: fc.Arbitrary<O>,
  gridOf: (options: O) => fc.Arbitrary<Grid>,
): void {
  const seenCases = new Set<string>();
  let largestSetSize = 0;
  const optionsAndGrid = optionsArb
    .filter((options) => setDimensions(options) !== 'none')
    .chain((options) => fc.tuple(fc.constant(options), gridOf(options)));
  fc.assert(
    fc.property(optionsAndGrid, ([options, grid]) => {
      seenCases.add(setDimensions(options));
      largestSetSize = Math.max(largestSetSize, options.width ?? 0, options.height ?? 0);
      // An unset dimension may be any size here. Property 25 checks its range.
      expect(grid.width).toBe(options.width ?? grid.width);
      expect(grid.height).toBe(options.height ?? grid.height);
      expect(grid.cells).toHaveLength(grid.width * grid.height);
    }),
    { numRuns: NUM_RUNS },
  );
  // Guards against a vacuous pass: each case came up, and so did a set size above the range
  // that unset dimensions use.
  expect([...seenCases].sort()).toEqual(['both', 'height', 'width']);
  expect(largestSetSize).toBeGreaterThan(DEFAULT_GRID_SIZE);
}

/** Default minCritters of stateArb (Requirement 11.8). */
const DEFAULT_MIN_CRITTERS = 0;

/** Which critter bounds `options` sets. A bound set to undefined counts as not set. */
function setCritterBounds({
  minCritters,
  maxCritters,
}: StateArbOptions): 'min' | 'max' | 'both' | 'none' {
  if (minCritters === undefined) {
    return maxCritters === undefined ? 'none' : 'max';
  }
  return maxCritters === undefined ? 'min' : 'both';
}

/** Critter bound from 0 to `max`. One draw in three is an edge, 0 or `max`. */
function critterBoundArb(max: number): fc.Arbitrary<number> {
  return fc.oneof(
    { arbitrary: fc.integer({ min: 0, max }), weight: 2 },
    { arbitrary: fc.constantFrom(0, max), weight: 1 },
  );
}

/**
 * Valid StateArbOptions for Property 23. The critter bounds take one of seven shapes, each in
 * about one draw in seven: neither bound set, only minCritters (at most the default
 * maxCritters), only maxCritters, both with minCritters ≤ maxCritters, both equal, both 0, and
 * both MAX_CRITTERS. In half the draws, a bound that is not set is spelled out as undefined
 * instead of left out. Set grid sizes are at most SMALL_GRID_SIZE and unset ones at most
 * DEFAULT_GRID_SIZE, so states with MAX_CRITTERS critters stay fast.
 */
function critterBoundsOptionsArb(): fc.Arbitrary<StateArbOptions> {
  const boundsArb: fc.Arbitrary<Pick<StateArbOptions, 'minCritters' | 'maxCritters'>> = fc.oneof(
    fc.constant({}),
    critterBoundArb(DEFAULT_MAX_CRITTERS).map((minCritters) => ({ minCritters })),
    critterBoundArb(MAX_CRITTERS).map((maxCritters) => ({ maxCritters })),
    fc
      .tuple(critterBoundArb(MAX_CRITTERS), critterBoundArb(MAX_CRITTERS))
      .map(([a, b]) => ({ minCritters: Math.min(a, b), maxCritters: Math.max(a, b) })),
    critterBoundArb(MAX_CRITTERS).map((n) => ({ minCritters: n, maxCritters: n })),
    fc.constant({ minCritters: 0, maxCritters: 0 }),
    fc.constant({ minCritters: MAX_CRITTERS, maxCritters: MAX_CRITTERS }),
  );
  return fc
    .tuple(validGridArbOptionsArb(SMALL_GRID_SIZE), boundsArb, fc.boolean())
    .map(([gridOptions, bounds, spellOutUnset]): StateArbOptions => ({
      ...gridOptions,
      ...(spellOutUnset ? { minCritters: undefined, maxCritters: undefined } : {}),
      ...bounds,
    }));
}

/**
 * True if `cell` has a special or portalPair key. A key set to undefined counts as present,
 * and so does an inherited one, because Property 24 asks for the field to be left out.
 */
function hasCellStretchField(cell: Cell): boolean {
  return 'special' in cell || 'portalPair' in cell;
}

/** True if `critter` has a counters key, also when it is set to undefined or inherited. */
function hasCritterStretchField(critter: Critter): boolean {
  return 'counters' in critter;
}

/** Every size an unset grid dimension may take: GRID_MIN_SIZE to DEFAULT_GRID_SIZE. */
const DEFAULT_RANGE_SIZES: ReadonlyArray<number> = Array.from(
  { length: DEFAULT_GRID_SIZE - GRID_MIN_SIZE + 1 },
  (_, i) => GRID_MIN_SIZE + i,
);

/**
 * Seed and size of the fixed sample that checks both ends of the default range in Property 25.
 * If an end stops appearing, fix the bias of gridArb in arbitraries.ts; do not pick another
 * seed.
 */
const DEFAULT_RANGE_SEED = 20261130;
const DEFAULT_RANGE_SAMPLES = 500;

/** The grid dimensions that `options` leaves unset. No options leave both unset. */
function unsetDimensions(options: GridArbOptions = {}): Array<'width' | 'height'> {
  return (['width', 'height'] as const).filter((key) => options[key] === undefined);
}

/** True if `options` sets an option other than width and height. */
function setsOtherOption(options: GridArbOptions): boolean {
  return Object.entries(options).some(
    ([key, value]) => key !== 'width' && key !== 'height' && value !== undefined,
  );
}

/**
 * width and height options that leave at least one dimension unset, in three shapes of about
 * one draw in three each: neither set, only width set, and only height set. A dimension that
 * is not set is left out or spelled out as undefined, each in half the draws. A set dimension
 * comes from gridSizeArb, so it may be larger than DEFAULT_GRID_SIZE.
 */
function unsetDimensionsArb(): fc.Arbitrary<Pick<GridArbOptions, 'width' | 'height'>> {
  const unsetWidth = fc.constantFrom<Pick<GridArbOptions, 'width'>>({}, { width: undefined });
  const unsetHeight = fc.constantFrom<Pick<GridArbOptions, 'height'>>({}, { height: undefined });
  const setWidth = gridSizeArb(GRID_MAX_SIZE).map((width) => ({ width }));
  const setHeight = gridSizeArb(GRID_MAX_SIZE).map((height) => ({ height }));
  return fc
    .oneof(
      fc.tuple(unsetWidth, unsetHeight),
      fc.tuple(setWidth, unsetHeight),
      fc.tuple(unsetWidth, setHeight),
    )
    .map(([width, height]): Pick<GridArbOptions, 'width' | 'height'> => ({ ...width, ...height }));
}

/** stretchFields left out, undefined, or set. */
function stretchFieldsOptionArb(): fc.Arbitrary<Pick<GridArbOptions, 'stretchFields'>> {
  return fc.record({ stretchFields: orUndefined(fc.boolean()) }, { requiredKeys: [] });
}

/**
 * minCritters and maxCritters, each left out, undefined, or an integer from 0 to
 * MAX_CRITTERS. maxCritters is drawn first, so minCritters never exceeds it once the default
 * maxCritters is applied.
 */
function critterCountOptionsArb(): fc.Arbitrary<
  Pick<StateArbOptions, 'minCritters' | 'maxCritters'>
> {
  return fc
    .record(
      { maxCritters: orUndefined(fc.integer({ min: 0, max: MAX_CRITTERS })) },
      { requiredKeys: [] },
    )
    .chain((maxPart) => {
      const maxCritters = maxPart.maxCritters ?? DEFAULT_MAX_CRITTERS;
      return fc
        .record(
          { minCritters: orUndefined(fc.integer({ min: 0, max: maxCritters })) },
          { requiredKeys: [] },
        )
        .map((minPart) => ({ ...maxPart, ...minPart }));
    });
}

/**
 * Options for Property 25: the options from `otherOptionsArb`, which must not set width or
 * height, plus width and height from unsetDimensionsArb. In about one draw in four the result
 * is undefined instead, which stands for a call with no options at all.
 */
function withUnsetDimensions<O extends object>(
  otherOptionsArb: fc.Arbitrary<O>,
): fc.Arbitrary<(O & Pick<GridArbOptions, 'width' | 'height'>) | undefined> {
  const options = fc
    .tuple(otherOptionsArb, unsetDimensionsArb())
    .map(([other, dimensions]) => ({ ...other, ...dimensions }));
  return fc.oneof(
    { arbitrary: fc.constant(undefined), weight: 1 },
    { arbitrary: options, weight: 3 },
  );
}

/**
 * Property 25 for one generator. Draws options from `optionsArb`, then one grid from
 * `gridOf(options)`, and checks that every unset dimension is an integer from GRID_MIN_SIZE to
 * DEFAULT_GRID_SIZE. `gridOf(undefined)` must call the generator with no options at all.
 */
function checkDefaultDimensions<O extends GridArbOptions>(
  optionsArb: fc.Arbitrary<O | undefined>,
  gridOf: (options: O | undefined) => fc.Arbitrary<Grid>,
): void {
  const optionsAndGrid = optionsArb.chain((options) =>
    fc.tuple(fc.constant(options), gridOf(options)),
  );
  const seenCases = new Set<string>();
  let sawOtherOptionSet = false;
  let sawDimensionSetToUndefined = false;
  let sawUnequalUnsetDimensions = false;
  fc.assert(
    fc.property(optionsAndGrid, ([options, grid]) => {
      const unset = unsetDimensions(options);
      seenCases.add(options === undefined ? 'no options' : setDimensions(options));
      if (options !== undefined) {
        sawOtherOptionSet ||= setsOtherOption(options);
        sawDimensionSetToUndefined ||= unset.some((key) => key in options);
      }
      sawUnequalUnsetDimensions ||= unset.length === 2 && grid.width !== grid.height;
      // A set dimension is checked by Property 22.
      for (const key of unset) {
        expect(DEFAULT_RANGE_SIZES).toContain(grid[key]);
      }
    }),
    { numRuns: NUM_RUNS },
  );
  // Guards against a vacuous pass: each case came up, including another option set next to
  // an unset dimension, and an unset dimension spelled out as undefined.
  expect([...seenCases].sort()).toEqual(['height', 'no options', 'none', 'width']);
  expect(sawOtherOptionSet).toBe(true);
  expect(sawDimensionSetToUndefined).toBe(true);
  // Width and height are picked separately, so two unset dimensions differ at least once.
  expect(sawUnequalUnsetDimensions).toBe(true);

  // Both ends of the default range come up for each dimension. In 100 runs each dimension is
  // unset about 75 times, and 75 draws miss DEFAULT_GRID_SIZE about once in 200 tries, so this
  // check uses a fixed-seed sample instead of the runs above.
  const seenSizes = { width: new Set<number>(), height: new Set<number>() };
  const sample = fc.sample(optionsAndGrid, {
    seed: DEFAULT_RANGE_SEED,
    numRuns: DEFAULT_RANGE_SAMPLES,
  });
  for (const [options, grid] of sample) {
    for (const key of unsetDimensions(options)) {
      seenSizes[key].add(grid[key]);
    }
  }
  const ends = [GRID_MIN_SIZE, DEFAULT_GRID_SIZE];
  expect([...seenSizes.width]).toEqual(expect.arrayContaining(ends));
  expect([...seenSizes.height]).toEqual(expect.arrayContaining(ends));
}

// Temporary stand-in for createInitialState() until task 7.1 adds src/core/model/state.ts;
// replace with createInitialState() then.
/** The State that Requirement 3.1 says createInitialState() returns. */
function defaultInitialState(): State {
  return {
    version: FORMAT_VERSION,
    grid: {
      width: DEFAULT_GRID_SIZE,
      height: DEFAULT_GRID_SIZE,
      cells: Array.from({ length: DEFAULT_GRID_SIZE * DEFAULT_GRID_SIZE }, (): Cell => ({
        colorIndex: null,
      })),
    },
    critters: [],
    scaleId: DEFAULT_SCALE_ID,
    tempo: DEFAULT_TEMPO,
    seed: 0,
    nextCritterId: 0,
  };
}

/**
 * `optionsArb`, or undefined in about one draw in four, which stands for a call with no
 * options at all.
 */
function orNoOptions<O>(optionsArb: fc.Arbitrary<O>): fc.Arbitrary<O | undefined> {
  return fc.oneof(
    { arbitrary: fc.constant(undefined), weight: 1 },
    { arbitrary: optionsArb, weight: 3 },
  );
}

/** The option cases of one gridArb or critterArb call that Property 26 must come across. */
function optionCases(options: GridArbOptions | undefined): string[] {
  if (options === undefined) {
    return ['no options'];
  }
  const cases: string[] = [];
  if (options.stretchFields === false) {
    cases.push('stretchFields false');
  }
  if (setDimensions(options) !== 'none') {
    cases.push('dimension set');
  }
  return cases;
}

/** Most values that one fc.sample call takes in Property 27. Small, so the property stays fast. */
const MAX_SAMPLE_RUNS = 20;

/** Seed of the fixed grid that positionArb and critterArb get in Property 27. */
const SAMPLING_GRID_SEED = 1130;

/** Seed of the example run that each entry of SAMPLING_CASES gets in Property 27. */
const SAMPLING_EXAMPLE_SEED = 20261031;

/** A 5×3 grid for positionArb and critterArb in Property 27, sampled once with a fixed seed. */
const [SAMPLING_GRID] = fc.sample(gridArb({ width: 5, height: 3 }), {
  seed: SAMPLING_GRID_SEED,
  numRuns: 1,
});

/**
 * One entry of the fixed list in Property 27. `build` makes a new arbitrary on each call, so
 * the property can sample two arbitraries built separately with the same options.
 */
interface SamplingCase {
  readonly name: string;
  readonly build: () => fc.Arbitrary<unknown>;
}

/**
 * All nine State_Generators. Those that take options also get a few valid option sets, one of
 * them with an option set to undefined. Grids stay small, so the property stays fast.
 */
const SAMPLING_CASES: ReadonlyArray<SamplingCase> = [
  { name: 'colorIndexArb()', build: () => colorIndexArb() },
  { name: 'scaleIdArb()', build: () => scaleIdArb() },
  { name: 'directionArb()', build: () => directionArb() },
  { name: 'critterTypeArb()', build: () => critterTypeArb() },
  { name: 'cellArb(1, 1)', build: () => cellArb(1, 1) },
  {
    name: 'cellArb(5, 3, { stretchFields: false })',
    build: () => cellArb(5, 3, { stretchFields: false }),
  },
  {
    name: `cellArb(${GRID_MAX_SIZE}, ${GRID_MAX_SIZE}, { stretchFields: true })`,
    build: () => cellArb(GRID_MAX_SIZE, GRID_MAX_SIZE, { stretchFields: true }),
  },
  { name: 'gridArb()', build: () => gridArb() },
  {
    name: 'gridArb({ width: 1, height: 6, stretchFields: undefined })',
    build: () => gridArb({ width: 1, height: 6, stretchFields: undefined }),
  },
  {
    name: 'gridArb({ width: 4, height: 2, stretchFields: false })',
    build: () => gridArb({ width: 4, height: 2, stretchFields: false }),
  },
  { name: 'positionArb(SAMPLING_GRID)', build: () => positionArb(SAMPLING_GRID) },
  { name: 'critterArb(SAMPLING_GRID)', build: () => critterArb(SAMPLING_GRID) },
  {
    name: 'critterArb(SAMPLING_GRID, { stretchFields: false })',
    build: () => critterArb(SAMPLING_GRID, { stretchFields: false }),
  },
  { name: 'stateArb()', build: () => stateArb() },
  {
    name: 'stateArb({ width: 3, height: 2, minCritters: 2, maxCritters: 5 })',
    build: () => stateArb({ width: 3, height: 2, minCritters: 2, maxCritters: 5 }),
  },
  {
    name: `stateArb({ width: 2, height: 2, stretchFields: false, minCritters: ${MAX_CRITTERS}, maxCritters: ${MAX_CRITTERS} })`,
    build: () =>
      stateArb({
        width: 2,
        height: 2,
        stretchFields: false,
        minCritters: MAX_CRITTERS,
        maxCritters: MAX_CRITTERS,
      }),
  },
];

describe('State_Generators properties', () => {
  it('Feature: core-model, Property 21: Generator State selalu menghasilkan State valid (generated values)', () => {
    const optionsAndState = validStateArbOptionsArb().chain((options) =>
      fc.tuple(fc.constant(options), stateArb(options)),
    );
    fc.assert(
      fc.property(optionsAndState, ([, state]) => isValidState(state)),
      { numRuns: NUM_RUNS },
    );
  });

  it('Feature: core-model, Property 21: Generator State selalu menghasilkan State valid (values tried while shrinking)', () => {
    // Shrinking a big grid all the way down is slow: one run took about 0.05 s at 16×16,
    // 0.4 s at 32×32, and 5.5 s at 64×64. So this part keeps set sizes at most
    // DEFAULT_GRID_SIZE, the range unset sizes use. The test above covers sizes up to 64.
    let totalShrinks = 0;
    fc.assert(
      fc.property(validStateArbOptionsArb(DEFAULT_GRID_SIZE), fc.integer(), (options, seed) => {
        const tried: State[] = [];
        const details = fc.check(
          fc.property(stateArb(options), (state) => {
            tried.push(state);
            return false;
          }),
          { seed, numRuns: 1 },
        );
        // Every value fails, so each shrink step keeps the first candidate it tries. The
        // recorded values are the generated value plus one value per shrink step.
        expect(details.failed).toBe(true);
        expect(tried).toHaveLength(details.numShrinks + 1);
        expect(tried.find((state) => !isValidState(state))).toBeUndefined();
        totalShrinks += details.numShrinks;
      }),
      { numRuns: NUM_RUNS },
    );
    // Guards against a vacuous pass where no run shrank at all.
    expect(totalShrinks).toBeGreaterThan(0);
  });

  // **Validates: Requirements 11.4**
  it('Feature: core-model, Property 22: Dimensi grid mengikuti opsi (gridArb)', () => {
    checkDimensionsFollowOptions(validGridArbOptionsArb(), gridArb);
  });

  // **Validates: Requirements 11.4**
  it('Feature: core-model, Property 22: Dimensi grid mengikuti opsi (stateArb)', () => {
    checkDimensionsFollowOptions(validStateArbOptionsArb(), (options) =>
      stateArb(options).map((state) => state.grid),
    );
  });

  // **Validates: Requirements 11.5**
  it('Feature: core-model, Property 23: Jumlah critter dalam rentang opsi', () => {
    const seenCases = new Set<string>();
    const equalBounds = new Set<number>();
    let sawMinZero = false;
    const optionsAndState = critterBoundsOptionsArb().chain((options) =>
      fc.tuple(fc.constant(options), stateArb(options)),
    );
    fc.assert(
      fc.property(optionsAndState, ([options, state]) => {
        const { minCritters, maxCritters } = options;
        seenCases.add(setCritterBounds(options));
        sawMinZero ||= minCritters === 0;
        if (minCritters !== undefined && minCritters === maxCritters) {
          equalBounds.add(minCritters);
        }
        // An unset bound uses its default (Requirement 11.8).
        expect(state.critters.length).toBeGreaterThanOrEqual(minCritters ?? DEFAULT_MIN_CRITTERS);
        expect(state.critters.length).toBeLessThanOrEqual(maxCritters ?? DEFAULT_MAX_CRITTERS);
      }),
      { numRuns: NUM_RUNS },
    );
    // Guards against a vacuous pass: each case came up, including minCritters 0 and
    // minCritters = maxCritters at both ends of the range.
    expect([...seenCases].sort()).toEqual(['both', 'max', 'min', 'none']);
    expect(sawMinZero).toBe(true);
    expect([...equalBounds]).toEqual(expect.arrayContaining([0, MAX_CRITTERS]));
  });

  // **Validates: Requirements 11.6**
  it('Feature: core-model, Property 24: stretchFields false menghilangkan field stretch (cellArb)', () => {
    const cells = fc
      .tuple(gridSizeArb(GRID_MAX_SIZE), gridSizeArb(GRID_MAX_SIZE))
      .chain(([width, height]) => cellArb(width, height, { stretchFields: false }));
    fc.assert(
      fc.property(cells, (cell) => {
        expect(hasCellStretchField(cell)).toBe(false);
      }),
      { numRuns: NUM_RUNS },
    );
  });

  // **Validates: Requirements 11.6**
  it('Feature: core-model, Property 24: stretchFields false menghilangkan field stretch (gridArb)', () => {
    // width and height stay random. Only stretchFields is forced to false.
    const grids = validGridArbOptionsArb().chain((options) =>
      gridArb({ ...options, stretchFields: false }),
    );
    fc.assert(
      fc.property(grids, (grid) => {
        expect(grid.cells.find(hasCellStretchField)).toBeUndefined();
      }),
      { numRuns: NUM_RUNS },
    );
  });

  // **Validates: Requirements 11.6**
  it('Feature: core-model, Property 24: stretchFields false menghilangkan field stretch (critterArb)', () => {
    // The grid is random and may have stretch fields of its own. They do not affect critterArb.
    const critters = validGridArbOptionsArb()
      .chain((options) => gridArb(options))
      .chain((grid) => critterArb(grid, { stretchFields: false }));
    fc.assert(
      fc.property(critters, (critter) => {
        expect(hasCritterStretchField(critter)).toBe(false);
      }),
      { numRuns: NUM_RUNS },
    );
  });

  // **Validates: Requirements 11.6**
  it('Feature: core-model, Property 24: stretchFields false menghilangkan field stretch (stateArb)', () => {
    // width, height, minCritters, and maxCritters stay random. Only stretchFields is forced.
    let runsWithCritters = 0;
    const states = validStateArbOptionsArb().chain((options) =>
      stateArb({ ...options, stretchFields: false }),
    );
    fc.assert(
      fc.property(states, (state) => {
        if (state.critters.length > 0) {
          runsWithCritters += 1;
        }
        expect(state.grid.cells.find(hasCellStretchField)).toBeUndefined();
        expect(state.critters.find(hasCritterStretchField)).toBeUndefined();
      }),
      { numRuns: NUM_RUNS },
    );
    // Guards against a vacuous pass for critters: some runs had critters to check.
    expect(runsWithCritters).toBeGreaterThan(0);
  });

  // **Validates: Requirements 11.7**
  it('Feature: core-model, Property 25: Dimensi default dalam rentang yang benar (gridArb)', () => {
    checkDefaultDimensions(withUnsetDimensions(stretchFieldsOptionArb()), (options) =>
      options === undefined ? gridArb() : gridArb(options),
    );
  });

  // **Validates: Requirements 11.7**
  it('Feature: core-model, Property 25: Dimensi default dalam rentang yang benar (stateArb)', () => {
    const otherOptions = fc
      .tuple(stretchFieldsOptionArb(), critterCountOptionsArb())
      .map(([stretch, counts]) => ({ ...stretch, ...counts }));
    checkDefaultDimensions(withUnsetDimensions(otherOptions), (options) =>
      (options === undefined ? stateArb() : stateArb(options)).map((state) => state.grid),
    );
  });

  // **Validates: Requirements 11.11**
  it('Feature: core-model, Property 26: Komposisi generator menghasilkan State valid', () => {
    // gridArb gets no options, or width, height, and stretchFields each left out, undefined,
    // or set. critterArb gets no options, or stretchFields left out, undefined, or set.
    const composed = fc
      .tuple(orNoOptions(validGridArbOptionsArb()), orNoOptions(stretchFieldsOptionArb()))
      .chain(([gridOptions, critterOptions]) =>
        (gridOptions === undefined ? gridArb() : gridArb(gridOptions)).chain((grid) =>
          (critterOptions === undefined ? critterArb(grid) : critterArb(grid, critterOptions)).map(
            (critter) => ({ gridOptions, critterOptions, grid, critter }),
          ),
        ),
      );
    const seenGridCases = new Set<string>();
    const seenCritterCases = new Set<string>();
    fc.assert(
      fc.property(composed, ({ gridOptions, critterOptions, grid, critter }) => {
        optionCases(gridOptions).forEach((c) => seenGridCases.add(c));
        optionCases(critterOptions).forEach((c) => seenCritterCases.add(c));
        if (hasCritterStretchField(critter)) {
          seenCritterCases.add('counters');
        }
        // A new object, so the generated grid and critter are used as they are.
        const state: State = {
          ...defaultInitialState(),
          grid,
          critters: [critter],
          nextCritterId: critter.id + 1,
        };
        expect(isValidState(state)).toBe(true);
      }),
      { numRuns: NUM_RUNS },
    );
    // Guards against a vacuous pass: each option case came up, and so did a critter with
    // counters, which only comes with stretchFields on.
    expect([...seenGridCases].sort()).toEqual([
      'dimension set',
      'no options',
      'stretchFields false',
    ]);
    expect([...seenCritterCases].sort()).toEqual(['counters', 'no options', 'stretchFields false']);
  });

  // **Validates: Requirements 11.13**
  it('Feature: core-model, Property 27: Sampling generator deterministik', () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...SAMPLING_CASES),
        fc.integer(),
        fc.integer({ min: 1, max: MAX_SAMPLE_RUNS }),
        ({ name, build }, seed, numRuns) => {
          // Each list comes from its own arbitrary, so the property also covers two arbitraries
          // built separately with the same options.
          const firstArb = build();
          const secondArb = build();
          expect(secondArb, name).not.toBe(firstArb);
          const first = fc.sample(firstArb, { seed, numRuns });
          const second = fc.sample(secondArb, { seed, numRuns });
          // Guards against a vacuous pass where both lists are short or empty.
          expect(first, name).toHaveLength(numRuns);
          expect(second, name).toStrictEqual(first);
        },
      ),
      {
        // The examples run first, so every entry runs at least once, and 100 random runs follow.
        examples: SAMPLING_CASES.map((c): [SamplingCase, number, number] => [
          c,
          SAMPLING_EXAMPLE_SEED,
          MAX_SAMPLE_RUNS,
        ]),
        numRuns: NUM_RUNS + SAMPLING_CASES.length,
      },
    );
  });
});
