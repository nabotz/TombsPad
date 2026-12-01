// Property tests for isValidState (Requirement 4 and Requirement 10.3).
//
// The helpers below build values that are not States: anything fast-check can generate, plus
// symbols, and valid States with one known field replaced or pointed back at an ancestor. They
// copy only the objects on the path they change, so no generated State is ever modified.

import { describe, expect, it } from 'vitest';
import * as fc from 'fast-check';
import { isValidState } from '../../../src/core/model/index';
import type {
  Cell,
  Critter,
  CritterCounters,
  Grid,
  Position,
  State,
} from '../../../src/core/model/index';
import { stateArb } from './arbitraries';

const NUM_RUNS = 500;

// Known fields of each object type inside a State, optional ones included.

const STATE_FIELDS = [
  'version',
  'grid',
  'critters',
  'scaleId',
  'tempo',
  'seed',
  'nextCritterId',
] as const satisfies ReadonlyArray<keyof State>;
const GRID_FIELDS = ['width', 'height', 'cells'] as const satisfies ReadonlyArray<keyof Grid>;
const CELL_FIELDS = ['colorIndex', 'special', 'portalPair'] as const satisfies ReadonlyArray<
  keyof Cell
>;
const POSITION_FIELDS = ['x', 'y'] as const satisfies ReadonlyArray<keyof Position>;
const CRITTER_FIELDS = [
  'id',
  'type',
  'position',
  'direction',
  'counters',
] as const satisfies ReadonlyArray<keyof Critter>;
const COUNTERS_FIELDS = ['slowBeatCounter', 'zigzagStep'] as const satisfies ReadonlyArray<
  keyof CritterCounters
>;

const KNOWN_FIELD_NAMES: ReadonlyArray<string> = [
  ...new Set<string>([
    ...STATE_FIELDS,
    ...GRID_FIELDS,
    ...CELL_FIELDS,
    ...POSITION_FIELDS,
    ...CRITTER_FIELDS,
    ...COUNTERS_FIELDS,
  ]),
];

// Arbitrary values.

/** Symbols with and without a registry entry, and a few well-known ones. */
function symbolArb(): fc.Arbitrary<symbol> {
  return fc.oneof(
    fc.string().map((description) => Symbol(description)),
    fc.string().map((key) => Symbol.for(key)),
    fc.constantFrom(Symbol.iterator, Symbol.toPrimitive, Symbol.hasInstance),
  );
}

interface AnyValueOptions {
  /** Also use symbols as leaf values. structuredClone cannot copy them. */
  readonly withSymbol: boolean;
  /**
   * Also build objects with a null prototype. Default true. A structuredClone copy of such an
   * object has Object.prototype, so toStrictEqual, which compares `constructor`, rejects it.
   */
  readonly withNullPrototype?: boolean;
  /**
   * Also use `constructor` as an object key. Default true. toStrictEqual compares objects by
   * `a.constructor === b.constructor`, so an own `constructor` holding an object or NaN never
   * matches its structuredClone copy.
   */
  readonly withConstructorKey?: boolean;
}

/**
 * Any value built from plain objects (null-prototype ones too, unless turned off), arrays
 * (sparse ones too), and primitives, including bigint and undefined. Object keys are sometimes
 * known field names, so some objects get past the first key check of the validator. Keys are
 * always enumerable strings.
 */
function anyValueArb({
  withSymbol,
  withNullPrototype = true,
  withConstructorKey = true,
}: AnyValueOptions): fc.Arbitrary<unknown> {
  // fast-check's default leaf values (see ObjectConstraints.values), plus symbols when asked.
  const leaves: fc.Arbitrary<unknown>[] = [
    fc.boolean(),
    fc.maxSafeInteger(),
    fc.double(),
    fc.string(),
    fc.constantFrom(null, undefined),
    ...(withSymbol ? [symbolArb()] : []),
  ];
  const keys = fc.oneof(fc.string(), fc.constantFrom(...KNOWN_FIELD_NAMES));
  return fc.anything({
    key: withConstructorKey ? keys : keys.filter((key) => key !== 'constructor'),
    values: leaves,
    withBigInt: true,
    withSparseArray: true,
    withNullPrototype,
    withObjectString: true,
  });
}

// One known field inside a State, and ways to change it.

type Key = string | number;

/** Mutable view of a copied object or array, indexed by field name or array index. */
type Container = Record<Key, unknown>;

