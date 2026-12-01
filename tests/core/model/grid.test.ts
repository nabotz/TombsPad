import { describe, expect, expectTypeOf, it } from 'vitest';
import {
  cellAt,
  createInitialState,
  isInBounds,
  isValidState,
  withCell,
} from '../../../src/core/model/index';
import type { Cell, Grid, State } from '../../../src/core/model/index';

const WIDTH = 3;
const HEIGHT = 2;

// A 3×2 grid stored row by row (index = y * width + x). Each cell is a separate object with
// its own colorIndex, so reading the wrong index or returning a copy fails the `toBe` checks.
const cells: ReadonlyArray<Cell> = [
  { colorIndex: 0 }, // (0, 0) index 0
  { colorIndex: 1 }, // (1, 0) index 1
  { colorIndex: 2 }, // (2, 0) index width - 1
  { colorIndex: 3 }, // (0, 1) index width
  { colorIndex: 4 }, // (1, 1) index 4
  { colorIndex: 5 }, // (2, 1) index width * height - 1
];
const grid: Grid = { width: WIDTH, height: HEIGHT, cells };

describe('grid exports', () => {
  it('exports cellAt and isInBounds with the spec signatures', () => {
    expectTypeOf(cellAt).toEqualTypeOf<(grid: Grid, x: number, y: number) => Cell | undefined>();
    expectTypeOf(isInBounds).toEqualTypeOf<(grid: Grid, x: number, y: number) => boolean>();
  });
});

describe('cellAt row-major order', () => {
  it.each([
    { label: '0', index: 0, x: 0, y: 0 },
    { label: 'width - 1', index: WIDTH - 1, x: WIDTH - 1, y: 0 },
    { label: 'width', index: WIDTH, x: 0, y: 1 },
    { label: 'width * height - 1', index: WIDTH * HEIGHT - 1, x: WIDTH - 1, y: HEIGHT - 1 },
  ])('index $label holds cell ($x, $y), returned as the same object', ({ index, x, y }) => {
    expect(isInBounds(grid, x, y)).toBe(true);
    expect(cellAt(grid, x, y)).toBe(grid.cells[index]);
  });
});

describe('coordinates that are not in bounds', () => {
  it.each([
    { label: 'negative x', x: -1, y: 0 },
    { label: 'negative y', x: 0, y: -1 },
    { label: 'fractional x', x: 0.5, y: 0 },
    { label: 'fractional y', x: 0, y: 1.5 },
    { label: 'NaN x', x: NaN, y: 0 },
    { label: 'NaN y', x: 0, y: NaN },
    { label: 'Infinity x', x: Infinity, y: 0 },
    { label: 'Infinity y', x: 0, y: Infinity },
    { label: '-Infinity x', x: -Infinity, y: 0 },
    { label: '-Infinity y', x: 0, y: -Infinity },
    { label: 'x = width', x: WIDTH, y: HEIGHT - 1 },
    { label: 'y = height', x: 0, y: HEIGHT },
  ])('$label gives undefined and false without throwing', ({ x, y }) => {
    expect(() => cellAt(grid, x, y)).not.toThrow();
    expect(() => isInBounds(grid, x, y)).not.toThrow();
    expect(cellAt(grid, x, y)).toBeUndefined();
    expect(isInBounds(grid, x, y)).toBe(false);
  });

  it('x = width, y = 0 gives undefined even though its flat index is inside cells', () => {
    // y * width + x = 3 is a real index (cell (0, 1)), so a plain array read would leak row 1.
    expect(grid.cells[0 * WIDTH + WIDTH]).toBeDefined();
    expect(isInBounds(grid, WIDTH, 0)).toBe(false);
    expect(cellAt(grid, WIDTH, 0)).toBeUndefined();
  });
});

describe('-0 counts as 0', () => {
  it('isInBounds accepts -0 for x, y, or both', () => {
    expect(isInBounds(grid, -0, 0)).toBe(true);
    expect(isInBounds(grid, 0, -0)).toBe(true);
    expect(isInBounds(grid, -0, -0)).toBe(true);
  });

  it('cellAt reads the same cell for -0 as for 0', () => {
    expect(cellAt(grid, -0, 0)).toBe(grid.cells[0]);
    expect(cellAt(grid, -0, -0)).toBe(grid.cells[0]);
    expect(cellAt(grid, WIDTH - 1, -0)).toBe(grid.cells[WIDTH - 1]);
    expect(cellAt(grid, -0, 1)).toBe(grid.cells[WIDTH]);
  });
});

