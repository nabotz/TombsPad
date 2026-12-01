// Unit tests for isValidState (Requirement 4): the State and Grid objects and the top-level
// State fields first, then the Cell and Critter objects, which reuse the builders below.
//
// Every rejected value is a fresh valid State with one change. Where a second rule could also
// reject the change (for example the cells length check next to a bad width), the variant keeps
// that rule satisfied, and an accepted control built the same way shows the builder is valid.

import { describe, expect, expectTypeOf, it } from 'vitest';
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
  isValidState,
} from '../../../src/core/model/index';
import type {
  Cell,
  CellSpecial,
  Critter,
  CritterType,
  Direction,
  Grid,
  Position,
  State,
} from '../../../src/core/model/index';

// Builders. Every call returns new objects, so a test can change its copy freely.

/** Cells of the 2×2 base grid, row by row. */
function baseCells(): Cell[] {
  return [{ colorIndex: 0 }, { colorIndex: null }, { colorIndex: 7 }, { colorIndex: 3 }];
}

function baseGrid(): Grid {
  return { width: 2, height: 2, cells: baseCells() };
}

function baseCritter(): Critter {
  return { id: 0, type: 'pumpkin', position: { x: 1, y: 0 }, direction: 'right' };
}

/** A valid State: a 2×2 grid, one critter with id 0, and nextCritterId 1. */
function baseState(): State {
  return {
    version: FORMAT_VERSION,
    grid: baseGrid(),
    critters: [baseCritter()],
    scaleId: 'harmonic_minor',
    tempo: 120,
    seed: 42,
    nextCritterId: 1,
  };
}

/** Loose object type for variants that do not fit the State types. */
type Fields = Record<string, unknown>;

/** Shallow copy of `obj` with the fields in `patch` added or replaced. */
function withFields(obj: object, patch: Readonly<Fields>): Fields {
  return { ...obj, ...patch };
}

/** Shallow copy of `obj` without its own property `key`. */
function withoutField(obj: object, key: string): Fields {
  const copy: Fields = { ...obj };
  delete copy[key];
  return copy;
}

/** Shallow copy of `obj` with one more own data property, defined through defineProperty. */
function withOwnProperty(obj: object, key: PropertyKey, value: unknown, enumerable = true): Fields {
  const copy: Fields = { ...obj };
  Object.defineProperty(copy, key, { value, enumerable, configurable: true, writable: true });
  return copy;
}

/** The base State with top-level fields added or replaced. */
function withState(patch: Readonly<Fields>): Fields {
  return withFields(baseState(), patch);
}

/** The base State with grid fields added or replaced. */
function withGrid(patch: Readonly<Fields>): Fields {
  return withState({ grid: withFields(baseGrid(), patch) });
}

/**
 * The base State with `grid` and no critters. With no critters, only the grid checks can
 * reject the State, whatever the grid size.
 */
function withGridOnly(grid: unknown): Fields {
  return withState({ grid, critters: [] });
}

function emptyCells(count: number): Cell[] {
  return Array.from({ length: count }, () => ({ colorIndex: null }));
}

const CRITTER_TYPES: ReadonlyArray<CritterType> = ['ghost', 'pumpkin', 'bat', 'spider'];
const DIRECTIONS: ReadonlyArray<Direction> = ['up', 'down', 'left', 'right'];

/** `count` critters that are valid on the 2×2 base grid, with ids 0 to count − 1. */
function critterList(count: number): Critter[] {
  return Array.from({ length: count }, (_, i) => ({
    id: i,
    type: CRITTER_TYPES[i % CRITTER_TYPES.length],
    position: { x: i % 2, y: Math.floor(i / 2) % 2 },
    direction: DIRECTIONS[i % DIRECTIONS.length],
  }));
}

interface RejectedCase {
  readonly label: string;
  readonly value: unknown;
}

/**
 * Values that are not strict integers (Requirement 4.21), built around `n`, an integer inside
 * the field's range. A check that converts or compares loosely would accept most of them.
 */
function notStrictIntegers(n: number): ReadonlyArray<RejectedCase> {
  return [
    { label: `fraction ${n + 0.5}`, value: n + 0.5 },
    { label: `string '${n}'`, value: String(n) },
    { label: `new Number(${n})`, value: new Number(n) },
    { label: `bigint ${n}n`, value: BigInt(n) },
    { label: 'NaN', value: NaN },
    { label: 'Infinity', value: Infinity },
    { label: '-Infinity', value: -Infinity },
    { label: 'null', value: null },
  ];
}

const STATE_FIELDS = [
  'version',
  'grid',
  'critters',
  'scaleId',
  'tempo',
  'seed',
  'nextCritterId',
] as const;
const GRID_FIELDS = ['width', 'height', 'cells'] as const;

describe('isValidState: base State (4.1, 4.2)', () => {
  it('accepts the base State', () => {
    expect(isValidState(baseState())).toBe(true);
  });

  it('accepts the builders when they change nothing', () => {
    expect(isValidState(withState({}))).toBe(true);
    expect(isValidState(withGrid({}))).toBe(true);
    expect(isValidState(withGridOnly(baseGrid()))).toBe(true);
  });

  it('is a type guard that narrows unknown to State', () => {
    expectTypeOf(isValidState).toEqualTypeOf<(value: unknown) => value is State>();
    const value: unknown = baseState();
    if (isValidState(value)) {
      expectTypeOf(value).toEqualTypeOf<State>();
    } else {
      expect.unreachable('the base State must be valid');
    }
  });
});