/**
 * A known field of one object inside a State: `path` leads from the State to the object that
 * owns the field, and `field` is a field name or, for `cells` and `critters`, an index.
 */
interface FieldTarget {
  readonly path: ReadonlyArray<Key>;
  readonly field: Key;
}

/**
 * Either a new value for the field, or a circular reference: the field is set to the copy of
 * `ancestors[ancestor]`, where 0 is the State and `path.length` the object that owns the field.
 */
type FieldMutation =
  | { readonly kind: 'replace'; readonly value: unknown }
  | { readonly kind: 'circular'; readonly ancestor: number };

interface MutatedState {
  readonly state: State;
  readonly target: FieldTarget;
  readonly mutation: FieldMutation;
}

function fieldsAt(path: ReadonlyArray<Key>, fields: ReadonlyArray<Key>): fc.Arbitrary<FieldTarget> {
  return fc.constantFrom(...fields).map((field): FieldTarget => ({ path, field }));
}

/** Indexes `i` of `items` for which `keep(items[i])` holds. */
function indexesWhere<T>(items: ReadonlyArray<T>, keep: (item: T) => boolean): number[] {
  return items.flatMap((item, i) => (keep(item) ? [i] : []));
}

/**
 * Any known field of `state`: a State field, a Grid field, an element of `cells`, a Cell field,
 * a portalPair coordinate, an element of `critters`, a Critter field, a Position coordinate, or
 * a Critter_Counters field. Optional fields that are absent count too.
 */
function fieldTargetArb(state: State): fc.Arbitrary<FieldTarget> {
  const { cells } = state.grid;
  const { critters } = state;
  const cellIndex = fc.nat({ max: cells.length - 1 });
  const targets: fc.Arbitrary<FieldTarget>[] = [
    fieldsAt([], STATE_FIELDS),
    fieldsAt(['grid'], GRID_FIELDS),
    cellIndex.map((i): FieldTarget => ({ path: ['grid', 'cells'], field: i })),
    cellIndex.chain((i) => fieldsAt(['grid', 'cells', i], CELL_FIELDS)),
  ];
  const portalCells = indexesWhere(cells, (cell) => cell.portalPair !== undefined);
  if (portalCells.length > 0) {
    targets.push(
      fc
        .constantFrom(...portalCells)
        .chain((i) => fieldsAt(['grid', 'cells', i, 'portalPair'], POSITION_FIELDS)),
    );
  }
  if (critters.length > 0) {
    const critterIndex = fc.nat({ max: critters.length - 1 });
    targets.push(
      critterIndex.map((i): FieldTarget => ({ path: ['critters'], field: i })),
      critterIndex.chain((i) => fieldsAt(['critters', i], CRITTER_FIELDS)),
      critterIndex.chain((i) => fieldsAt(['critters', i, 'position'], POSITION_FIELDS)),
    );
  }
  const withCounters = indexesWhere(critters, (critter) => critter.counters !== undefined);
  if (withCounters.length > 0) {
    targets.push(
      fc
        .constantFrom(...withCounters)
        .chain((i) => fieldsAt(['critters', i, 'counters'], COUNTERS_FIELDS)),
    );
  }
  return fc.oneof(...targets);
}

function fieldMutationArb(
  target: FieldTarget,
  valueArb: fc.Arbitrary<unknown>,
): fc.Arbitrary<FieldMutation> {
  return fc.oneof(
    valueArb.map((value): FieldMutation => ({ kind: 'replace', value })),
    fc
      .nat({ max: target.path.length })
      .map((ancestor): FieldMutation => ({ kind: 'circular', ancestor })),
  );
}

/** A valid State, one of its known fields, and a change to that field drawn from `valueArb`. */
function mutatedStateArb(valueArb: fc.Arbitrary<unknown>): fc.Arbitrary<MutatedState> {
  return stateArb().chain((state) =>
    fieldTargetArb(state).chain((target) =>
      fieldMutationArb(target, valueArb).map((mutation): MutatedState => ({
        state,
        target,
        mutation,
      })),
    ),
  );
}

/** One-level copy of an object or array. Array holes stay holes. */
function copyContainer(value: unknown): Container {
  if (Array.isArray(value)) {
    return value.slice() as unknown as Container;
  }
  if (typeof value === 'object' && value !== null) {
    return { ...value } as Container;
  }
  throw new TypeError('FieldTarget path does not lead to an object or array');
}

