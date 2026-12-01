import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_GRID_SIZE,
  GRID_MAX_SIZE,
  GRID_MIN_SIZE,
  cellAt,
  isInBounds,
  isValidState,
  stubMovementRule,
} from '../../../src/core/model/index';
import type {
  Critter,
  CritterCounters,
  CritterType,
  Direction,
  Grid,
  Position,
} from '../../../src/core/model/index';
import { critterArb, gridArb, stateArb } from './arbitraries';

const CRITTER_TYPES: ReadonlyArray<CritterType> = ['ghost', 'pumpkin', 'bat', 'spider'];

/** One cell in each Direction, written out here so the tests share no code with the rule. */
const ONE_CELL: Readonly<Record<Direction, Position>> = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
};

interface Dimensions {
  readonly width: number;
  readonly height: number;
}

interface CritterOnGrid {
  readonly grid: Grid;
  readonly critter: Critter;
}

/**
 * One grid side from GRID_MIN_SIZE to GRID_MAX_SIZE. Biased toward 1, where a critter facing
 * along that side turns in place, and toward small sizes, where most cells are edge cells. The
 * full range still comes up now and then.
 */
function sideArb(): fc.Arbitrary<number> {
  return fc.oneof(
    { arbitrary: fc.constant(GRID_MIN_SIZE), weight: 2 },
    { arbitrary: fc.integer({ min: GRID_MIN_SIZE, max: 4 }), weight: 3 },
    { arbitrary: fc.integer({ min: GRID_MIN_SIZE, max: DEFAULT_GRID_SIZE }), weight: 2 },
    { arbitrary: fc.integer({ min: GRID_MIN_SIZE, max: GRID_MAX_SIZE }), weight: 1 },
  );
}

/** Width and height drawn separately from sideArb. */
function dimensionsArb(): fc.Arbitrary<Dimensions> {
  return fc.tuple(sideArb(), sideArb()).map(([width, height]): Dimensions => ({ width, height }));
}

/**
 * A grid from gridArb with dimensions from dimensionsArb, and a critter from critterArb inside
 * it. critterArb favors edge coordinates and gives about 1 critter in 3 a counters field.
 */
function critterOnGridArb(): fc.Arbitrary<CritterOnGrid> {
  return dimensionsArb()
    .chain((dimensions) => gridArb(dimensions))
    .chain((grid) => critterArb(grid).map((critter): CritterOnGrid => ({ grid, critter })));
}

/**
 * A coordinate along an axis of length `size` that may lie outside the grid: an index inside
 * it, one just past either edge, any negative integer, a fraction, or -0, NaN, Infinity, or
 * -Infinity.
 */
function anyCoordinateArb(size: number): fc.Arbitrary<number> {
  return fc.oneof(
    fc.integer({ min: 0, max: size - 1 }),
    fc.constantFrom(-1, size),
    fc.integer({ max: -1 }),
    fc.double({ min: -1, max: size + 1, noNaN: true }),
    fc.constantFrom(-0, NaN, Infinity, -Infinity),
  );
}

/** Counters with each field present in about 2 of 3 draws, so `{}` comes up too. */
function countersArb(): fc.Arbitrary<CritterCounters> {
  const counter = fc.option(fc.nat({ max: Number.MAX_SAFE_INTEGER }), { nil: null, freq: 3 });
  return fc.tuple(counter, counter).map(([slowBeatCounter, zigzagStep]): CritterCounters => ({
    ...(slowBeatCounter === null ? {} : { slowBeatCounter }),
    ...(zigzagStep === null ? {} : { zigzagStep }),
  }));
}

/** True when both counters have the same fields with the same values. */
function sameCounters(a: CritterCounters, b: CritterCounters): boolean {
  return a.slowBeatCounter === b.slowBeatCounter && a.zigzagStep === b.zigzagStep;
}

/**
 * Counters that differ from `counters`: added when `counters` is undefined (the critter has
 * none), and otherwise removed (null) or changed.
 */
function otherCountersArb(
  counters: CritterCounters | undefined,
): fc.Arbitrary<CritterCounters | null> {
  if (counters === undefined) {
    return countersArb();
  }
  return fc.oneof(
    fc.constant(null),
    countersArb().filter((other) => !sameCounters(other, counters)),
  );
}

/** id, type, and counters that all differ from those of `critter`. */
function otherIdentityArb(critter: Critter): fc.Arbitrary<Omit<Critter, 'position' | 'direction'>> {
  const typeIndex = CRITTER_TYPES.indexOf(critter.type);
  return fc
    .tuple(
      fc.integer({ min: 1, max: 2 ** 31 - 1 }),
      fc.integer({ min: 1, max: CRITTER_TYPES.length - 1 }),
      otherCountersArb(critter.counters),
    )
    .map(([idOffset, typeOffset, counters]) => {
      const id = critter.id + idOffset;
      const type = CRITTER_TYPES[(typeIndex + typeOffset) % CRITTER_TYPES.length];
      return counters === null ? { id, type } : { id, type, counters };
    });
}

