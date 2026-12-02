import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  COLOR_COUNT,
  GRID_MIN_SIZE,
  cellAt,
  isInBounds,
  isValidState,
  withCell,
} from '../../../src/core/model/index';
import type { Cell, CellSpecial, Grid, Position, State } from '../../../src/core/model/index';
import { cellArb, colorIndexArb, gridArb, positionArb, stateArb } from './arbitraries';

/**
 * Any number a caller might pass as a coordinate along an axis of length `size`: integers from
 * -1 to `size` (just inside and just outside both edges), negative integers, doubles near the
 * grid and anywhere, and the constants -0, NaN, Infinity, and -Infinity. The integer range has
 * the most weight, so both coordinates land inside the grid in a good share of runs.
 */
function anyCoordinateArb(size: number): fc.Arbitrary<number> {
  return fc.oneof(
    { arbitrary: fc.integer({ min: -1, max: size }), weight: 5 },
    { arbitrary: fc.integer({ max: -1 }), weight: 1 },
    { arbitrary: fc.double({ min: -1, max: size + 1, noNaN: true }), weight: 1 },
    { arbitrary: fc.double(), weight: 1 },
    { arbitrary: fc.constantFrom(-0, NaN, Infinity, -Infinity), weight: 1 },
  );
}

/** A grid from gridArb() and an (x, y) from anyCoordinateArb for that grid's dimensions. */
function gridWithCoordinatesArb(): fc.Arbitrary<{ grid: Grid; x: number; y: number }> {
  return gridArb().chain((grid) =>
    fc
      .tuple(anyCoordinateArb(grid.width), anyCoordinateArb(grid.height))
      .map(([x, y]) => ({ grid, x, y })),
  );
}

/** A grid from gridArb() and an (x, y) with integer coordinates inside it. */
function gridWithInBoundsCoordinatesArb(): fc.Arbitrary<{ grid: Grid; x: number; y: number }> {
  return gridArb().chain((grid) =>
    fc
      .tuple(
        fc.integer({ min: 0, max: grid.width - 1 }),
        fc.integer({ min: 0, max: grid.height - 1 }),
      )
      .map(([x, y]) => ({ grid, x, y })),
  );
}

/** Freezes `value` and every object and array reachable from it. Grids have no cycles. */
function deepFreeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null) {
    for (const key of Reflect.ownKeys(value)) {
      deepFreeze((value as Record<PropertyKey, unknown>)[key]);
    }
    Object.freeze(value);
  }
  return value;
}

/**
 * Oracle for In_Bounds along one axis: true when `v === i` for some i in 0..size - 1. It uses
 * only `===`, so it shares no code with isInBounds. NaN equals nothing, fractions and
 * infinities equal no integer, -0 === 0 matches index 0, and a value that is not a number
 * equals no index.
 */
function isIndexAlong(v: unknown, size: number): boolean {
  for (let i = 0; i < size; i += 1) {
    if (v === i) {
      return true;
    }
  }
  return false;
}

/** Turns -0 into 0 and leaves every other number as it is. */
function withoutNegativeZero(v: number): number {
  return v === 0 ? 0 : v;
}

/** Input for a withCell call that must succeed: a State, a position in its grid, and a Cell. */
interface StateWithCellEdit {
  /** A Valid_State from stateArb. */
  readonly state: State;
  /** Integer coordinates inside `state.grid`, from positionArb. */
  readonly x: number;
  readonly y: number;
  /** A Cell that is valid for `state.grid`. */
  readonly cell: Cell;
  /** 'copy' when `cell` is a deep copy of the cell already at (x, y), 'drawn' otherwise. */
  readonly source: 'drawn' | 'copy';
}

/**
 * A Cell that is valid for `grid`, one of:
 * - a cellArb cell with stretch fields allowed (about 1 in 10 of them has a special),
 * - a cellArb cell without stretch fields,
 * - a 'portal' cell with a portalPair inside the grid, so a portalPair to copy comes up often.
 */
