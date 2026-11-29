import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  createInitialState,
  DEFAULT_GRID_SIZE,
  DEFAULT_SCALE_ID,
  DEFAULT_TEMPO,
  FORMAT_VERSION,
  GRID_MAX_SIZE,
  GRID_MIN_SIZE,
  isValidState,
  SCALE_IDS,
  SEED_MAX,
  TEMPO_MAX,
  TEMPO_MIN,
} from '../../../src/core/model/index';
import type { CreateInitialStateOptions, State } from '../../../src/core/model/index';
import { scaleIdArb } from './arbitraries';

/** The createInitialState options, in the order the factory checks them. */
const OPTION_NAMES = ['width', 'height', 'scaleId', 'tempo', 'seed'] as const;
type OptionName = (typeof OPTION_NAMES)[number];

/** How an options object holds one option: left out, set to undefined, or set to a valid value. */
type OptionShape = 'absent' | 'undefined' | 'valid';
const OPTION_SHAPES: ReadonlyArray<OptionShape> = ['absent', 'undefined', 'valid'];

/**
 * The argument list of one createInitialState call: no argument, a single undefined, or an
 * options object. fast-check prints it as written, e.g. `[]` or `[{"width":3}]`.
 */
type InitialStateArgs = readonly [] | readonly [undefined] | readonly [CreateInitialStateOptions];

/** How a call passes its options. */
type CallForm = 'no argument' | 'undefined argument' | 'options object';
const CALL_FORMS: ReadonlyArray<CallForm> = ['no argument', 'undefined argument', 'options object'];

/** Grid sizes up to this one get most of the weight, so most grids stay small. */
const SMALL_GRID_SIZE = 8;

/** Integer from `min` to `max`. One draw in four is `min` or `max` itself. */
function integerWithBoundsArb(min: number, max: number): fc.Arbitrary<number> {
  return fc.oneof(
    { arbitrary: fc.integer({ min, max }), weight: 3 },
    { arbitrary: fc.constantFrom(min, max), weight: 1 },
  );
}

/** Grid side GRID_MIN_SIZE..GRID_MAX_SIZE, mostly at most SMALL_GRID_SIZE, bounds included. */
function gridSizeArb(): fc.Arbitrary<number> {
  return fc.oneof(
    { arbitrary: fc.integer({ min: GRID_MIN_SIZE, max: SMALL_GRID_SIZE }), weight: 3 },
    { arbitrary: integerWithBoundsArb(GRID_MIN_SIZE, GRID_MAX_SIZE), weight: 1 },
  );
}

/**
 * Valid createInitialState options. Each of width, height, scaleId, tempo, and seed is left out,
 * set to undefined, or set to a valid value. With `requiredKeys: []`, fc.record leaves a key out
 * instead of setting it to undefined, and fc.option supplies the explicit undefined.
 */
function validInitialOptionsArb(): fc.Arbitrary<CreateInitialStateOptions> {
  const optional = <T>(arb: fc.Arbitrary<T>) => fc.option(arb, { nil: undefined, freq: 3 });
  return fc.record(
    {
      width: optional(gridSizeArb()),
      height: optional(gridSizeArb()),
      scaleId: optional(scaleIdArb()),
      tempo: optional(integerWithBoundsArb(TEMPO_MIN, TEMPO_MAX)),
      seed: optional(integerWithBoundsArb(0, SEED_MAX)),
    },
    { requiredKeys: [] },
  );
}

/** Argument lists for createInitialState: mostly valid options, sometimes no options at all. */
function initialStateArgsArb(): fc.Arbitrary<InitialStateArgs> {
  return fc.oneof(
    { arbitrary: fc.constant<InitialStateArgs>([]), weight: 1 },
    { arbitrary: fc.constant<InitialStateArgs>([undefined]), weight: 1 },
    {
      arbitrary: validInitialOptionsArb().map((options): InitialStateArgs => [options]),
      weight: 8,
    },
  );
}

/** Calls createInitialState with exactly the arguments in `args`. */
function callCreateInitialState(args: InitialStateArgs): State {
  return args.length === 0 ? createInitialState() : createInitialState(args[0]);
}

/** The options object passed by `args`, or undefined when the call passes none. */
function optionsOf(args: InitialStateArgs): CreateInitialStateOptions | undefined {
  return args.length === 0 ? undefined : args[0];
}

function callFormOf(args: InitialStateArgs): CallForm {
  if (args.length === 0) {
    return 'no argument';
  }
  return optionsOf(args) === undefined ? 'undefined argument' : 'options object';
}

function optionShapeOf(options: CreateInitialStateOptions, name: OptionName): OptionShape {
  if (!Object.hasOwn(options, name)) {
    return 'absent';
  }
  return options[name] === undefined ? 'undefined' : 'valid';
}

