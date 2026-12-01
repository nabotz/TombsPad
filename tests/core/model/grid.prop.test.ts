import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { cellAt, isInBounds } from '../../../src/core/model/index';
import type { Grid } from '../../../src/core/model/index';
import { gridArb } from './arbitraries';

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
 * infinities equal no integer, and -0 === 0 matches index 0.
 */
function isIndexAlong(v: number, size: number): boolean {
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
});