function validCellArb(grid: Grid): fc.Arbitrary<Cell> {
  const portalCell = fc
    .tuple(fc.option(colorIndexArb(), { nil: null }), positionArb(grid))
    .map(([colorIndex, portalPair]): Cell => ({ colorIndex, special: 'portal', portalPair }));
  return fc.oneof(
    { arbitrary: cellArb(grid.width, grid.height), weight: 2 },
    { arbitrary: cellArb(grid.width, grid.height, { stretchFields: false }), weight: 1 },
    { arbitrary: portalCell, weight: 1 },
  );
}

/**
 * Valid arguments for withCell, taken from a Valid_State. The State comes from stateArb, with
 * grids 1 cell wide or 1 cell high mixed in, and (x, y) from positionArb, which favors edges.
 * The replacement cell is one of:
 * - a cell from validCellArb,
 * - a deep copy of the cell already at (x, y), Deep_Equal to it but a different object.
 */
function stateWithCellEditArb(): fc.Arbitrary<StateWithCellEdit> {
  const states = fc.oneof(
    { arbitrary: stateArb(), weight: 4 },
    { arbitrary: stateArb({ width: GRID_MIN_SIZE }), weight: 1 },
    { arbitrary: stateArb({ height: GRID_MIN_SIZE }), weight: 1 },
  );
  return states.chain((state) => {
    const { grid } = state;
    return positionArb(grid).chain(({ x, y }) => {
      const old = cellAt(grid, x, y);
      if (old === undefined) {
        throw new Error(`positionArb gave (${x}, ${y}), outside the grid`);
      }
      const drawn = validCellArb(grid);
      return fc.oneof(
        {
          arbitrary: drawn.map((cell): StateWithCellEdit => ({
            state,
            x,
            y,
            cell,
            source: 'drawn',
          })),
          weight: 4,
        },
        {
          arbitrary: fc.constant(old).map((cell): StateWithCellEdit => ({
            state,
            x,
            y,
            cell: structuredClone(cell),
            source: 'copy',
          })),
          weight: 1,
        },
      );
    });
  });
}

/** One withCell call: the position to write and the cell to write there. */
interface CellEdit {
  readonly x: number;
  readonly y: number;
  readonly cell: Cell;
}

/** A Valid_State and 1 to 8 edits to apply to its grid in order, the way a painter would. */
interface StateWithCellEditChain {
  readonly state: State;
  readonly edits: readonly CellEdit[];
}

/**
 * A chain of 1 to 8 valid withCell edits on one Valid_State. The State and the first edit come
 * from stateWithCellEditArb. Each later edit goes back to the first edit's position about half
 * the time and otherwise takes a position from positionArb, which favors edges, so one position
 * is often edited more than once. Later cells come from cellArb, with and without stretch fields.
 */
function stateWithCellEditChainArb(): fc.Arbitrary<StateWithCellEditChain> {
  return stateWithCellEditArb().chain(({ state, x, y, cell }) => {
    const { grid } = state;
    const position = fc.oneof(fc.constant<Position>({ x, y }), positionArb(grid));
    const laterCell = fc.oneof(
      cellArb(grid.width, grid.height),
      cellArb(grid.width, grid.height, { stretchFields: false }),
    );
    const laterEdit = fc
      .tuple(position, laterCell)
      .map(([p, c]): CellEdit => ({ x: p.x, y: p.y, cell: c }));
    return fc
      .array(laterEdit, { maxLength: 7 })
      .map((later): StateWithCellEditChain => ({ state, edits: [{ x, y, cell }, ...later] }));
  });
}

/** Coordinates for a withCell call. They may be any value, as a JavaScript caller could pass. */
interface Coordinates {
  readonly x: unknown;
  readonly y: unknown;
}

/**
 * Coordinates that are not numbers: a symbol, which throws a TypeError when put in a template
 * string, bigints, a numeric string, null, and undefined. None of them is In_Bounds. They are
 * never passed to structuredClone, which throws on a symbol.
 */
const NON_NUMBER_COORDINATES: readonly unknown[] = [
  Symbol('coordinate'),
  0n,
  1n,
  '0',
  null,
  undefined,
];