describe('isValidState: values that are not objects (4.3)', () => {
  it.each([
    { label: 'number 0', value: 0 },
    { label: 'number 1', value: 1 },
    { label: 'empty string', value: '' },
    { label: 'string', value: 'state' },
    { label: 'true', value: true },
    { label: 'false', value: false },
    { label: 'bigint', value: 1n },
    { label: 'symbol', value: Symbol('state') },
    { label: 'null', value: null },
    { label: 'undefined', value: undefined },
    { label: 'empty array', value: [] },
    { label: 'array holding a valid State', value: [baseState()] },
    {
      label: 'array with the State fields as own properties',
      value: Object.assign([], baseState()),
    },
  ])('rejects $label as the State', ({ value }) => {
    expect(isValidState(value)).toBe(false);
  });

  it.each([
    { label: 'null', grid: null },
    { label: 'a number', grid: 4 },
    { label: 'a string', grid: 'grid' },
    { label: 'an empty array', grid: [] },
    {
      label: 'an array with the Grid fields as own properties',
      grid: Object.assign([], baseGrid()),
    },
  ])('rejects $label as the grid', ({ grid }) => {
    expect(isValidState(withState({ grid }))).toBe(false);
  });
});

describe('isValidState: required fields (4.3)', () => {
  it.each(STATE_FIELDS)('rejects a State without %s', (key) => {
    expect(isValidState(withoutField(baseState(), key))).toBe(false);
  });

  it.each(STATE_FIELDS)('rejects a State whose %s is undefined', (key) => {
    expect(isValidState(withState({ [key]: undefined }))).toBe(false);
  });

  it.each(GRID_FIELDS)('rejects a Grid without %s', (key) => {
    expect(isValidState(withState({ grid: withoutField(baseGrid(), key) }))).toBe(false);
  });

  it.each(GRID_FIELDS)('rejects a Grid whose %s is undefined', (key) => {
    expect(isValidState(withGrid({ [key]: undefined }))).toBe(false);
  });

  it('rejects a State whose version is inherited instead of own', () => {
    const value: Fields = Object.assign(
      Object.create({ version: FORMAT_VERSION }),
      withoutField(baseState(), 'version'),
    );
    expect(value.version).toBe(FORMAT_VERSION);
    expect(isValidState(value)).toBe(false);
  });

  it('rejects a Grid whose cells are inherited instead of own', () => {
    const grid: Fields = Object.assign(
      Object.create({ cells: baseCells() }),
      withoutField(baseGrid(), 'cells'),
    );
    expect(grid.cells).toHaveLength(4);
    expect(isValidState(withState({ grid }))).toBe(false);
  });
});

describe('isValidState: version (4.4)', () => {
  it.each([
    { label: "string '1'", version: '1' },
    { label: '2', version: 2 },
  ])('rejects version $label', ({ version }) => {
    expect(isValidState(withState({ version }))).toBe(false);
  });
});

/** A grid whose `side` is `size`, whose other side is 2, and that holds `cellCount` cells. */
function gridWithSide(side: 'width' | 'height', size: unknown, cellCount: number): Fields {
  const cells = emptyCells(cellCount);
  return side === 'width' ? { width: size, height: 2, cells } : { width: 2, height: size, cells };
}

// cellCount is size × 2 wherever that product is a whole number (including -0 × 2 = -0, which
// equals length 0), so the cells length check passes and only the size check can reject the
// grid. NaN and Infinity have no matching length, so the length check rejects them as well.
const BAD_SIZES: ReadonlyArray<RejectedCase & { readonly cellCount: number }> = [
  { label: `${GRID_MIN_SIZE - 1} (below GRID_MIN_SIZE)`, value: GRID_MIN_SIZE - 1, cellCount: 0 },
  {
    label: `${GRID_MAX_SIZE + 1} (above GRID_MAX_SIZE)`,
    value: GRID_MAX_SIZE + 1,
    cellCount: (GRID_MAX_SIZE + 1) * 2,
  },
  { label: 'fraction 1.5', value: 1.5, cellCount: 3 },
  { label: '-0', value: -0, cellCount: 0 },
  { label: "string '16'", value: '16', cellCount: 32 },
  { label: 'new Number(16)', value: new Number(16), cellCount: 32 },
  { label: 'bigint 16n', value: 16n, cellCount: 32 },
  { label: 'NaN', value: NaN, cellCount: 0 },
  { label: 'Infinity', value: Infinity, cellCount: 0 },
];

describe.each(['width', 'height'] as const)('isValidState: grid.%s (4.5, 4.21)', (side) => {
  it.each([GRID_MIN_SIZE, GRID_MAX_SIZE])('accepts %s', (size) => {
    expect(isValidState(withGridOnly(gridWithSide(side, size, size * 2)))).toBe(true);
  });

  it.each(BAD_SIZES)('rejects $label', ({ value, cellCount }) => {
    expect(isValidState(withGridOnly(gridWithSide(side, value, cellCount)))).toBe(false);
  });
});

describe('isValidState: grid.cells (4.6)', () => {
  it.each([
    { label: 'no cells', cells: [] },
    { label: '3 cells', cells: baseCells().slice(0, 3) },
    { label: '5 cells', cells: [...baseCells(), { colorIndex: null }] },
  ])('rejects a 2×2 grid with $label', ({ cells }) => {
    expect(isValidState(withGrid({ cells }))).toBe(false);
  });

  it.each([
    { label: 'null', cells: null },
    {
      label: 'an object with length 4 and indexed cells',
      cells: Object.assign({ length: 4 }, baseCells()),
    },
    { label: 'a string of length 4', cells: 'abcd' },
  ])('rejects $label as cells', ({ cells }) => {
    expect(isValidState(withGrid({ cells }))).toBe(false);
  });
});

