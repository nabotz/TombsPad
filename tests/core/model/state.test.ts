// Unit tests for createInitialState (Requirement 3): the default State, the empty cells, partly
// set options, and the RangeError for each invalid option and for several invalid options at once.

import { describe, expect, it } from 'vitest';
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
  createInitialState,
  isValidState,
} from '../../../src/core/model/index';
import type { CreateInitialStateOptions, State } from '../../../src/core/model/index';

/** The seven State fields of Requirement 1.2, sorted. */
const STATE_KEYS = ['critters', 'grid', 'nextCritterId', 'scaleId', 'seed', 'tempo', 'version'];

/** Default seed of Requirement 3.1. */
const DEFAULT_SEED = 0;

/** The option names in the order createInitialState checks them (Requirement 3.7). */
const OPTION_NAMES = ['width', 'height', 'scaleId', 'tempo', 'seed'] as const;
type OptionName = (typeof OPTION_NAMES)[number];

/** The State that Requirement 3.1 says createInitialState returns with no options. */
function expectedDefaultState(): State {
  return {
    version: FORMAT_VERSION,
    grid: {
      width: DEFAULT_GRID_SIZE,
      height: DEFAULT_GRID_SIZE,
      cells: Array.from({ length: DEFAULT_GRID_SIZE * DEFAULT_GRID_SIZE }, () => ({
        colorIndex: null,
      })),
    },
    critters: [],
    scaleId: DEFAULT_SCALE_ID,
    tempo: DEFAULT_TEMPO,
    seed: DEFAULT_SEED,
    nextCritterId: 0,
  };
}

/**
 * Options from a record whose keys or values TypeScript cannot check (computed keys, or values
 * that do not fit CreateInitialStateOptions), passed through a cast.
 */
function looseOptions(options: Record<string, unknown>): CreateInitialStateOptions {
  return options as unknown as CreateInitialStateOptions;
}

/** Calls createInitialState(options), checks that it throws a RangeError, and returns it. */
function rangeErrorFor(options: CreateInitialStateOptions): RangeError {
  let thrown: unknown;
  try {
    createInitialState(options);
  } catch (error) {
    thrown = error;
  }
  expect(thrown).toBeInstanceOf(RangeError);
  return thrown as RangeError;
}

/** The option name as it appears in a RangeError message, quoted so width and height differ. */
function quoted(name: OptionName): RegExp {
  return new RegExp(`"${name}"`);
}

/** Checks the empty cells of Requirement 3.2: width × height distinct `{ colorIndex: null }`. */
function expectEmptyCells(state: State, width: number, height: number): void {
  const { cells } = state.grid;
  expect(cells).toHaveLength(width * height);
  for (const cell of cells) {
    expect(cell).toStrictEqual({ colorIndex: null });
  }
  // No two cells share a reference, so changing one cell can never change another.
  expect(new Set(cells).size).toBe(cells.length);
}

describe('createInitialState defaults', () => {
  it.each([
    { label: 'no argument', create: () => createInitialState() },
    { label: 'undefined', create: () => createInitialState(undefined) },
    { label: '{}', create: () => createInitialState({}) },
  ])('$label gives the default State', ({ create }) => {
    const state = create();
    expect(state).toStrictEqual(expectedDefaultState());
    expect(Object.keys(state).sort()).toEqual(STATE_KEYS);
    expect(isValidState(state)).toBe(true);
    expectEmptyCells(state, DEFAULT_GRID_SIZE, DEFAULT_GRID_SIZE);
  });
});

describe('createInitialState cells', () => {
  it.each([
    { width: GRID_MIN_SIZE, height: GRID_MIN_SIZE },
    { width: GRID_MAX_SIZE, height: GRID_MAX_SIZE },
    { width: 3, height: 5 },
    { width: GRID_MAX_SIZE, height: GRID_MIN_SIZE },
  ])('a $width×$height grid has width × height empty cells', ({ width, height }) => {
    const state = createInitialState({ width, height });
    expect(state.grid.width).toBe(width);
    expect(state.grid.height).toBe(height);
    expect(Object.keys(state.grid).sort()).toEqual(['cells', 'height', 'width']);
    expectEmptyCells(state, width, height);
    expect(isValidState(state)).toBe(true);
  });
});

describe('createInitialState with some options set', () => {
  it.each<{ label: string; options: CreateInitialStateOptions }>([
    { label: 'width only', options: { width: 5 } },
    { label: 'height only', options: { height: 7 } },
    { label: 'scaleId only', options: { scaleId: 'phrygian' } },
    { label: 'tempo only', options: { tempo: TEMPO_MIN } },
    { label: 'seed only', options: { seed: SEED_MAX } },
    {
      label: 'width, scaleId, and seed',
      options: { width: 3, scaleId: 'harmonic_minor', seed: 9 },
    },
    {
      label: 'height and tempo, others undefined',
      options: {
        width: undefined,
        height: 2,
        scaleId: undefined,
        tempo: TEMPO_MAX,
        seed: undefined,
      },
    },
    {
      label: 'all five',
      options: { width: 64, height: 1, scaleId: 'pentatonic_minor', tempo: 99, seed: 1 },
    },
  ])('$label: set options are used, the rest use defaults', ({ options }) => {
    const state = createInitialState(options);
    const expected = {
      width: options.width ?? DEFAULT_GRID_SIZE,
      height: options.height ?? DEFAULT_GRID_SIZE,
      scaleId: options.scaleId ?? DEFAULT_SCALE_ID,
      tempo: options.tempo ?? DEFAULT_TEMPO,
      seed: options.seed ?? DEFAULT_SEED,
    };
    expect({
      width: state.grid.width,
      height: state.grid.height,
      scaleId: state.scaleId,
      tempo: state.tempo,
      seed: state.seed,
    }).toStrictEqual(expected);
    expect(state.version).toBe(FORMAT_VERSION);
    expect(state.critters).toStrictEqual([]);
    expect(state.nextCritterId).toBe(0);
    expect(Object.keys(state).sort()).toEqual(STATE_KEYS);
    expectEmptyCells(state, expected.width, expected.height);
    expect(isValidState(state)).toBe(true);
  });

  it('accepts every ScaleId in SCALE_IDS', () => {
    for (const scaleId of SCALE_IDS) {
      expect(createInitialState({ scaleId }).scaleId).toBe(scaleId);
    }
  });
});