/** A coordinate from anyCoordinateArb(size), or now and then one from NON_NUMBER_COORDINATES. */
function looseCoordinateArb(size: number): fc.Arbitrary<unknown> {
  return fc.oneof(
    { arbitrary: anyCoordinateArb(size), weight: 8 },
    { arbitrary: fc.constantFrom(...NON_NUMBER_COORDINATES), weight: 1 },
  );
}

/**
 * Coordinates that are not In_Bounds for `grid` by the isIndexAlong oracle: off the grid on one
 * axis or both, fractions, NaN, ±Infinity, or values that are not numbers. A -0 on one axis
 * still comes up, paired with a bad value on the other.
 */
function outOfBoundsCoordinatesArb(grid: Grid): fc.Arbitrary<Coordinates> {
  return fc
    .tuple(looseCoordinateArb(grid.width), looseCoordinateArb(grid.height))
    .filter(([x, y]) => !(isIndexAlong(x, grid.width) && isIndexAlong(y, grid.height)))
    .map(([x, y]): Coordinates => ({ x, y }));
}

/** Integer coordinates inside `grid` from positionArb, where a 0 is sometimes passed as -0. */
function inBoundsCoordinatesArb(grid: Grid): fc.Arbitrary<Coordinates> {
  return fc
    .tuple(positionArb(grid), fc.boolean(), fc.boolean())
    .map(([{ x, y }, negativeX, negativeY]): Coordinates => ({
      x: negativeX && x === 0 ? -0 : x,
      y: negativeY && y === 0 ? -0 : y,
    }));
}

/** The Cell rules invalidCellArb breaks, one label per kind of invalid cell. */
const INVALID_CELL_RULES = [
  'bad colorIndex',
  'missing colorIndex',
  'bad special',
  'portalPair without portal',
  'bad portalPair',
  'extra key',
  'undefined optional field',
  'not an object',
] as const;

type InvalidCellRule = (typeof INVALID_CELL_RULES)[number];

/** A value that is not a valid Cell, and the rule it breaks. */
interface InvalidCell {
  readonly rule: InvalidCellRule;
  readonly cell: unknown;
}

/**
 * A value that is not a valid Cell for `grid`. Most are a cell from validCellArb with one rule
 * that isValidState applies to cells broken (Requirement 4 criteria 3, 7, 8, 9, 18, 21):
 * - colorIndex set to COLOR_COUNT, -1, -0, a fraction, NaN, a numeric string, or undefined,
 * - colorIndex removed,
 * - special set to a name that is not an exact CellSpecial ('Portal', 'lava', '') or to null,
 * - a portalPair inside the grid on a cell whose special is missing or not 'portal',
 * - a 'portal' cell whose portalPair has one coordinate just off the grid, -1, -0, or a fraction,
 * - an extra key,
 * - special or portalPair set to undefined.
 * The rest are not objects: null, undefined, a number, a string, a boolean, or an array.
 * Every object is built for its run, so no two runs share one.
 */
function invalidCellArb(grid: Grid): fc.Arbitrary<InvalidCell> {
  const { width, height } = grid;
  return validCellArb(grid).chain((valid) => {
    const { colorIndex } = valid;
    const withoutColorIndex = (): Record<string, unknown> => {
      const copy: Record<string, unknown> = { ...valid };
      delete copy.colorIndex;
      return copy;
    };
    return fc.oneof(
      fc
        .constantFrom<unknown>(COLOR_COUNT, -1, -0, 0.5, NaN, '1', undefined)
        .map((c): InvalidCell => ({ rule: 'bad colorIndex', cell: { ...valid, colorIndex: c } })),
      fc
        .constant(null)
        .map((): InvalidCell => ({ rule: 'missing colorIndex', cell: withoutColorIndex() })),
      fc
        .constantFrom<unknown>('Portal', 'lava', '', null)
        .map((special): InvalidCell => ({ rule: 'bad special', cell: { ...valid, special } })),
      fc
        .tuple(
          fc.constantFrom<CellSpecial | undefined>(undefined, 'tombstone', 'web', 'candle'),
          positionArb(grid),
        )
        .map(([special, portalPair]): InvalidCell => ({
          rule: 'portalPair without portal',
          cell:
            special === undefined
              ? { colorIndex, portalPair }
              : { colorIndex, special, portalPair },
        })),
      fc
        .tuple(
          positionArb(grid),
          fc.boolean(),
          fc.constantFrom<number | 'size'>('size', -1, -0, 0.5),
        )
        .map(([pair, onX, bad]): InvalidCell => {
          const value = bad === 'size' ? (onX ? width : height) : bad;
          const portalPair = onX ? { x: value, y: pair.y } : { x: pair.x, y: value };
          return { rule: 'bad portalPair', cell: { colorIndex, special: 'portal', portalPair } };
        }),
      fc
        .constantFrom('extra', 'color', 'Special', 'portalpair')
        .map((key): InvalidCell => ({ rule: 'extra key', cell: { ...valid, [key]: 0 } })),
      fc.constantFrom('special', 'portalPair').map((key): InvalidCell => ({
        rule: 'undefined optional field',
        cell: { ...valid, [key]: undefined },
      })),
      fc
        .oneof(
          fc.constantFrom<unknown>(null, undefined, 3, 'cell', true),
          fc.constant(null).map(() => [colorIndex]),
        )
        .map((cell): InvalidCell => ({ rule: 'not an object', cell })),
    );
  });
}