describe('isValidState: critters list (4.10)', () => {
  it.each([
    { label: 'null', critters: null },
    { label: 'a single critter object', critters: baseCritter() },
    {
      label: 'an object with length 1 and an indexed critter',
      critters: Object.assign({ length: 1 }, [baseCritter()]),
    },
    { label: 'a string', critters: 'pumpkin' },
    { label: 'a number', critters: 1 },
  ])('rejects $label as critters', ({ critters }) => {
    expect(isValidState(withState({ critters }))).toBe(false);
  });

  it(`rejects ${MAX_CRITTERS + 1} critters that are each valid`, () => {
    // Unique ids 0..64 below nextCritterId and positions inside the 2×2 grid, so only the
    // count can reject the list. The first 64 of the same list, as a control, are accepted.
    const critters = critterList(MAX_CRITTERS + 1);
    const nextCritterId = MAX_CRITTERS + 1;
    expect(
      isValidState(withState({ critters: critters.slice(0, MAX_CRITTERS), nextCritterId })),
    ).toBe(true);
    expect(isValidState(withState({ critters, nextCritterId }))).toBe(false);
  });
});

describe('isValidState: scaleId (4.14)', () => {
  it.each(SCALE_IDS)('accepts %s', (scaleId) => {
    expect(isValidState(withState({ scaleId }))).toBe(true);
  });

  it.each([
    { label: "'major'", value: 'major' },
    { label: "'Phrygian' (wrong case)", value: 'Phrygian' },
    { label: "'pentatonic-minor' (hyphen)", value: 'pentatonic-minor' },
    { label: "' phrygian' (leading space)", value: ' phrygian' },
    { label: 'empty string', value: '' },
    { label: "'toString' (an Object.prototype name)", value: 'toString' },
    { label: 'null', value: null },
    { label: '0 (an index into SCALE_IDS)', value: 0 },
    { label: "new String('phrygian')", value: new String('phrygian') },
  ])('rejects $label', ({ value }) => {
    expect(isValidState(withState({ scaleId: value }))).toBe(false);
  });
});

describe('isValidState: tempo (4.15, 4.21)', () => {
  it.each([TEMPO_MIN, TEMPO_MAX])('accepts %s', (tempo) => {
    expect(isValidState(withState({ tempo }))).toBe(true);
  });

  it.each([
    { label: `${TEMPO_MIN - 1} (below TEMPO_MIN)`, value: TEMPO_MIN - 1 },
    { label: `${TEMPO_MAX + 1} (above TEMPO_MAX)`, value: TEMPO_MAX + 1 },
    ...notStrictIntegers(120),
  ])('rejects $label', ({ value }) => {
    expect(isValidState(withState({ tempo: value }))).toBe(false);
  });
});

describe('isValidState: seed (4.16, 4.21)', () => {
  it.each([0, SEED_MAX])('accepts %s', (seed) => {
    expect(isValidState(withState({ seed }))).toBe(true);
  });

  it.each([
    { label: '-1', value: -1 },
    { label: `${SEED_MAX + 1} (above SEED_MAX)`, value: SEED_MAX + 1 },
    { label: '-0', value: -0 },
    ...notStrictIntegers(42),
  ])('rejects $label', ({ value }) => {
    expect(isValidState(withState({ seed: value }))).toBe(false);
  });
});

describe('isValidState: nextCritterId (4.17, 4.21)', () => {
  // No critters, so the critter id check (ids below nextCritterId) cannot reject the State.
  function withNextCritterId(nextCritterId: unknown): Fields {
    return withState({ critters: [], nextCritterId });
  }

  it.each([0, Number.MAX_SAFE_INTEGER])('accepts %s with no critters', (nextCritterId) => {
    expect(isValidState(withNextCritterId(nextCritterId))).toBe(true);
  });

  it.each([
    { label: '-1', value: -1 },
    {
      label: `${Number.MAX_SAFE_INTEGER + 1} (above Number.MAX_SAFE_INTEGER)`,
      value: Number.MAX_SAFE_INTEGER + 1,
    },
    { label: '-0', value: -0 },
    ...notStrictIntegers(1),
  ])('rejects $label', ({ value }) => {
    expect(isValidState(withNextCritterId(value))).toBe(false);
  });
});

/** Each case adds exactly one own property, which no type has as a field, to a copy of `obj`. */
const EXTRA_KEY_CASES: ReadonlyArray<{ readonly label: string; add(obj: object): Fields }> = [
  { label: "string key 'extra'", add: (obj) => withFields(obj, { extra: 1 }) },
  { label: 'key whose value is undefined', add: (obj) => withFields(obj, { extra: undefined }) },
  { label: 'symbol key', add: (obj) => withOwnProperty(obj, Symbol('extra'), 1) },
  { label: 'non-enumerable key', add: (obj) => withOwnProperty(obj, 'hidden', 1, false) },
  // JSON.parse('{"__proto__": {}}') makes an own property like this one.
  { label: "key named '__proto__'", add: (obj) => withOwnProperty(obj, '__proto__', {}) },
];

describe('isValidState: keys that are not State or Grid fields (4.18)', () => {
  it.each(EXTRA_KEY_CASES)('rejects a State with a $label', ({ add }) => {
    const value = add(baseState());
    expect(Reflect.ownKeys(value)).toHaveLength(STATE_FIELDS.length + 1);
    expect(isValidState(value)).toBe(false);
  });

  it.each(EXTRA_KEY_CASES)('rejects a Grid with a $label', ({ add }) => {
    const grid = add(baseGrid());
    expect(Reflect.ownKeys(grid)).toHaveLength(GRID_FIELDS.length + 1);
    expect(isValidState(withState({ grid }))).toBe(false);
  });

  it('rejects a field name that belongs to another type', () => {
    expect(isValidState(withState({ width: 2 }))).toBe(false);
    expect(isValidState(withGrid({ version: FORMAT_VERSION }))).toBe(false);
    expect(isValidState(withGrid({ colorIndex: null }))).toBe(false);
  });
});

