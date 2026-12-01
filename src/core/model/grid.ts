// Grid helpers: bounds check, cell lookup, and single-cell update on the row-major `cells` array.

import type { Cell, Grid } from './types';
import { isValidCell } from './validate';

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

/**
 * Describes a number for an error message. Other values are named by type, so objects and
 * symbols are never converted to strings.
 */
function describeNumber(value: unknown): string {
  if (typeof value === 'number') {
    return Object.is(value, -0) ? '-0' : String(value);
  }
  return value === null ? 'null' : `a value of type ${typeof value}`;
}

/** "<width> by <height>" for an error message. */
function describeSize(grid: Grid): string {
  return `${describeNumber(grid.width)} by ${describeNumber(grid.height)}`;
}

/**
 * A new Cell with exactly the fields present on `cell`, and a new portalPair object.
 * Optional fields are read only when they are own properties, so an inherited one is never
 * copied. `cell` must already pass isValidCell.
 */
function copyCell(cell: Cell): Cell {
  const special = Object.hasOwn(cell, 'special') ? cell.special : undefined;
  const pair = Object.hasOwn(cell, 'portalPair') ? cell.portalPair : undefined;
  return {
    colorIndex: cell.colorIndex,
    ...(special !== undefined && { special }),
    ...(pair !== undefined && { portalPair: { x: pair.x, y: pair.y } }),
  };
}

/**
 * Returns a new Grid with the cell at (x, y) replaced by a fresh copy of `cell`. The new Grid has
 * the same width and height and a new `cells` array; every other element is the same object as
 * in `grid.cells`. Neither `grid` nor `cell` is changed, also when it throws.
 *
 * Throws a RangeError naming x, y, and the grid size when (x, y) is not in bounds by the
 * isInBounds rule (-0 counts as 0). Then throws a RangeError when `cell` is not a valid Cell for
 * this grid by the rules isValidState applies to cells, so a valid State stays valid.
 */
export function withCell(grid: Grid, x: number, y: number, cell: Cell): Grid {
  if (!isInBounds(grid, x, y)) {
    throw new RangeError(
      `withCell: x and y must be integers with 0 <= x < width and 0 <= y < height for the ${describeSize(grid)} grid, got x = ${describeNumber(x)}, y = ${describeNumber(y)}`,
    );
  }
  if (!isValidCell(cell, grid.width, grid.height)) {
    throw new RangeError(
      `withCell: cell is not a valid Cell for the ${describeSize(grid)} grid (check colorIndex, special, portalPair, and extra or undefined fields)`,
    );
  }
  // Adding 0 turns an index of -0 (x and y both -0) into 0.
  const index = y * grid.width + x + 0;
  const cells = grid.cells.slice();
  cells[index] = copyCell(cell);
  return { width: grid.width, height: grid.height, cells };
}