/** Which withCell arguments break a rule. */
type BadArguments = 'coordinates' | 'cell' | 'both';

/** Arguments for a withCell call that must throw a RangeError, built for a Valid_State's grid. */
interface InvalidWithCellCall {
  readonly state: State;
  readonly x: unknown;
  readonly y: unknown;
  readonly cell: unknown;
  readonly bad: BadArguments;
  /** The rule `cell` breaks, or undefined when `cell` is a valid Cell for the grid. */
  readonly cellRule: InvalidCellRule | undefined;
}

/**
 * withCell arguments that must throw, in three equal shares: coordinates that are not In_Bounds
 * with a valid cell, In_Bounds coordinates (0 sometimes as -0) with an invalid cell, and both
 * bad. The State comes from stateArb.
 */
function invalidWithCellCallArb(): fc.Arbitrary<InvalidWithCellCall> {
  return stateArb().chain((state) => {
    const { grid } = state;
    return fc.oneof(
      fc
        .tuple(outOfBoundsCoordinatesArb(grid), validCellArb(grid))
        .map(([{ x, y }, cell]): InvalidWithCellCall => ({
          state,
          x,
          y,
          cell,
          bad: 'coordinates',
          cellRule: undefined,
        })),
      fc
        .tuple(inBoundsCoordinatesArb(grid), invalidCellArb(grid))
        .map(([{ x, y }, { rule, cell }]): InvalidWithCellCall => ({
          state,
          x,
          y,
          cell,
          bad: 'cell',
          cellRule: rule,
        })),
      fc
        .tuple(outOfBoundsCoordinatesArb(grid), invalidCellArb(grid))
        .map(([{ x, y }, { rule, cell }]): InvalidWithCellCall => ({
          state,
          x,
          y,
          cell,
          bad: 'both',
          cellRule: rule,
        })),
    );
  });
}

/** One withCell call for Property 19: the arguments and whether they are all valid. */
interface WithCellCall {
  readonly grid: Grid;
  readonly x: unknown;
  readonly y: unknown;
  readonly cell: unknown;
  readonly valid: boolean;
}

/** Runs `call` and returns what it throws, or undefined when it returns. */
function thrownBy(call: () => unknown): unknown {
  try {
    call();
  } catch (error) {
    return error;
  }
  return undefined;
}

/** How a number is written in a message: -0 as '-0', anything else as String writes it. */
function numberText(v: number): string {
  return Object.is(v, -0) ? '-0' : String(v);
}

