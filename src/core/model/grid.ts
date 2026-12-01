// Grid helpers: bounds check and cell lookup on the row-major `cells` array.

import type { Cell, Grid } from './types';

/**
 * True when x and y are finite integers with 0 <= x < width and 0 <= y < height.
 * -0 counts as 0. Fractions, NaN, Infinity, and -Infinity give false.
 */
export function isInBounds(grid: Grid, x: number, y: number): boolean {
  return (
    Number.isInteger(x) &&
    Number.isInteger(y) &&
    x >= 0 &&
    x < grid.width &&
    y >= 0 &&
    y < grid.height
  );
}

/**
 * Returns the cell at (x, y), the same object as `grid.cells[y * width + x]`.
 * Returns undefined when (x, y) is not in bounds, so x = width never reads the next row.
 */
export function cellAt(grid: Grid, x: number, y: number): Cell | undefined {
  if (!isInBounds(grid, x, y)) {
    return undefined;
  }
  return grid.cells[y * grid.width + x];
}