/** An options object whose fields may hold values of any type, valid or not. */
type LooseOptions = { readonly [K in OptionName]?: unknown };

/** What a createInitialState call did. */
type CallOutcome = 'returned' | 'threw RangeError';
const CALL_OUTCOMES: ReadonlyArray<CallOutcome> = ['returned', 'threw RangeError'];

/**
 * Values that an integer option with range min..max rejects: NaN, ±Infinity, -0, null, a
 * boolean, fractions inside the range, numeric strings and one-element arrays of an in-range
 * integer, and integers just outside or far outside the range. For seed (min 0), -0 is only
 * rejected because it is -0.
 */
function invalidIntegerOptionArb(min: number, max: number): fc.Arbitrary<unknown> {
  return fc.oneof(
    fc.constantFrom(NaN, Infinity, -Infinity, -0, null, true),
    fc.double({ min, max, noNaN: true, noInteger: true }),
    fc.integer({ min, max }).map(String),
    fc.integer({ min, max }).map((n) => [n]),
    fc.constantFrom(min - 1, max + 1),
    fc.integer({ min: Number.MIN_SAFE_INTEGER, max: min - 1 }),
    fc.integer({ min: max + 1, max: Number.MAX_SAFE_INTEGER }),
  );
}

/**
 * Values that the scaleId option rejects: strings outside SCALE_IDS (including a known id in
 * upper case or with a trailing space), values of other types, and a one-element array of a
 * known id.
 */
function invalidScaleIdArb(): fc.Arbitrary<unknown> {
  const known: ReadonlyArray<string> = SCALE_IDS;
  return fc.oneof(
    fc.string().filter((s) => !known.includes(s)),
    scaleIdArb().map((id) => id.toUpperCase()),
    scaleIdArb().map((id) => `${id} `),
    fc.constantFrom(null, 0, NaN, true),
    scaleIdArb().map((id) => [id]),
  );
}

/**
 * Options from validInitialOptionsArb with one or more of width, height, scaleId, tempo, and
 * seed set to an invalid value. createInitialState must throw a RangeError for these.
 */
function invalidInitialOptionsArb(): fc.Arbitrary<LooseOptions> {
  return fc
    .tuple(
      validInitialOptionsArb(),
      fc.subarray([...OPTION_NAMES], { minLength: 1 }),
      fc.record({
        width: invalidIntegerOptionArb(GRID_MIN_SIZE, GRID_MAX_SIZE),
        height: invalidIntegerOptionArb(GRID_MIN_SIZE, GRID_MAX_SIZE),
        scaleId: invalidScaleIdArb(),
        tempo: invalidIntegerOptionArb(TEMPO_MIN, TEMPO_MAX),
        seed: invalidIntegerOptionArb(0, SEED_MAX),
      }),
    )
    .map(([options, names, invalid]) => {
      const replaced: { [K in OptionName]?: unknown } = { ...options };
      for (const name of names) {
        replaced[name] = invalid[name];
      }
      return replaced;
    });
}

/** An options object and what createInitialState should do with it. */
interface OptionsCase {
  readonly options: LooseOptions;
  readonly expected: CallOutcome;
}

/** Valid options, which must give a State, and invalid ones, which must throw, half and half. */
function optionsCaseArb(): fc.Arbitrary<OptionsCase> {
  return fc.oneof(
    validInitialOptionsArb().map((options): OptionsCase => ({ options, expected: 'returned' })),
    invalidInitialOptionsArb().map((options): OptionsCase => ({
      options,
      expected: 'threw RangeError',
    })),
  );
}

/**
 * Calls createInitialState(options) and says whether it returned or threw a RangeError. Any
 * other error, such as the TypeError from a write to a frozen object, is rethrown.
 */
function outcomeOf(options: LooseOptions): CallOutcome {
  try {
    createInitialState(options as CreateInitialStateOptions);
    return 'returned';
  } catch (error) {
    if (error instanceof RangeError) {
      return 'threw RangeError';
    }
    throw error;
  }
}

/**
 * Deep copy of an options object. structuredClone keeps -0, NaN, undefined fields, and nested
 * arrays, but gives a null-prototype object (fc.record builds some) Object.prototype, and
 * toStrictEqual compares constructors. So the copy gets the prototype of `options` back. Option
 * values are primitives or plain arrays, so only the top level needs this.
 */
function snapshotOf(options: LooseOptions): LooseOptions {
  const copy = structuredClone(options);
  Object.setPrototypeOf(copy, Object.getPrototypeOf(options) as object | null);
  return copy;
}

/** Freezes `value` and every object and array reachable from it. Options have no cycles. */
function deepFreeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null) {
    for (const key of Reflect.ownKeys(value)) {
      deepFreeze((value as Record<PropertyKey, unknown>)[key]);
    }
    Object.freeze(value);
  }
  return value;
}

