import { describe, expect, expectTypeOf, it } from 'vitest';
import { cellAt, isInBounds } from '../../../src/core/model/index';
import type { Cell, Grid } from '../../../src/core/model/index';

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