// Cell and Critter tests (Requirement 4.3, 4.7 to 4.13, 4.18 to 4.20). They change cell 1
// (empty, at (1, 0)), cell 3 (colored, at (1, 1)), or the only critter of the base State. As
// above, each rejected variant has an accepted control that differs from it in one place.

const CELL_SPECIALS: ReadonlyArray<CellSpecial> = ['tombstone', 'web', 'candle', 'portal'];

/** Every position of the 2×2 base grid. */
const IN_BOUNDS_POSITIONS: ReadonlyArray<Position> = [
  { x: 0, y: 0 },
  { x: 1, y: 0 },
  { x: 0, y: 1 },
  { x: 1, y: 1 },
];

/** The base State with cell `index` of the 2×2 grid replaced by `cell`. */
function withCell(index: number, cell: unknown): Fields {
  const cells: unknown[] = baseCells();
  cells[index] = cell;
  return withGrid({ cells });
}

/** The base State with cell 1, which is empty, made a portal paired with `portalPair`. */
function withPortalPair(portalPair: unknown): Fields {
  return withCell(1, { colorIndex: null, special: 'portal', portalPair });
}

/** Shallow copy of the base critter with fields added or replaced. */
function critterWith(patch: Readonly<Fields>): Fields {
  return withFields(baseCritter(), patch);
}

/** The base State with `critter` as its only critter. nextCritterId stays 1. */
function withCritter(critter: unknown): Fields {
  return withState({ critters: [critter] });
}

/** The base State whose only critter has `counters`. */
function withCounters(counters: unknown): Fields {
  return withCritter(critterWith({ counters }));
}

/** critterList(ids.length) with the ids replaced by `ids`, in order. */
function crittersWithIds(ids: ReadonlyArray<number>): Critter[] {
  return critterList(ids.length).map((critter, i) => ({ ...critter, id: ids[i] }));
}

/** The position (0, 0) with `axis` set to `value`. */
function positionWith(axis: 'x' | 'y', value: unknown): Fields {
  return { x: 0, y: 0, [axis]: value };
}

/** A sparse copy of `items`: the same length, but index `hole` holds no element at all. */
function withHole(items: ReadonlyArray<unknown>, hole: number): unknown[] {
  const sparse = new Array<unknown>(items.length);
  items.forEach((item, i) => {
    if (i !== hole) {
      sparse[i] = item;
    }
  });
  return sparse;
}

/** Calls isValidState and checks that it returns `expected` without throwing. */
function expectResult(value: unknown, expected: boolean): void {
  let result: unknown;
  expect(() => {
    result = isValidState(value);
  }).not.toThrow();
  expect(result).toBe(expected);
}

/**
 * Coordinates that are not In_Bounds on the 2×2 base grid. Each one is used as x or as y with
 * the other coordinate 0, so the position differs from the in-bounds (0, 0) in one coordinate.
 */
const BAD_COORDINATES: ReadonlyArray<RejectedCase> = [
  { label: '-1', value: -1 },
  { label: '2 (the grid size)', value: 2 },
  { label: '-0', value: -0 },
  ...notStrictIntegers(1),
];

/** Values that do not count as objects (Requirement 4.3). Holes in sparse arrays come later. */
const NOT_OBJECTS: ReadonlyArray<RejectedCase> = [
  { label: 'null', value: null },
  { label: 'undefined', value: undefined },
  { label: 'number 0', value: 0 },
  { label: 'a string', value: 'value' },
  { label: 'true', value: true },
  { label: 'bigint 0n', value: 0n },
  { label: 'a symbol', value: Symbol('value') },
  { label: 'an empty array', value: [] },
  { label: 'the array [0, 1]', value: [0, 1] },
];

/** One kind of object nested inside a State: a valid example and the place it goes. */
interface NestedKind {
  readonly name: string;
  readonly required: ReadonlyArray<string>;
  /** One field of another type or of an older draft, which this kind must not have. */
  readonly misplaced: Readonly<Fields>;
  /** A new valid object of this kind with every optional field set. */
  make(): Fields;
  /** The base State with `obj` in this kind's place. The State holds `obj` itself, not a copy. */
  place(obj: unknown): Fields;
}

const NESTED_KINDS: ReadonlyArray<NestedKind> = [
  {
    name: 'Cell',
    required: ['colorIndex'],
    misplaced: { color: '#ff8800' }, // the hex color field of an older draft
    make: () => ({ colorIndex: 3, special: 'portal', portalPair: { x: 0, y: 0 } }),
    place: (cell) => withCell(3, cell),
  },
  {
    name: 'portalPair Position',
    required: ['x', 'y'],
    misplaced: { colorIndex: 0 },
    make: () => ({ x: 0, y: 1 }),
    place: withPortalPair,
  },
  {
    name: 'critter Position',
    required: ['x', 'y'],
    misplaced: { direction: 'right' },
    make: () => ({ x: 1, y: 0 }),
    place: (position) => withCritter(critterWith({ position })),
  },
  {
    name: 'Critter',
    required: ['id', 'type', 'position', 'direction'],
    misplaced: { x: 1 },
    make: () => critterWith({ counters: { slowBeatCounter: 2, zigzagStep: 1 } }),
    place: withCritter,
  },
  {
    name: 'Critter_Counters',
    required: [],
    misplaced: { id: 0 },
    make: () => ({ slowBeatCounter: 2, zigzagStep: 1 }),
    place: withCounters,
  },
];