describe('state properties', () => {
  // **Validates: Requirements 3.5**
  it('Feature: core-model, Property 4: State awal selalu valid', () => {
    const callFormsSeen = new Set<CallForm>();
    const shapesSeen: Record<OptionName, Set<OptionShape>> = {
      width: new Set(),
      height: new Set(),
      scaleId: new Set(),
      tempo: new Set(),
      seed: new Set(),
    };

    fc.assert(
      fc.property(initialStateArgsArb(), (args) => {
        callFormsSeen.add(callFormOf(args));
        const options = optionsOf(args);
        if (options !== undefined) {
          for (const name of OPTION_NAMES) {
            shapesSeen[name].add(optionShapeOf(options, name));
          }
        }

        expect(isValidState(callCreateInitialState(args))).toBe(true);
      }),
      { numRuns: 200 },
    );

    // The run covered every call form, and inside options objects every option came up left
    // out, set to undefined, and set to a valid value.
    expect([...callFormsSeen].sort()).toStrictEqual([...CALL_FORMS].sort());
    for (const name of OPTION_NAMES) {
      expect([...shapesSeen[name]].sort(), name).toStrictEqual([...OPTION_SHAPES].sort());
    }
  });

  // **Validates: Requirements 3.6**
  it('Feature: core-model, Property 5: State awal mencerminkan opsi atau default', () => {
    // The defaults from Requirement 3.1. The seed default is 0.
    const defaults: Required<CreateInitialStateOptions> = {
      width: DEFAULT_GRID_SIZE,
      height: DEFAULT_GRID_SIZE,
      scaleId: DEFAULT_SCALE_ID,
      tempo: DEFAULT_TEMPO,
      seed: 0,
    };
    const callFormsSeen = new Set<CallForm>();
    const shapesSeen: Record<OptionName, Set<OptionShape>> = {
      width: new Set(),
      height: new Set(),
      scaleId: new Set(),
      tempo: new Set(),
      seed: new Set(),
    };

    fc.assert(
      fc.property(initialStateArgsArb(), (args) => {
        callFormsSeen.add(callFormOf(args));
        const passed = optionsOf(args);
        // A call without an options object behaves like one with every option left out.
        const options = passed ?? {};
        const state = callCreateInitialState(args);
        const actual: Required<CreateInitialStateOptions> = {
          width: state.grid.width,
          height: state.grid.height,
          scaleId: state.scaleId,
          tempo: state.tempo,
          seed: state.seed,
        };

        for (const name of OPTION_NAMES) {
          const shape = optionShapeOf(options, name);
          if (passed !== undefined) {
            shapesSeen[name].add(shape);
          }
          const expected = shape === 'valid' ? options[name] : defaults[name];
          expect(actual[name], name).toBe(expected);
        }

        // Fields that no option sets.
        expect(state.critters).toStrictEqual([]);
        expect(state.nextCritterId).toBe(0);
        expect(state.version).toBe(FORMAT_VERSION);
        expect(state.grid.cells).toHaveLength(state.grid.width * state.grid.height);
      }),
      { numRuns: 200 },
    );

    // Same coverage check as Property 4: every call form, and every option left out, set to
    // undefined, and set to a valid value inside an options object.
    expect([...callFormsSeen].sort()).toStrictEqual([...CALL_FORMS].sort());
    for (const name of OPTION_NAMES) {
      expect([...shapesSeen[name]].sort(), name).toStrictEqual([...OPTION_SHAPES].sort());
    }
  });

  // **Validates: Requirements 10.3**
  it('Feature: core-model, Property 19: Semua fungsi inti tidak mengubah argumennya (bagian State awal: createInitialState dengan opsi valid dan opsi tidak valid yang melempar RangeError)', () => {
    const outcomesSeen = new Set<CallOutcome>();

    fc.assert(
      fc.property(optionsCaseArb(), ({ options, expected }) => {
        const before = snapshotOf(options);
        const outcome = outcomeOf(options);
        outcomesSeen.add(outcome);

        expect(options).toStrictEqual(before);
        expect(outcome).toBe(expected);

        // Second check: any write (assign, add, delete, or define) to a frozen object throws a
        // TypeError in strict mode, which all ES modules use. outcomeOf rethrows it, so a write
        // fails here even when it happens before the RangeError or leaves the value unchanged.
        expect(outcomeOf(deepFreeze(snapshotOf(options)))).toBe(expected);
      }),
      { numRuns: 200 },
    );

    // The run had options that gave a State and options that threw a RangeError.
    expect([...outcomesSeen].sort()).toStrictEqual([...CALL_OUTCOMES].sort());
  });
});