describe('grid properties', () => {
  // **Validates: Requirements 2.4, 2.5**
  it('Feature: core-model, Property 2: cellAt sepadan dengan isInBounds', () => {
    fc.assert(
      fc.property(gridWithCoordinatesArb(), ({ grid, x, y }) => {
        // Both calls run unguarded, so a throw for any coordinate fails the property.
        const inBounds = isInBounds(grid, x, y);
        const cell = cellAt(grid, x, y);

        expect(inBounds).toBe(isIndexAlong(x, grid.width) && isIndexAlong(y, grid.height));

        if (inBounds) {
          const index = withoutNegativeZero(y) * grid.width + withoutNegativeZero(x);
          expect(cell).toBeDefined();
          expect(cell).toBe(grid.cells[index]);
        } else {
          expect(cell).toBeUndefined();
        }
      }),
      { numRuns: 200 },
    );
  });

  // **Validates: Requirements 2.7**
  it('Feature: core-model, Property 3: Setiap cell terbaca lewat tepat satu posisi In_Bounds', () => {
    fc.assert(
      fc.property(gridArb(), (grid) => {
        const { width, height } = grid;

        // Index i is read at (i mod width, ⌊i / width⌋), as the same object as cells[i].
        for (let i = 0; i < width * height; i += 1) {
          expect(cellAt(grid, i % width, Math.floor(i / width))).toBe(grid.cells[i]);
        }

        // toBe can only tell cells[i] from cells[j] when they are different objects. cellArb
        // builds a new object for every cell, but a shallow copy of each cell makes that certain,
        // so the lookup by identity below finds exactly one index per cell.
        const distinct: Grid = { width, height, cells: grid.cells.map((cell) => ({ ...cell })) };
        const indexOf = new Map(distinct.cells.map((cell, i) => [cell, i] as const));

        // Every In_Bounds position reads its own cell, and the width × height positions read
        // width × height different cells, so each cell is read through exactly one position.
        const seen = new Set<number | undefined>();
        for (let y = 0; y < height; y += 1) {
          for (let x = 0; x < width; x += 1) {
            const cell = cellAt(distinct, x, y);
            const index = cell === undefined ? undefined : indexOf.get(cell);
            expect(index).toBe(y * width + x);
            seen.add(index);
          }
        }
        expect(seen.size).toBe(width * height);
      }),
      { numRuns: 200 },
    );
  });

  // **Validates: Requirements 10.3**
  it('Feature: core-model, Property 19: Semua fungsi inti tidak mengubah argumennya (bagian grid: cellAt dan isInBounds, koordinat di dalam dan di luar grid)', () => {
    // gridWithCoordinatesArb mixes in- and out-of-bounds coordinates. The in-bounds-only source
    // makes sure cellAt also runs on the path that reads and returns a cell.
    const cases = fc.oneof(gridWithCoordinatesArb(), gridWithInBoundsCoordinatesArb());
    let inBoundsRuns = 0;
    let outOfBoundsRuns = 0;

    fc.assert(
      fc.property(cases, ({ grid, x, y }) => {
        if (isIndexAlong(x, grid.width) && isIndexAlong(y, grid.height)) {
          inBoundsRuns += 1;
        } else {
          outOfBoundsRuns += 1;
        }

        const before = structuredClone(grid);
        isInBounds(grid, x, y);
        expect(grid).toStrictEqual(before);
        cellAt(grid, x, y);
        expect(grid).toStrictEqual(before);

        // Second check: any write to a frozen object throws a TypeError in strict mode, which
        // all ES modules use, so a write that toStrictEqual cannot see still fails here.
        const frozen = deepFreeze(structuredClone(grid));
        isInBounds(frozen, x, y);
        cellAt(frozen, x, y);
      }),
      { numRuns: 200 },
    );

    expect(inBoundsRuns).toBeGreaterThan(0);
    expect(outOfBoundsRuns).toBeGreaterThan(0);
  });

  // **Validates: Requirements 13.2, 13.3, 13.4, 13.8, 13.10**
  it('Feature: core-model, Property 28: withCell menjaga State tetap valid dan hanya mengubah satu cell', () => {
    let withStretchFieldsRuns = 0;
    let withoutStretchFieldsRuns = 0;
    let withPortalPairRuns = 0;
    let copyRuns = 0;
    let thinGridRuns = 0;

    fc.assert(
      fc.property(stateWithCellEditArb(), ({ state, x, y, cell, source }) => {
        const { grid } = state;
        if (Object.hasOwn(cell, 'special')) {
          withStretchFieldsRuns += 1;
        } else {
          withoutStretchFieldsRuns += 1;
        }
        if (Object.hasOwn(cell, 'portalPair')) {
          withPortalPairRuns += 1;
        }
        if (source === 'copy') {
          copyRuns += 1;
        }
        if (grid.width === 1 || grid.height === 1) {
          thinGridRuns += 1;
        }

        // Runs unguarded, so a throw for valid arguments fails the property.
        const result = withCell(grid, x, y, cell);

        // A new Grid and a new cells array, with the same dimensions (13.2).
        expect(result).not.toBe(grid);
        expect(result.cells).not.toBe(grid.cells);
        expect(result.width).toBe(grid.width);
        expect(result.height).toBe(grid.height);

        // The State with the new Grid is still valid (13.8).
        expect(isValidState({ ...state, grid: result })).toBe(true);

        // The cell at (x, y) is a fresh copy of `cell`. toStrictEqual also fails when a field
        // is missing, extra, or set to undefined, so no optional field is added (13.3).
        const placed = cellAt(result, x, y);
        expect(placed).toStrictEqual(cell);
        expect(placed).not.toBe(cell);
        if (cell.portalPair !== undefined) {
          expect(placed?.portalPair).not.toBe(cell.portalPair);
        }

        // Only (x, y) reads a different object than before; every other position reads the
        // same object as in the input grid (13.4). Even a Deep_Equal copy of the old cell
        // must land as a new object at (x, y).
        const changed: Position[] = [];
        for (let y2 = 0; y2 < grid.height; y2 += 1) {
          for (let x2 = 0; x2 < grid.width; x2 += 1) {
            if (cellAt(result, x2, y2) !== cellAt(grid, x2, y2)) {
              changed.push({ x: x2, y: y2 });
            }
          }
        }
        expect(changed).toStrictEqual([{ x, y }]);

        // The result depends only on the argument values: deep copies of the arguments give a
        // Deep_Equal Grid (13.10).
        expect(withCell(structuredClone(grid), x, y, structuredClone(cell))).toStrictEqual(result);
      }),
      { numRuns: 200 },
    );

    // Replacement cells with and without stretch fields (including portalPairs), Deep_Equal
    // copies of the old cell, and grids 1 cell wide or high must all have come up.
    expect(withStretchFieldsRuns).toBeGreaterThan(0);
    expect(withoutStretchFieldsRuns).toBeGreaterThan(0);
    expect(withPortalPairRuns).toBeGreaterThan(0);
    expect(copyRuns).toBeGreaterThan(0);
    expect(thinGridRuns).toBeGreaterThan(0);
  });

  // **Validates: Requirements 13.9**
  it('Feature: core-model, Property 29: withCell round-trip undo', () => {
    let drawnRuns = 0;
    let copyRuns = 0;

    fc.assert(
      fc.property(stateWithCellEditArb(), ({ state, x, y, cell, source }) => {
        const { grid } = state;
        if (source === 'copy') {
          copyRuns += 1;
        } else {
          drawnRuns += 1;
        }

        // The copy taken before the calls keeps a withCell that wrote into `grid` from passing
        // by comparing `grid` with itself.
        const before = structuredClone(grid);
        const old = cellAt(grid, x, y);
        if (old === undefined) {
          throw new Error(`positionArb gave (${x}, ${y}), outside the grid`);
        }

        // Both calls run unguarded, so a throw for valid arguments fails the property.
        const undone = withCell(withCell(grid, x, y, cell), x, y, old);
        expect(undone).toStrictEqual(grid);
        expect(undone).toStrictEqual(before);
      }),
      { numRuns: 200 },
    );

    // Drawn cells, which usually differ from the old one, and Deep_Equal copies of the old cell
    // must both have come up.
    expect(drawnRuns).toBeGreaterThan(0);
    expect(copyRuns).toBeGreaterThan(0);
  });

  // **Validates: Requirements 13.9**
  it('Feature: core-model, Property 29: withCell round-trip undo (rantai 1 sampai 8 edit, posisi boleh berulang, di-undo dari edit terakhir seperti tumpukan undo)', () => {
    let repeatedPositionRuns = 0;

    fc.assert(
      fc.property(stateWithCellEditChainArb(), ({ state, edits }) => {
        const { grid: original } = state;
        const indexes = new Set(edits.map(({ x, y }) => y * original.width + x));
        if (indexes.size < edits.length) {
          repeatedPositionRuns += 1;
        }

        // Apply the edits in order. Each edit pushes the cell it replaces, read from the grid at
        // that point, and a deep copy of the grid before the edit onto an undo stack.
        const undoStack: { readonly undo: CellEdit; readonly gridBefore: Grid }[] = [];
        let grid = original;
        for (const { x, y, cell } of edits) {
          const old = cellAt(grid, x, y);
          if (old === undefined) {
            throw new Error(`positionArb gave (${x}, ${y}), outside the grid`);
          }
          undoStack.push({ undo: { x, y, cell: old }, gridBefore: structuredClone(grid) });
          grid = withCell(grid, x, y, cell);
        }

        // Undo from the last edit to the first. Each undo gives back the grid as it was before
        // that edit, so the last one gives back the original grid.
        for (let entry = undoStack.pop(); entry !== undefined; entry = undoStack.pop()) {
          grid = withCell(grid, entry.undo.x, entry.undo.y, entry.undo.cell);
          expect(grid).toStrictEqual(entry.gridBefore);
        }
        expect(grid).toStrictEqual(original);
      }),
      { numRuns: 200 },
    );

    // Chains that edit the same position more than once must have come up.
    expect(repeatedPositionRuns).toBeGreaterThan(0);
  });

  // **Validates: Requirements 13.5, 13.6, 13.7**
  it('Feature: core-model, Property 30: Masukan withCell yang tidak valid melempar RangeError tanpa mengubah masukan', () => {
    const runs: Record<BadArguments, number> = { coordinates: 0, cell: 0, both: 0 };
    let nonNumberCoordinateRuns = 0;
    const rulesSeen = new Set<InvalidCellRule>();

    fc.assert(
      fc.property(invalidWithCellCallArb(), ({ state, x, y, cell, bad, cellRule }) => {
        const { grid } = state;
        runs[bad] += 1;
        if (typeof x !== 'number' || typeof y !== 'number') {
          nonNumberCoordinateRuns += 1;
        }
        if (cellRule !== undefined) {
          rulesSeen.add(cellRule);
        }

        // A cell is invalid when isValidState rejects a State that holds it (13.7). This checks
        // the generators: the invalid cells really are invalid, and the valid ones are valid.
        const cells = grid.cells.map((c, i): unknown => (i === 0 ? cell : c));
        expect(isValidState({ ...state, grid: { ...grid, cells } })).toBe(bad === 'coordinates');

        // Copies of grid and cell only. The coordinates are not copied, since structuredClone
        // throws on a symbol.
        const gridBefore = structuredClone(grid);
        const cellBefore: unknown = structuredClone(cell);

        // Casting through unknown passes values the types forbid, as a JavaScript caller could.
        const thrown = thrownBy(() => withCell(grid, x as number, y as number, cell as Cell));

        // A RangeError, not a TypeError from building the message, and no Grid returned.
        expect(thrown).toBeInstanceOf(RangeError);
        const { message } = thrown as RangeError;
        if (bad === 'cell') {
          // -0 counts as 0, so In_Bounds coordinates with -0 get as far as the cell check.
          expect(message).toMatch(/^withCell: cell /);
        } else {
          // Coordinates are checked first, so a bad cell does not change the message, which
          // names the coordinates (13.6).
          expect(message).toMatch(/^withCell: x and y /);
          if (typeof x === 'number') {
            expect(message).toContain(`x = ${numberText(x)}`);
          }
          if (typeof y === 'number') {
            expect(message).toContain(`y = ${numberText(y)}`);
          }
        }

        // Neither input changed on the throwing path (13.5).
        expect(grid).toStrictEqual(gridBefore);
        expect(cell).toStrictEqual(cellBefore);
      }),
      { numRuns: 200 },
    );

    // Bad coordinates, bad cells, and both at once must have come up, as well as coordinates
    // that are not numbers and every kind of invalid cell.
    expect(runs.coordinates).toBeGreaterThan(0);
    expect(runs.cell).toBeGreaterThan(0);
    expect(runs.both).toBeGreaterThan(0);
    expect(nonNumberCoordinateRuns).toBeGreaterThan(0);
    expect([...rulesSeen].sort()).toStrictEqual([...INVALID_CELL_RULES].sort());
  });

  // **Validates: Requirements 13.6**
  it('Feature: core-model, Property 30: Masukan withCell yang tidak valid melempar RangeError tanpa mengubah masukan (bagian -0 In_Bounds tidak melempar)', () => {
    const cases = stateArb().chain(({ grid }) =>
      fc.record({
        grid: fc.constant(grid),
        position: positionArb(grid),
        negative: fc.constantFrom<'x' | 'y' | 'both'>('x', 'y', 'both'),
        cell: validCellArb(grid),
      }),
    );

    fc.assert(
      fc.property(cases, ({ grid, position, negative, cell }) => {
        // -0 on one axis or both; the other axis keeps its value from positionArb.
        const x = negative === 'y' ? position.x : -0;
        const y = negative === 'x' ? position.y : -0;
        const x0 = withoutNegativeZero(x);
        const y0 = withoutNegativeZero(y);

        // Runs unguarded, so a throw for In_Bounds coordinates with -0 fails the property.
        const result = withCell(grid, x, y, cell);

        // -0 counts as 0: the result is the one for 0, with `cell` written at the index for 0.
        expect(result).toStrictEqual(withCell(grid, x0, y0, cell));
        expect(result.cells[y0 * grid.width + x0]).toStrictEqual(cell);
      }),
      { numRuns: 200 },
    );
  });

  // **Validates: Requirements 13.5, 10.3**
  it('Feature: core-model, Property 19: Semua fungsi inti tidak mengubah argumennya (bagian withCell)', () => {
    const cases = fc.oneof(
      stateWithCellEditArb().map(({ state, x, y, cell }): WithCellCall => ({
        grid: state.grid,
        x,
        y,
        cell,
        valid: true,
      })),
      invalidWithCellCallArb().map(({ state, x, y, cell }): WithCellCall => ({
        grid: state.grid,
        x,
        y,
        cell,
        valid: false,
      })),
    );
    let validRuns = 0;
    let invalidRuns = 0;

    fc.assert(
      fc.property(cases, ({ grid, x, y, cell, valid }) => {
        // Casting through unknown passes values the types forbid, as a JavaScript caller could.
        const call = (g: Grid, c: unknown): Grid =>
          withCell(g, x as number, y as number, c as Cell);

        // Copies of grid and cell only. The coordinates are not copied, since structuredClone
        // throws on a symbol.
        const gridBefore = structuredClone(grid);
        const cellBefore: unknown = structuredClone(cell);

        // Second check: any write to a frozen object throws a TypeError in strict mode, which
        // all ES modules use, so a write that toStrictEqual cannot see still fails here.
        const frozenGrid = deepFreeze(structuredClone(grid));
        const frozenCell = deepFreeze(structuredClone(cell));

        if (valid) {
          validRuns += 1;
          // Both calls run unguarded, so any throw fails the property. Frozen inputs give the
          // same Grid as the unfrozen ones.
          const result = call(grid, cell);
          expect(call(frozenGrid, frozenCell)).toStrictEqual(result);
        } else {
          invalidRuns += 1;
          expect(thrownBy(() => call(grid, cell))).toBeInstanceOf(RangeError);
          expect(thrownBy(() => call(frozenGrid, frozenCell))).toBeInstanceOf(RangeError);
        }

        // Neither input changed, on success or on throw.
        expect(grid).toStrictEqual(gridBefore);
        expect(cell).toStrictEqual(cellBefore);
      }),
      { numRuns: 200 },
    );

    // Calls that succeed and calls that throw must both have come up.
    expect(validRuns).toBeGreaterThan(0);
    expect(invalidRuns).toBeGreaterThan(0);
  });
});