describe.each(NESTED_KINDS)('isValidState: shape of a $name (4.3, 4.18)', (kind) => {
  it('accepts the valid example, which has every optional field', () => {
    expect(isValidState(kind.place(kind.make()))).toBe(true);
  });

  it.each(NOT_OBJECTS)('rejects $label in its place', ({ value }) => {
    expect(isValidState(kind.place(value))).toBe(false);
  });

  it('rejects an array that has its fields as own properties', () => {
    expect(isValidState(kind.place(Object.assign([], kind.make())))).toBe(false);
  });

  it.each(EXTRA_KEY_CASES)('rejects one with a $label', ({ add }) => {
    const obj = add(kind.make());
    expect(Reflect.ownKeys(obj)).toHaveLength(Reflect.ownKeys(kind.make()).length + 1);
    expect(isValidState(kind.place(obj))).toBe(false);
  });

  it(`rejects one with the misplaced field ${Object.keys(kind.misplaced).join()}`, () => {
    expect(isValidState(kind.place(withFields(kind.make(), kind.misplaced)))).toBe(false);
  });
});

describe.each(NESTED_KINDS.filter((kind) => kind.required.length > 0))(
  'isValidState: required fields of a $name (4.3)',
  (kind) => {
    it.each(kind.required)('rejects one without %s', (key) => {
      expect(isValidState(kind.place(withoutField(kind.make(), key)))).toBe(false);
    });

    it.each(kind.required)('rejects one whose %s is undefined', (key) => {
      expect(isValidState(kind.place(withFields(kind.make(), { [key]: undefined })))).toBe(false);
    });

    it.each(kind.required)('rejects one whose %s is inherited instead of own', (key) => {
      const own = kind.make();
      const inherited: Fields = Object.assign(
        Object.create({ [key]: own[key] }),
        withoutField(own, key),
      );
      expect(inherited[key]).toBe(own[key]);
      expect(isValidState(kind.place(inherited))).toBe(false);
    });
  },
);

interface OptionalFieldCase {
  readonly label: string;
  readonly field: string;
  /** An accepted object that does not have `field`. */
  readonly without: object;
  place(obj: unknown): Fields;
}

const OPTIONAL_FIELD_CASES: ReadonlyArray<OptionalFieldCase> = [
  {
    label: 'Cell special',
    field: 'special',
    without: { colorIndex: 3 },
    place: (cell) => withCell(3, cell),
  },
  {
    label: 'Cell portalPair',
    field: 'portalPair',
    without: { colorIndex: 3, special: 'portal' },
    place: (cell) => withCell(3, cell),
  },
  { label: 'Critter counters', field: 'counters', without: baseCritter(), place: withCritter },
  {
    label: 'Critter_Counters slowBeatCounter',
    field: 'slowBeatCounter',
    without: { zigzagStep: 1 },
    place: withCounters,
  },
  {
    label: 'Critter_Counters zigzagStep',
    field: 'zigzagStep',
    without: { slowBeatCounter: 1 },
    place: withCounters,
  },
];

describe('isValidState: optional fields set to undefined (4.18)', () => {
  it.each(OPTIONAL_FIELD_CASES)(
    'rejects a $label that is undefined',
    ({ field, without, place }) => {
      expect(isValidState(place(without))).toBe(true);
      const value = withFields(without, { [field]: undefined });
      expect(Object.hasOwn(value, field)).toBe(true);
      expect(isValidState(place(value))).toBe(false);
    },
  );
});

describe('isValidState: holes in sparse arrays (4.3, 4.20)', () => {
  // The base cells and critterList(2) without holes are accepted, so only the hole rejects.
  it.each([0, 1, 2, 3])('rejects cells with a hole at index %s', (hole) => {
    const cells = withHole(baseCells(), hole);
    expect(cells).toHaveLength(4);
    expect(hole in cells).toBe(false);
    expectResult(withGrid({ cells }), false);
  });

  it('rejects cells that are all holes', () => {
    expectResult(withGrid({ cells: new Array<unknown>(4) }), false);
  });

  it.each([0, 1])('rejects critters with a hole at index %s', (hole) => {
    const critters = critterList(2);
    expect(isValidState(withState({ critters, nextCritterId: 2 }))).toBe(true);
    const sparse = withHole(critters, hole);
    expect(sparse).toHaveLength(2);
    expect(hole in sparse).toBe(false);
    expectResult(withState({ critters: sparse, nextCritterId: 2 }), false);
  });

  it('rejects critters that are all holes', () => {
    expectResult(withState({ critters: new Array<unknown>(1) }), false);
  });
});

describe('isValidState: Cell colorIndex (4.7, 4.21)', () => {
  // Cell 1 is { colorIndex: null } in the base grid, so each case changes only colorIndex.
  const colorIndexes = [null, ...Array.from({ length: COLOR_COUNT }, (_, i) => i)];

  it.each(colorIndexes)('accepts %s', (colorIndex) => {
    expect(isValidState(withCell(1, { colorIndex }))).toBe(true);
  });

  it.each([
    { label: `${COLOR_COUNT} (COLOR_COUNT)`, value: COLOR_COUNT },
    { label: '-1', value: -1 },
    { label: '-0', value: -0 },
    ...notStrictIntegers(3).filter(({ value }) => value !== null),
  ])('rejects $label', ({ value }) => {
    expect(isValidState(withCell(1, { colorIndex: value }))).toBe(false);
  });
});