/**
 * Copy of `root` with each object on `target.path` copied one level, and `target.field` of the
 * last copy set to `makeValue(ancestors)`. `ancestors` holds those copies from the root down to
 * the object that owns the field, so `makeValue` can return one of them to close a cycle.
 * Objects off the path are shared with `root`, and `root` itself is never changed.
 */
function withFieldAt(
  root: unknown,
  target: FieldTarget,
  makeValue: (ancestors: ReadonlyArray<Container>) => unknown,
): Container {
  const rootCopy = copyContainer(root);
  const ancestors: Container[] = [rootCopy];
  let owner = rootCopy;
  for (const key of target.path) {
    const child = copyContainer(owner[key]);
    owner[key] = child;
    ancestors.push(child);
    owner = child;
  }
  owner[target.field] = makeValue(ancestors);
  return rootCopy;
}

/** The State of `mutated` with its mutation applied, as a new value. */
function applyMutation({ state, target, mutation }: MutatedState): Container {
  return withFieldAt(state, target, (ancestors) =>
    mutation.kind === 'replace' ? mutation.value : ancestors[mutation.ancestor],
  );
}

// Calling the validator.

function describeThrown(error: unknown): string {
  return error instanceof Error ? `${error.name}: ${error.message}` : `a thrown ${typeof error}`;
}

/** Result of isValidState(value). A throw becomes an Error that says the validator threw. */
function validateOrFail(value: unknown): unknown {
  try {
    return isValidState(value);
  } catch (error) {
    throw new Error(`isValidState threw instead of returning a boolean: ${describeThrown(error)}`, {
      cause: error,
    });
  }
}

/** Freezes every object and array reachable from `value`, cycles included. */
function deepFreeze(value: unknown): void {
  const pending: unknown[] = [value];
  const seen = new Set<object>();
  while (pending.length > 0) {
    const node = pending.pop();
    if (typeof node === 'object' && node !== null && !seen.has(node)) {
      seen.add(node);
      Object.freeze(node);
      for (const key of Reflect.ownKeys(node)) {
        pending.push((node as Record<PropertyKey, unknown>)[key]);
      }
    }
  }
}

describe('isValidState properties', () => {
  it('Feature: core-model, Property 6: Validator tidak pernah melempar (nilai sembarang, symbol, undefined)', () => {
    // **Validates: Requirements 4.20**
    const values = fc.oneof(
      { arbitrary: anyValueArb({ withSymbol: true }), weight: 8 },
      { arbitrary: symbolArb(), weight: 1 },
      { arbitrary: fc.constant(undefined), weight: 1 },
    );
    fc.assert(
      fc.property(values, (value) => {
        expect(typeof validateOrFail(value)).toBe('boolean');
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it('Feature: core-model, Property 6: Validator tidak pernah melempar (State dengan satu field dikenal diganti atau melingkar)', () => {
    // **Validates: Requirements 4.20**
    fc.assert(
      fc.property(mutatedStateArb(anyValueArb({ withSymbol: true })), (mutated) => {
        expect(typeof validateOrFail(applyMutation(mutated))).toBe('boolean');
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it('Feature: core-model, Property 19: Semua fungsi inti tidak mengubah argumennya (bagian validator: nilai sembarang, State valid, dan State dengan satu field diganti atau melingkar)', () => {
    // **Validates: Requirements 10.3**
    //
    // The snapshot is a structuredClone, which keeps bigint, -0, NaN, undefined fields, array
    // holes, String objects, own `__proto__` keys, and cycles. Values here leave out what it
    // cannot copy faithfully for toStrictEqual: symbols (it throws), null-prototype objects,
    // and `constructor` keys. Generated keys are always enumerable strings, so no symbol-keyed
    // or non-enumerable property is lost. Symbols are covered by Property 6.
    const cloneableValueArb = anyValueArb({
      withSymbol: false,
      withNullPrototype: false,
      withConstructorKey: false,
    });
    const values = fc.oneof(
      cloneableValueArb,
      stateArb(),
      mutatedStateArb(cloneableValueArb).map(applyMutation),
    );
    fc.assert(
      fc.property(values, (value) => {
        const before = structuredClone(value);
        validateOrFail(value);
        expect(value).toStrictEqual(before);

        // Second check: any write (assign, add, delete, or define, even of a property that
        // toStrictEqual does not compare) to a frozen object throws a TypeError in strict mode,
        // which all ES modules use, so it surfaces as a validator throw here.
        const frozen = structuredClone(value);
        deepFreeze(frozen);
        validateOrFail(frozen);
      }),
      { numRuns: NUM_RUNS },
    );
  });
});