/** The integer options with their ranges (Requirement 3.4) and one valid value each. */
const INTEGER_OPTIONS: ReadonlyArray<{
  name: Exclude<OptionName, 'scaleId'>;
  min: number;
  max: number;
  valid: number;
}> = [
  { name: 'width', min: GRID_MIN_SIZE, max: GRID_MAX_SIZE, valid: DEFAULT_GRID_SIZE },
  { name: 'height', min: GRID_MIN_SIZE, max: GRID_MAX_SIZE, valid: DEFAULT_GRID_SIZE },
  { name: 'tempo', min: TEMPO_MIN, max: TEMPO_MAX, valid: DEFAULT_TEMPO },
  { name: 'seed', min: 0, max: SEED_MAX, valid: DEFAULT_SEED },
];

/** Every invalid value of the task list for one integer option. */
const INTEGER_CASES = INTEGER_OPTIONS.flatMap(({ name, min, max, valid }) =>
  [
    { label: 'NaN', value: NaN },
    { label: 'Infinity', value: Infinity },
    { label: '-Infinity', value: -Infinity },
    { label: 'a fraction', value: min + 0.5 },
    { label: '-0', value: -0 },
    { label: 'a numeric string', value: String(valid) },
    { label: 'null', value: null },
    { label: 'below the minimum', value: min - 1 },
    { label: 'above the maximum', value: max + 1 },
  ].map(({ label, value }) => ({ name, label, value })),
);

describe('createInitialState RangeError for one invalid option', () => {
  it.each(INTEGER_CASES)('$name set to $label throws a RangeError naming "$name"', (testCase) => {
    const error = rangeErrorFor(looseOptions({ [testCase.name]: testCase.value }));
    expect(error.message).toMatch(quoted(testCase.name));
  });

  it.each<{ label: string; value: unknown }>([
    { label: 'an unknown name', value: 'major' },
    { label: 'a name with other casing', value: 'Phrygian' },
    { label: 'an empty string', value: '' },
    { label: 'null', value: null },
    { label: 'a number', value: 0 },
  ])('scaleId set to $label throws a RangeError naming "scaleId"', ({ value }) => {
    expect(SCALE_IDS as ReadonlyArray<unknown>).not.toContain(value);
    const error = rangeErrorFor(looseOptions({ scaleId: value }));
    expect(error.message).toMatch(quoted('scaleId'));
  });

  it('accepts the valid values next to the invalid ones', () => {
    // Controls for the integer cases above: both ends of each range, and the number that the
    // numeric string spells.
    for (const { name, min, max, valid } of INTEGER_OPTIONS) {
      for (const value of [min, max, valid]) {
        const state = createInitialState(looseOptions({ [name]: value }));
        expect(name === 'width' || name === 'height' ? state.grid[name] : state[name]).toBe(value);
      }
    }
  });
});

/** An invalid value for each option. */
const INVALID_VALUES: Readonly<Record<OptionName, unknown>> = {
  width: 0,
  height: GRID_MAX_SIZE + 1,
  scaleId: 'major',
  tempo: TEMPO_MIN - 1,
  seed: -1,
};

describe('createInitialState RangeError for several invalid options', () => {
  it.each(OPTION_NAMES.map((first, i) => ({ first, invalid: OPTION_NAMES.slice(i) })))(
    'names "$first" when $invalid are invalid',
    ({ first, invalid }) => {
      const options = Object.fromEntries(invalid.map((name) => [name, INVALID_VALUES[name]]));
      const error = rangeErrorFor(looseOptions(options));
      expect(error.message).toMatch(quoted(first));
      for (const later of invalid.slice(1)) {
        expect(error.message).not.toMatch(quoted(later));
      }
    },
  );

  it('follows the option order, not the key order of the options object', () => {
    const error = rangeErrorFor(looseOptions({ seed: -1, tempo: 0, scaleId: 'major', height: 0 }));
    expect(error.message).toMatch(quoted('height'));
    expect(error.message).not.toMatch(/"seed"|"tempo"|"scaleId"/);
  });

  it('skips undefined and valid options before the first invalid one', () => {
    const error = rangeErrorFor(
      looseOptions({ width: undefined, height: 4, scaleId: undefined, tempo: NaN, seed: NaN }),
    );
    expect(error.message).toMatch(quoted('tempo'));
    expect(error.message).not.toMatch(quoted('seed'));
  });
});