describe('isValidState: Cell special (4.8)', () => {
  it.each(CELL_SPECIALS)('accepts %s on an empty cell and on a colored cell', (special) => {
    expect(isValidState(withCell(1, { colorIndex: null, special }))).toBe(true);
    expect(isValidState(withCell(3, { colorIndex: 3, special }))).toBe(true);
  });

  it.each([
    { label: 'null', value: null },
    { label: "'Portal' (wrong case)", value: 'Portal' },
    { label: "'WEB' (wrong case)", value: 'WEB' },
    { label: "' candle' (leading space)", value: ' candle' },
    { label: "'tombstone ' (trailing space)", value: 'tombstone ' },
    { label: 'empty string', value: '' },
    { label: "'spider' (a critter type)", value: 'spider' },
    { label: "'toString' (an Object.prototype name)", value: 'toString' },
    { label: "new String('portal')", value: new String('portal') },
    { label: '3 (an index into the special list)', value: 3 },
    { label: 'true', value: true },
  ])('rejects $label', ({ value }) => {
    expect(isValidState(withCell(1, { colorIndex: null, special: value }))).toBe(false);
  });
});

describe('isValidState: Cell portalPair (4.9)', () => {
  it.each(IN_BOUNDS_POSITIONS)('accepts a portal paired with ($x, $y)', (position) => {
    expect(isValidState(withPortalPair({ ...position }))).toBe(true);
  });

  it.each([
    { label: 'an empty cell', colorIndex: null },
    { label: 'a colored cell', colorIndex: 3 },
  ])('rejects a portalPair on $label without special', ({ colorIndex }) => {
    const portalPair = { x: 0, y: 1 };
    expect(isValidState(withCell(1, { colorIndex, special: 'portal', portalPair }))).toBe(true);
    expect(isValidState(withCell(1, { colorIndex, portalPair }))).toBe(false);
  });

  it.each(CELL_SPECIALS.filter((special) => special !== 'portal'))(
    "rejects a portalPair on a '%s' cell",
    (special) => {
      const cell = { colorIndex: null, special, portalPair: { x: 0, y: 1 } };
      expect(isValidState(withCell(1, cell))).toBe(false);
    },
  );
});

// positionWith(axis, 0) is (0, 0), which the in-bounds tests accept.
describe.each(['x', 'y'] as const)('isValidState: portalPair.%s (4.9, 4.21)', (axis) => {
  it.each(BAD_COORDINATES)('rejects $label', ({ value }) => {
    expect(isValidState(withPortalPair(positionWith(axis, value)))).toBe(false);
  });
});

describe('isValidState: critter type and direction (4.11)', () => {
  it.each(CRITTER_TYPES)('accepts type %s', (type) => {
    expect(isValidState(withCritter(critterWith({ type })))).toBe(true);
  });

  it.each([
    { label: "'Ghost' (wrong case)", value: 'Ghost' },
    { label: "'zombie'", value: 'zombie' },
    { label: "'bat ' (trailing space)", value: 'bat ' },
    { label: 'empty string', value: '' },
    { label: "'right' (a direction)", value: 'right' },
    { label: "'toString' (an Object.prototype name)", value: 'toString' },
    { label: "new String('ghost')", value: new String('ghost') },
    { label: 'null', value: null },
    { label: '0 (an index into the type list)', value: 0 },
  ])('rejects type $label', ({ value }) => {
    expect(isValidState(withCritter(critterWith({ type: value })))).toBe(false);
  });

  it.each(DIRECTIONS)('accepts direction %s', (direction) => {
    expect(isValidState(withCritter(critterWith({ direction })))).toBe(true);
  });

  it.each([
    { label: "'Up' (wrong case)", value: 'Up' },
    { label: "'north'", value: 'north' },
    { label: "' left' (leading space)", value: ' left' },
    { label: 'empty string', value: '' },
    { label: "'ghost' (a critter type)", value: 'ghost' },
    { label: "'toString' (an Object.prototype name)", value: 'toString' },
    { label: "new String('up')", value: new String('up') },
    { label: 'null', value: null },
    { label: '0 (an index into the direction list)', value: 0 },
  ])('rejects direction $label', ({ value }) => {
    expect(isValidState(withCritter(critterWith({ direction: value })))).toBe(false);
  });

  it('checks every critter in the list, not only the first', () => {
    const [first, second] = critterList(2);
    expect(isValidState(withState({ critters: [first, second], nextCritterId: 2 }))).toBe(true);
    const badSecond = { ...second, direction: 'north' };
    expect(isValidState(withState({ critters: [first, badSecond], nextCritterId: 2 }))).toBe(false);
  });
});

describe('isValidState: critter position (4.11)', () => {
  it.each(IN_BOUNDS_POSITIONS)('accepts ($x, $y)', (position) => {
    expect(isValidState(withCritter(critterWith({ position: { ...position } })))).toBe(true);
  });
});

describe.each(['x', 'y'] as const)('isValidState: critter position.%s (4.11, 4.21)', (axis) => {
  it.each(BAD_COORDINATES)('rejects $label', ({ value }) => {
    const critter = critterWith({ position: positionWith(axis, value) });
    expect(isValidState(withCritter(critter))).toBe(false);
  });
});