// withCell (Requirement 13): replacing one cell, -0 coordinates, the RangeError for coordinates
// that are not in bounds and for invalid cells, inputs left unchanged, frozen inputs, undo, and
// a Valid_State staying valid.
describe('withCell', () => {
  /**
   * A new 3×2 grid for each test, so no test can change another test's grid. The cells have
   * different shapes (plain, special only, portal with portalPair) and are separate objects, so
   * the `toBe` checks catch a copied or misplaced cell. Both portalPairs are inside the grid.
   */
  function makeGrid(): Grid {
    return {
      width: WIDTH,
      height: HEIGHT,
      cells: [
        { colorIndex: 0 }, // (0, 0) index 0
        { colorIndex: null, special: 'tombstone' }, // (1, 0) index 1
        { colorIndex: 2, special: 'portal', portalPair: { x: 0, y: 1 } }, // (2, 0) index 2
        { colorIndex: null }, // (0, 1) index 3
        { colorIndex: 4, special: 'web' }, // (1, 1) index 4
        { colorIndex: 7, special: 'portal', portalPair: { x: 2, y: 0 } }, // (2, 1) index 5
      ],
    };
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

  /** Calls withCell, checks that it throws a RangeError, and returns the error. */
  function rangeErrorFor(target: Grid, x: number, y: number, cell: Cell): RangeError {
    let thrown: unknown;
    try {
      withCell(target, x, y, cell);
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toBeInstanceOf(RangeError);
    return thrown as RangeError;
  }

  /**
   * Checks that `result` is a new Grid with the same size as `input`, a new `cells` array with
   * the same indexes, a fresh copy of `cell` at `index` (no shared portalPair, no extra keys),
   * and every other element the same object as in `input.cells`.
   */
  function expectReplaced(result: Grid, input: Grid, index: number, cell: Cell): void {
    expect(result).not.toBe(input);
    expect(result.cells).not.toBe(input.cells);
    expect(Object.keys(result).sort()).toStrictEqual(['cells', 'height', 'width']);
    expect(result.width).toBe(input.width);
    expect(result.height).toBe(input.height);
    // Same length and the same index keys, so nothing was written at a key such as "-0".
    expect(Object.keys(result.cells)).toStrictEqual(Object.keys(input.cells));

    const written = result.cells[index];
    // toStrictEqual also fails on a key that is present with the value undefined.
    expect(written).toStrictEqual(cell);
    expect(written).not.toBe(cell);
    expect(Object.keys(written).sort()).toStrictEqual(Object.keys(cell).sort());
    if (cell.portalPair !== undefined) {
      expect(written.portalPair).toStrictEqual(cell.portalPair);
      expect(written.portalPair).not.toBe(cell.portalPair);
    }

    for (let i = 0; i < input.cells.length; i++) {
      if (i !== index) {
        expect(result.cells[i]).toBe(input.cells[i]);
      }
    }
  }

  interface Replacement {
    readonly label: string;
    readonly x: number;
    readonly y: number;
    readonly cell: Cell;
    /** The own keys the written cell must have, sorted. */
    readonly keys: ReadonlyArray<string>;
  }

  // Each write replaces a cell of a different shape, so no old optional field may carry over.
  const REPLACEMENTS: ReadonlyArray<Replacement> = [
    {
      label: 'a colored cell over a special cell',
      x: 1,
      y: 0,
      cell: { colorIndex: 5 },
      keys: ['colorIndex'],
    },
    {
      label: 'an empty cell over a portal cell',
      x: 2,
      y: 0,
      cell: { colorIndex: null },
      keys: ['colorIndex'],
    },
    {
      label: 'a special cell over a portal cell',
      x: 2,
      y: 1,
      cell: { colorIndex: 3, special: 'candle' },
      keys: ['colorIndex', 'special'],
    },
    {
      label: 'a portal cell over a plain cell',
      x: 0,
      y: 1,
      cell: { colorIndex: 6, special: 'portal', portalPair: { x: 1, y: 1 } },
      keys: ['colorIndex', 'portalPair', 'special'],
    },
  ];

  it('has the spec signature', () => {
    expectTypeOf(withCell).toEqualTypeOf<(grid: Grid, x: number, y: number, cell: Cell) => Grid>();
  });

  it.each(REPLACEMENTS)(
    'writes $label at ($x, $y) and leaves the inputs unchanged',
    ({ x, y, cell, keys }) => {
      const grid = makeGrid();
      const gridCopy = structuredClone(grid);
      const cellCopy = structuredClone(cell);

      const result = withCell(grid, x, y, cell);

      const index = y * WIDTH + x;
      expectReplaced(result, grid, index, cell);
      expect(cellAt(result, x, y)).toBe(result.cells[index]);
      expect(Object.keys(result.cells[index]).sort()).toStrictEqual(keys);
      expect(grid).toStrictEqual(gridCopy);
      expect(cell).toStrictEqual(cellCopy);
    },
  );

  it('copies only own optional fields, not inherited ones', () => {
    const proto = { special: 'portal', portalPair: { x: 0, y: 0 } };
    const cell: Cell = Object.assign(Object.create(proto) as object, { colorIndex: 1 as const });

    const result = withCell(makeGrid(), 0, 0, cell);

    expect(result.cells[0]).toStrictEqual({ colorIndex: 1 });
    expect('special' in result.cells[0]).toBe(false);
    expect('portalPair' in result.cells[0]).toBe(false);
  });

  it.each([
    { label: 'x = -0', x: -0, y: 1, index: WIDTH },
    { label: 'y = -0', x: WIDTH - 1, y: -0, index: WIDTH - 1 },
    { label: 'x = -0 and y = -0', x: -0, y: -0, index: 0 },
  ])('$label counts as 0 and writes index $index', ({ x, y, index }) => {
    const grid = makeGrid();
    const cell: Cell = { colorIndex: 6 };

    expect(() => withCell(grid, x, y, cell)).not.toThrow();
    expectReplaced(withCell(grid, x, y, cell), grid, index, cell);
  });

  describe('coordinates that are not in bounds', () => {
    // `got` is the end of the message. A symbol or bigint is named by its type only; putting a
    // symbol in a template literal would throw a TypeError instead of the RangeError.
    const OUT_OF_BOUNDS: ReadonlyArray<{
      readonly label: string;
      readonly x: number;
      readonly y: number;
      readonly got: string;
    }> = [
      { label: 'negative x', x: -1, y: 0, got: 'x = -1, y = 0' },
      { label: 'negative y', x: 0, y: -1, got: 'x = 0, y = -1' },
      // Flat index 3 is inside cells (cell (0, 1)), so only the bounds check rejects it.
      { label: 'x = width on row 0', x: WIDTH, y: 0, got: 'x = 3, y = 0' },
      { label: 'x = width on the last row', x: WIDTH, y: HEIGHT - 1, got: 'x = 3, y = 1' },
      { label: 'y = height', x: 0, y: HEIGHT, got: 'x = 0, y = 2' },
      { label: 'fractional x', x: 0.5, y: 0, got: 'x = 0.5, y = 0' },
      { label: 'fractional y', x: 0, y: 1.5, got: 'x = 0, y = 1.5' },
      { label: 'NaN x', x: NaN, y: 0, got: 'x = NaN, y = 0' },
      { label: 'NaN y', x: 1, y: NaN, got: 'x = 1, y = NaN' },
      { label: 'Infinity x', x: Infinity, y: 0, got: 'x = Infinity, y = 0' },
      { label: '-Infinity y', x: 0, y: -Infinity, got: 'x = 0, y = -Infinity' },
      { label: 'x = -0 with y = height', x: -0, y: HEIGHT, got: 'x = -0, y = 2' },
      {
        label: 'a symbol cast to number',
        x: Symbol('x') as unknown as number,
        y: 0,
        got: 'x = a value of type symbol, y = 0',
      },
      {
        label: 'a bigint cast to number',
        x: 0,
        y: 1n as unknown as number,
        got: 'x = 0, y = a value of type bigint',
      },
    ];

    it.each(OUT_OF_BOUNDS)(
      '$label throws a RangeError naming x, y, and the grid size',
      ({ x, y, got }) => {
        const grid = makeGrid();
        const cell: Cell = { colorIndex: 1 };
        const gridCopy = structuredClone(grid);
        const cellCopy = structuredClone(cell);

        const error = rangeErrorFor(grid, x, y, cell);

        expect(error.message).toMatch(/^withCell: x and y /);
        expect(error.message).toContain('for the 3 by 2 grid');
        expect(error.message).toContain(`got ${got}`);
        expect(grid).toStrictEqual(gridCopy);
        expect(cell).toStrictEqual(cellCopy);
      },
    );

    it('are checked before the cell', () => {
      const error = rangeErrorFor(makeGrid(), WIDTH, 0, { colorIndex: 8 } as unknown as Cell);
      expect(error.message).toContain('got x = 3, y = 0');
    });
  });

  describe('cells that are not valid for the grid', () => {
    const INVALID_CELLS: ReadonlyArray<{ readonly label: string; readonly cell: unknown }> = [
      { label: 'colorIndex 8', cell: { colorIndex: 8 } },
      { label: 'colorIndex -1', cell: { colorIndex: -1 } },
      { label: 'colorIndex -0', cell: { colorIndex: -0 } },
      { label: 'colorIndex 0.5', cell: { colorIndex: 0.5 } },
      { label: 'no colorIndex', cell: {} },
      { label: "special 'Portal'", cell: { colorIndex: 1, special: 'Portal' } },
      { label: 'special null', cell: { colorIndex: 1, special: null } },
      { label: 'portalPair without special', cell: { colorIndex: 1, portalPair: { x: 0, y: 0 } } },
      {
        label: "portalPair with special 'web'",
        cell: { colorIndex: 1, special: 'web', portalPair: { x: 0, y: 0 } },
      },
      {
        label: 'portalPair x = width',
        cell: { colorIndex: 1, special: 'portal', portalPair: { x: WIDTH, y: 0 } },
      },
      {
        label: 'portalPair y = height',
        cell: { colorIndex: 1, special: 'portal', portalPair: { x: 0, y: HEIGHT } },
      },
      {
        label: 'portalPair x = -0',
        cell: { colorIndex: 1, special: 'portal', portalPair: { x: -0, y: 0 } },
      },
      { label: 'an extra key', cell: { colorIndex: 1, note: 60 } },
      { label: 'special set to undefined', cell: { colorIndex: 1, special: undefined } },
      {
        label: 'portalPair set to undefined',
        cell: { colorIndex: 1, special: 'portal', portalPair: undefined },
      },
      { label: 'null', cell: null },
      { label: 'an array', cell: [] },
    ];

    it.each(INVALID_CELLS)('$label throws a RangeError naming the grid size', ({ cell }) => {
      const grid = makeGrid();
      const gridCopy = structuredClone(grid);
      const cellCopy = structuredClone(cell);

      const error = rangeErrorFor(grid, 1, 1, cell as Cell);

      expect(error.message).toMatch(/^withCell: cell /);
      expect(error.message).toContain('for the 3 by 2 grid');
      expect(grid).toStrictEqual(gridCopy);
      expect(cell).toStrictEqual(cellCopy);
    });
  });

  it('works with a frozen grid and a frozen cell, on success and on a throw', () => {
    // A write to a frozen object throws a TypeError in strict mode, which all ES modules use.
    const grid = deepFreeze(makeGrid());
    const cell = deepFreeze<Cell>({ colorIndex: 3, special: 'portal', portalPair: { x: 1, y: 0 } });

    expectReplaced(withCell(grid, 0, 1, cell), grid, WIDTH, cell);
    rangeErrorFor(grid, WIDTH, 0, cell);
    rangeErrorFor(grid, 0, 0, deepFreeze({ colorIndex: 8 }) as unknown as Cell);
  });

  it.each([
    { label: 'a portal cell', x: 2, y: 0 },
    { label: 'a special cell', x: 1, y: 0 },
    { label: 'a plain cell', x: 0, y: 1 },
  ])('writing back the old cell restores $label (undo)', ({ x, y }) => {
    const grid = makeGrid();
    const gridCopy = structuredClone(grid);
    const old = cellAt(grid, x, y);
    expect(old).toBeDefined();

    const painted = withCell(grid, x, y, { colorIndex: 5, special: 'candle' });
    const restored = withCell(painted, x, y, old as Cell);

    expect(restored).toStrictEqual(grid);
    expect(restored).not.toBe(grid);
    expect(restored.cells[y * WIDTH + x]).not.toBe(old);
    expect(grid).toStrictEqual(gridCopy);
  });

  it('keeps a Valid_State valid', () => {
    const state: State = {
      ...createInitialState({ width: WIDTH, height: HEIGHT }),
      grid: makeGrid(),
    };
    expect(isValidState(state)).toBe(true);

    let current = state.grid;
    for (const { x, y, cell } of REPLACEMENTS) {
      current = withCell(current, x, y, cell);
      expect(isValidState({ ...state, grid: current })).toBe(true);
    }
    current = withCell(current, -0, -0, { colorIndex: 0 });
    expect(isValidState({ ...state, grid: current })).toBe(true);
  });
});