/**
 * Two (critter, grid) pairs that share only position, direction, width, and height. The second
 * grid is drawn separately for the same dimensions, so its cells (colorIndex, special,
 * portalPair) usually differ. The second critter has a different id, type, and counters, and
 * its own copy of the position. In about 1 run in 5 the position is replaced by one that may
 * lie outside the grid.
 */
function twoPairsArb(): fc.Arbitrary<{ first: CritterOnGrid; second: CritterOnGrid }> {
  return critterOnGridArb().chain(({ grid, critter }) =>
    fc
      .tuple(
        gridArb({ width: grid.width, height: grid.height }),
        otherIdentityArb(critter),
        fc.oneof(
          { arbitrary: fc.constant(critter.position), weight: 4 },
          {
            arbitrary: fc
              .tuple(anyCoordinateArb(grid.width), anyCoordinateArb(grid.height))
              .map(([x, y]): Position => ({ x, y })),
            weight: 1,
          },
        ),
      )
      .map(([otherGrid, identity, position]) => ({
        first: { grid, critter: { ...critter, position } },
        second: {
          grid: otherGrid,
          critter: {
            ...identity,
            position: { x: position.x, y: position.y },
            direction: critter.direction,
          },
        },
      })),
  );
}

describe('stubMovement properties', () => {
  // **Validates: Requirements 7.6**
  it('Feature: core-model, Property 13: Gerak stub hanya bergantung pada posisi, arah, dan dimensi', () => {
    const numRuns = 200;
    let landedOnDifferentCellRuns = 0;
    let facingOutRuns = 0;
    let offGridRuns = 0;

    fc.assert(
      fc.property(twoPairsArb(), ({ first, second }) => {
        // The pairs share position, direction, width, and height, and nothing else.
        expect(second.critter.position).toStrictEqual(first.critter.position);
        expect(second.critter.direction).toBe(first.critter.direction);
        expect(second.grid.width).toBe(first.grid.width);
        expect(second.grid.height).toBe(first.grid.height);
        expect(second.critter.id).not.toBe(first.critter.id);
        expect(second.critter.type).not.toBe(first.critter.type);
        expect(second.critter.counters).not.toStrictEqual(first.critter.counters);

        const a = stubMovementRule(first.critter, first.grid);
        const b = stubMovementRule(second.critter, second.grid);

        // Only position and direction: counters legitimately follow each critter's own.
        expect(b.position).toStrictEqual(a.position);
        expect(b.direction).toBe(a.direction);

        // Coverage: the landing cell differs between the grids, the critter faces out of the
        // grid (bounce or turn in place), or it starts outside the grid.
        const landedA = cellAt(first.grid, a.position.x, a.position.y);
        const landedB = cellAt(second.grid, a.position.x, a.position.y);
        if (landedA !== undefined && JSON.stringify(landedA) !== JSON.stringify(landedB)) {
          landedOnDifferentCellRuns += 1;
        }
        const { position, direction } = first.critter;
        const step = ONE_CELL[direction];
        if (!isInBounds(first.grid, position.x, position.y)) {
          offGridRuns += 1;
        } else if (!isInBounds(first.grid, position.x + step.x, position.y + step.y)) {
          facingOutRuns += 1;
        }
      }),
      { numRuns },
    );

    expect(landedOnDifferentCellRuns).toBeGreaterThan(numRuns / 4);
    expect(facingOutRuns).toBeGreaterThan(0);
    expect(offGridRuns).toBeGreaterThan(0);
  });

  // **Validates: Requirements 7.7**
  it('Feature: core-model, Property 14: Gerak stub tetap In_Bounds dan hanya berubah di sumbu arah', () => {
    const numRuns = 200;
    // Oracle written from the Direction glossary and Requirement 7.3, not from the rule.
    const AXIS: Readonly<Record<Direction, 'x' | 'y'>> = {
      up: 'y',
      down: 'y',
      left: 'x',
      right: 'x',
    };
    const OFF_AXIS = { x: 'y', y: 'x' } as const;
    let forwardMoves = 0;
    let bounces = 0;
    let turnsInPlace = 0;

    // stateArb() with its default dimensions (1 to 16), and stateArb with dimensions from
    // dimensionsArb, which favors sides of 1 and reaches GRID_MAX_SIZE.
    const states = fc.oneof(
      stateArb(),
      dimensionsArb().chain((dimensions) => stateArb(dimensions)),
    );

    fc.assert(
      fc.property(states, (state) => {
        expect(isValidState(state)).toBe(true);
        const { grid } = state;
        for (const critter of state.critters) {
          const { position, direction } = critter;
          const axis = AXIS[direction];
          const offAxis = OFF_AXIS[axis];
          const axisLength = axis === 'x' ? grid.width : grid.height;
          const next = stubMovementRule(critter, grid).position;

          expect(isInBounds(grid, next.x, next.y)).toBe(true);
          expect(Object.is(next.x, -0)).toBe(false);
          expect(Object.is(next.y, -0)).toBe(false);
          expect(next[offAxis]).toBe(position[offAxis]);

          if (axisLength === 1) {
            // Requirement 7.3: no cell ahead or behind, so the critter turns in place.
            expect(next).toStrictEqual(position);
            turnsInPlace += 1;
          } else {
            expect(Math.abs(next[axis] - position[axis])).toBe(1);
            const ahead = position[axis] + ONE_CELL[direction][axis];
            if (ahead >= 0 && ahead < axisLength) {
              forwardMoves += 1;
            } else {
              bounces += 1;
            }
          }
        }
      }),
      { numRuns },
    );

    expect(forwardMoves).toBeGreaterThan(0);
    expect(bounces).toBeGreaterThan(0);
    expect(turnsInPlace).toBeGreaterThan(0);
  });

  /** Freezes `value` and every object and array reachable from it. Inputs here have no cycles. */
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
   * A critter on a grid from critterOnGridArb, which keeps it in bounds, favors edge cells and
   * sides of 1, and gives about 1 critter in 3 a counters field. In about 1 run in 3 the position
   * is replaced by one from anyCoordinateArb, which may lie outside the grid: negative, just past
   * an edge, a fraction, -0, NaN, Infinity, or -Infinity.
   */
  function critterAnywhereArb(): fc.Arbitrary<CritterOnGrid> {
    return critterOnGridArb().chain(({ grid, critter }) =>
      fc.oneof(
        { arbitrary: fc.constant({ grid, critter }), weight: 2 },
        {
          arbitrary: fc
            .tuple(anyCoordinateArb(grid.width), anyCoordinateArb(grid.height))
            .map(([x, y]): CritterOnGrid => ({
              grid,
              critter: { ...critter, position: { x, y } },
            })),
          weight: 1,
        },
      ),
    );
  }

  // **Validates: Requirements 7.9, 10.3**
  it('Feature: core-model, Property 19: Semua fungsi inti tidak mengubah argumennya (bagian stub: stubMovementRule dengan critter di dalam dan di luar grid, dengan dan tanpa counters)', () => {
    const numRuns = 200;
    let inBoundsRuns = 0;
    let offGridRuns = 0;
    let withCountersRuns = 0;
    let withoutCountersRuns = 0;
    let thinGridRuns = 0;

    fc.assert(
      fc.property(critterAnywhereArb(), ({ grid, critter }) => {
        if (isInBounds(grid, critter.position.x, critter.position.y)) {
          inBoundsRuns += 1;
        } else {
          offGridRuns += 1;
        }
        if (Object.hasOwn(critter, 'counters')) {
          withCountersRuns += 1;
        } else {
          withoutCountersRuns += 1;
        }
        if (grid.width === 1 || grid.height === 1) {
          thinGridRuns += 1;
        }

        // structuredClone keeps NaN and -0, and toStrictEqual compares numbers with Object.is,
        // so a write that turns -0 into 0 or a coordinate into NaN is caught too.
        const critterBefore = structuredClone(critter);
        const gridBefore = structuredClone(grid);
        const move = stubMovementRule(critter, grid);
        expect(critter).toStrictEqual(critterBefore);
        expect(grid).toStrictEqual(gridBefore);

        // The move shares no object with the input. Otherwise a caller that later changes the
        // move (for example a movement rule built on top of the stub) would change the critter.
        expect(move.position).not.toBe(critter.position);
        if (critter.counters !== undefined) {
          expect(move.counters).not.toBe(critter.counters);
        }

        // Second check: any write to a frozen object throws a TypeError in strict mode, which
        // all ES modules use, so a write of an equal value that toStrictEqual cannot see still
        // fails here.
        stubMovementRule(deepFreeze(structuredClone(critter)), deepFreeze(structuredClone(grid)));
      }),
      { numRuns },
    );

    expect(inBoundsRuns).toBeGreaterThan(0);
    expect(offGridRuns).toBeGreaterThan(0);
    expect(withCountersRuns).toBeGreaterThan(0);
    expect(withoutCountersRuns).toBeGreaterThan(0);
    expect(thinGridRuns).toBeGreaterThan(0);
  });
});