describe('isValidState: critter id (4.12, 4.21)', () => {
  /** The base State whose only critter has `id`, with the given nextCritterId. */
  function withCritterId(id: unknown, nextCritterId: number): Fields {
    return withState({ critters: [critterWith({ id })], nextCritterId });
  }

  it.each([
    { id: 0, nextCritterId: 1 },
    { id: 1, nextCritterId: 5 },
    { id: 4, nextCritterId: 5 },
    { id: Number.MAX_SAFE_INTEGER - 1, nextCritterId: Number.MAX_SAFE_INTEGER },
  ])('accepts id $id when nextCritterId is $nextCritterId', ({ id, nextCritterId }) => {
    expect(isValidState(withCritterId(id, nextCritterId))).toBe(true);
  });

  it.each([
    { id: 0, nextCritterId: 0 },
    { id: 1, nextCritterId: 1 },
    { id: 5, nextCritterId: 1 },
  ])('rejects id $id when nextCritterId is $nextCritterId', ({ id, nextCritterId }) => {
    // The same id with nextCritterId id + 1 is accepted, so only the id range rejects it.
    expect(isValidState(withCritterId(id, id + 1))).toBe(true);
    expect(isValidState(withCritterId(id, nextCritterId))).toBe(false);
  });

  it('rejects id Number.MAX_SAFE_INTEGER with the largest nextCritterId', () => {
    // Id Number.MAX_SAFE_INTEGER − 1 with the same nextCritterId is accepted above.
    const nextCritterId = Number.MAX_SAFE_INTEGER;
    expect(isValidState(withCritterId(Number.MAX_SAFE_INTEGER, nextCritterId))).toBe(false);
  });

  // With nextCritterId 5, each value would be in range if it counted as an integer. Id 1 with
  // nextCritterId 5 is accepted above.
  it.each([{ label: '-1', value: -1 }, { label: '-0', value: -0 }, ...notStrictIntegers(1)])(
    'rejects id $label',
    ({ value }) => {
      expect(isValidState(withCritterId(value, 5))).toBe(false);
    },
  );

  const allIds = Array.from({ length: MAX_CRITTERS }, (_, i) => i);

  it.each([
    { label: 'two critters with id 0', ids: [0, 0], unique: [0, 1] },
    { label: 'ids 3, 1, 3', ids: [3, 1, 3], unique: [3, 1, 4] },
    {
      label: `${MAX_CRITTERS} critters whose last id repeats the first`,
      ids: [...allIds.slice(0, -1), 0],
      unique: allIds,
    },
  ])('rejects $label', ({ ids, unique }) => {
    // `unique` differs from `ids` only in the repeated id.
    const nextCritterId = MAX_CRITTERS;
    expect(isValidState(withState({ critters: crittersWithIds(unique), nextCritterId }))).toBe(
      true,
    );
    expect(isValidState(withState({ critters: crittersWithIds(ids), nextCritterId }))).toBe(false);
  });

  it('rejects the same critter object listed twice', () => {
    const critter = baseCritter();
    const nextCritterId = 2;
    expect(
      isValidState(withState({ critters: [critter, { ...critter, id: 1 }], nextCritterId })),
    ).toBe(true);
    expect(isValidState(withState({ critters: [critter, critter], nextCritterId }))).toBe(false);
  });
});

describe.each(['slowBeatCounter', 'zigzagStep'] as const)(
  'isValidState: counters.%s (4.13, 4.21)',
  (key) => {
    // The other counter stays valid, so only `key` can reject the State.
    const counters = { slowBeatCounter: 2, zigzagStep: 1 };

    it.each([0, 1, Number.MAX_SAFE_INTEGER])('accepts %s', (value) => {
      expect(isValidState(withCounters({ ...counters, [key]: value }))).toBe(true);
    });

    it.each([
      { label: '-1', value: -1 },
      { label: '-0', value: -0 },
      {
        label: `${Number.MAX_SAFE_INTEGER + 1} (above Number.MAX_SAFE_INTEGER)`,
        value: Number.MAX_SAFE_INTEGER + 1,
      },
      {
        label: 'Number.MAX_VALUE (an integer above Number.MAX_SAFE_INTEGER)',
        value: Number.MAX_VALUE,
      },
      ...notStrictIntegers(1),
    ])('rejects $label', ({ value }) => {
      expect(isValidState(withCounters({ ...counters, [key]: value }))).toBe(false);
    });
  },
);

describe('isValidState: edge cases that are valid (4.19)', () => {
  it('accepts two critters on the same position', () => {
    const second = critterWith({ id: 1, type: 'ghost', direction: 'left' });
    expect(isValidState(withState({ critters: [baseCritter(), second], nextCritterId: 2 }))).toBe(
      true,
    );
  });

  it('accepts two critters that differ only in id', () => {
    const second = critterWith({ id: 1 });
    expect(isValidState(withState({ critters: [baseCritter(), second], nextCritterId: 2 }))).toBe(
      true,
    );
  });

  it(`accepts ${MAX_CRITTERS} critters on one cell with descending ids and gaps`, () => {
    // The 65-critter test above also accepts MAX_CRITTERS critters with ids 0 to 63.
    const critters = critterList(MAX_CRITTERS).map((critter, i) => ({
      ...critter,
      id: 2 * (MAX_CRITTERS - 1 - i),
      position: { x: 0, y: 0 },
    }));
    expect(isValidState(withState({ critters, nextCritterId: 2 * MAX_CRITTERS - 1 }))).toBe(true);
  });

  it('accepts an empty critters list', () => {
    expect(isValidState(withState({ critters: [] }))).toBe(true);
  });

  it.each([
    { label: 'with a gap', ids: [0, 7], nextCritterId: 8 },
    { label: 'in descending order', ids: [2, 1, 0], nextCritterId: 3 },
    { label: 'out of order with gaps', ids: [5, 2, 9], nextCritterId: 10 },
    { label: 'far below nextCritterId', ids: [0, 1], nextCritterId: 1000 },
  ])('accepts ids $label', ({ ids, nextCritterId }) => {
    expect(isValidState(withState({ critters: crittersWithIds(ids), nextCritterId }))).toBe(true);
  });

  it.each([
    { label: 'an empty cell', colorIndex: null },
    { label: 'a colored cell', colorIndex: 7 },
  ])('accepts a portal without portalPair on $label', ({ colorIndex }) => {
    expect(isValidState(withCell(1, { colorIndex, special: 'portal' }))).toBe(true);
  });

  it('accepts counters that are an empty object', () => {
    expect(isValidState(withCounters({}))).toBe(true);
  });
});

interface BuiltCase {
  readonly label: string;
  build(): unknown;
}

/** States where a known field leads back to an object that encloses it. */
const CYCLES_IN_KNOWN_FIELDS: ReadonlyArray<BuiltCase> = [
  {
    label: 'grid is the State itself',
    build: () => {
      const state = withState({});
      state.grid = state;
      return state;
    },
  },
  {
    label: 'a cell is the Grid that holds it',
    build: () => {
      const cells: unknown[] = baseCells();
      const grid = withFields(baseGrid(), { cells });
      cells[0] = grid;
      return withState({ grid });
    },
  },
  {
    label: 'cells holds the cells array',
    build: () => {
      const cells: unknown[] = baseCells();
      cells[2] = cells;
      return withGrid({ cells });
    },
  },
  {
    label: 'a portalPair is the Cell that holds it',
    build: () => {
      const cell: Fields = { colorIndex: null, special: 'portal' };
      cell.portalPair = cell;
      return withCell(1, cell);
    },
  },
  {
    label: 'portalPair.x is the portalPair',
    build: () => {
      const portalPair: Fields = { x: 0, y: 1 };
      portalPair.x = portalPair;
      return withPortalPair(portalPair);
    },
  },
  {
    label: 'a critter is the State itself',
    build: () => {
      const state = withState({});
      state.critters = [state];
      return state;
    },
  },
  {
    label: 'critters holds the critters array',
    build: () => {
      const critters: unknown[] = [baseCritter()];
      critters.push(critters);
      return withState({ critters, nextCritterId: 2 });
    },
  },
  {
    label: 'a critter position is the Critter',
    build: () => {
      const critter = critterWith({});
      critter.position = critter;
      return withCritter(critter);
    },
  },
  {
    label: 'counters is the Critter',
    build: () => {
      const critter = critterWith({});
      critter.counters = critter;
      return withCritter(critter);
    },
  },
];

describe('isValidState: circular references (4.20)', () => {
  it.each(CYCLES_IN_KNOWN_FIELDS)('returns false without throwing when $label', ({ build }) => {
    expectResult(build(), false);
  });

  it('returns false without throwing for a State with an extra key that points to itself', () => {
    const state = withState({});
    state.self = state;
    expectResult(state, false);
  });

  it('returns false without throwing for a Grid with an extra key that points to the State', () => {
    const grid = withFields(baseGrid(), {});
    const state = withState({ grid });
    grid.state = state;
    expectResult(state, false);
  });

  it.each(NESTED_KINDS)(
    'returns false without throwing for a $name with an extra key that points to the State',
    (kind) => {
      const obj = kind.make();
      const state = kind.place(obj);
      expect(isValidState(state)).toBe(true);
      obj.state = state;
      expectResult(state, false);
    },
  );

  it('returns false without throwing for a cycle through several foreign objects', () => {
    const state = withState({});
    state.extra = { list: [{ back: state }] };
    expectResult(state, false);
  });

  it('accepts a valid State that uses the same objects in several places', () => {
    // Shared references without a cycle are still a valid State.
    const cell = { colorIndex: 5 };
    const position = { x: 0, y: 1 };
    const counters = {};
    const critters = [
      { id: 0, type: 'ghost', position, direction: 'up', counters },
      { id: 1, type: 'bat', position, direction: 'down', counters },
    ];
    const grid = withFields(baseGrid(), { cells: [cell, cell, cell, cell] });
    expectResult(withState({ grid, critters, nextCritterId: 2 }), true);
  });
});

describe('isValidState: bigint and symbol values (4.20)', () => {
  it.each([
    { label: 'version 1n', value: withState({ version: 1n }) },
    { label: 'tempo as a symbol', value: withState({ tempo: Symbol('tempo') }) },
    { label: 'grid.width 2n', value: withGrid({ width: 2n }) },
    { label: 'a cell as a symbol', value: withCell(0, Symbol('cell')) },
    { label: 'colorIndex 3n', value: withCell(3, { colorIndex: 3n }) },
    { label: 'colorIndex as a symbol', value: withCell(3, { colorIndex: Symbol('3') }) },
    {
      label: 'special as a symbol',
      value: withCell(1, { colorIndex: null, special: Symbol('portal') }),
    },
    { label: 'portalPair as a symbol', value: withPortalPair(Symbol('pair')) },
    { label: 'portalPair.y 1n', value: withPortalPair({ x: 0, y: 1n }) },
    { label: 'a critter as bigint 0n', value: withCritter(0n) },
    { label: 'critter id 0n', value: withCritter(critterWith({ id: 0n })) },
    { label: 'critter type as a symbol', value: withCritter(critterWith({ type: Symbol('bat') })) },
    {
      label: 'critter direction as a symbol',
      value: withCritter(critterWith({ direction: Symbol('up') })),
    },
    {
      label: 'critter position.x 1n',
      value: withCritter(critterWith({ position: { x: 1n, y: 0 } })),
    },
    { label: 'counters as a symbol', value: withCounters(Symbol('counters')) },
    { label: 'counters.slowBeatCounter 0n', value: withCounters({ slowBeatCounter: 0n }) },
    { label: 'counters.zigzagStep as a symbol', value: withCounters({ zigzagStep: Symbol('1') }) },
    { label: 'nextCritterId 1n', value: withState({ nextCritterId: 1n }) },
  ])('returns false without throwing for $label', ({ value }) => {
    expectResult(value, false);
  });
});
