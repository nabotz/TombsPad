// Unit tests for stubMovementRule (Requirement 7): moving forward, bouncing at each edge,
// turning in place on 1-wide and 1-tall grids, the exact keys of the result, positions that are
// not in bounds, and that the input Critter and Grid are never changed.

import { describe, expect, it } from 'vitest';
import { createInitialState, stubMovementRule } from '../../../src/core/model/index';
import type {
  Cell,
  Critter,
  CritterCounters,
  CritterMove,
  Direction,
  Grid,
  Position,
} from '../../../src/core/model/index';

type Pair = readonly [x: number, y: number];

/** A critter at `from` facing `direction`, and the move the rule must return for it. */
interface MoveCase {
  readonly label: string;
  readonly from: Position;
  readonly direction: Direction;
  readonly to: Position;
  readonly facing: Direction;
}

/** Builds a MoveCase whose label spells out the input and the expected move. */
function moveCase(
  from: Pair,
  direction: Direction,
  to: Pair,
  facing: Direction,
  why?: string,
): MoveCase {
  const expected = `${direction} at (${from[0]}, ${from[1]}) gives (${to[0]}, ${to[1]}) facing ${facing}`;
  return {
    label: why === undefined ? expected : `${expected}, ${why}`,
    from: { x: from[0], y: from[1] },
    direction,
    to: { x: to[0], y: to[1] },
    facing,
  };
}

function gridOf(width: number, height: number): Grid {
  return createInitialState({ width, height }).grid;
}

/** A critter that has a counters field only when `counters` is given. id and type are arbitrary. */
function critterAt(position: Position, direction: Direction, counters?: CritterCounters): Critter {
  return {
    id: 7,
    type: 'bat',
    position,
    direction,
    ...(counters === undefined ? {} : { counters }),
  };
}

/**
 * Calls the rule and checks what every call must satisfy: the input Critter and Grid stay
 * Deep_Equal with copies taken before the call (criterion 9), and the result never reuses the
 * input's position or counters object, so changing one could never change the other.
 */
function runRule(critter: Critter, grid: Grid): CritterMove {
  const critterCopy = structuredClone(critter);
  const gridCopy = structuredClone(grid);

  const result = stubMovementRule(critter, grid);

  expect(critter).toStrictEqual(critterCopy);
  expect(grid).toStrictEqual(gridCopy);
  expect(result.position).not.toBe(critter.position);
  if (critter.counters !== undefined) {
    expect(result.counters).not.toBe(critter.counters);
  }
  return result;
}

/** Runs `c` with a critter without counters. The result must be exactly { position, direction }. */
function expectMove(grid: Grid, c: MoveCase): void {
  const result = runRule(critterAt(c.from, c.direction), grid);
  expect(result).toStrictEqual({ position: c.to, direction: c.facing });
}

describe('forward one cell when that cell is in bounds (criterion 1)', () => {
  const grid = gridOf(5, 5);

  it.each([
    moveCase([2, 2], 'up', [2, 1], 'up'),
    moveCase([2, 2], 'down', [2, 3], 'down'),
    moveCase([2, 2], 'left', [1, 2], 'left'),
    moveCase([2, 2], 'right', [3, 2], 'right'),
  ])('5×5, from the middle: $label', (c) => expectMove(grid, c));

  it.each([
    moveCase([2, 1], 'up', [2, 0], 'up'),
    moveCase([2, 3], 'down', [2, 4], 'down'),
    moveCase([1, 2], 'left', [0, 2], 'left'),
    moveCase([3, 2], 'right', [4, 2], 'right'),
  ])('5×5, onto an edge cell without bouncing early: $label', (c) => expectMove(grid, c));
});

describe('bounce at the grid edge (criterion 2)', () => {
  const grid16 = gridOf(16, 16);
  const grid5x3 = gridOf(5, 3);

  it.each([
    // The example from criterion 2, on the top row, a middle row, and the bottom row.
    moveCase([15, 0], 'right', [14, 0], 'left'),
    moveCase([15, 7], 'right', [14, 7], 'left'),
    moveCase([15, 15], 'right', [14, 15], 'left'),
    moveCase([0, 7], 'left', [1, 7], 'right'),
    moveCase([7, 0], 'up', [7, 1], 'down'),
    moveCase([7, 15], 'down', [7, 14], 'up'),
    // In a corner, only the coordinate on the moving axis changes.
    moveCase([0, 0], 'up', [0, 1], 'down'),
    moveCase([15, 15], 'down', [15, 14], 'up'),
  ])('16×16: $label', (c) => expectMove(grid16, c));

  it.each([
    moveCase([4, 1], 'right', [3, 1], 'left'),
    moveCase([0, 1], 'left', [1, 1], 'right'),
    moveCase([2, 0], 'up', [2, 1], 'down'),
    moveCase([2, 2], 'down', [2, 1], 'up'),
  ])('5 wide, 3 tall: $label', (c) => expectMove(grid5x3, c));
});

describe('turn in place when both neighbors are outside the grid (criterion 3)', () => {
  const oneWide = gridOf(1, 5);
  const oneTall = gridOf(5, 1);
  const single = gridOf(1, 1);

  it.each([
    moveCase([0, 2], 'left', [0, 2], 'right'),
    moveCase([0, 2], 'right', [0, 2], 'left'),
    moveCase([0, 0], 'left', [0, 0], 'right'),
    moveCase([0, 4], 'right', [0, 4], 'left'),
  ])('1 wide, 5 tall, left or right stays and turns around: $label', (c) => expectMove(oneWide, c));

  it.each([
    moveCase([0, 2], 'up', [0, 1], 'up'),
    moveCase([0, 2], 'down', [0, 3], 'down'),
    moveCase([0, 0], 'up', [0, 1], 'down'),
    moveCase([0, 4], 'down', [0, 3], 'up'),
  ])('1 wide, 5 tall, up or down still moves or bounces: $label', (c) => expectMove(oneWide, c));

  it.each([
    moveCase([2, 0], 'up', [2, 0], 'down'),
    moveCase([2, 0], 'down', [2, 0], 'up'),
    moveCase([0, 0], 'up', [0, 0], 'down'),
    moveCase([4, 0], 'down', [4, 0], 'up'),
  ])('5 wide, 1 tall, up or down stays and turns around: $label', (c) => expectMove(oneTall, c));

  it.each([
    moveCase([2, 0], 'left', [1, 0], 'left'),
    moveCase([2, 0], 'right', [3, 0], 'right'),
    moveCase([0, 0], 'left', [1, 0], 'right'),
    moveCase([4, 0], 'right', [3, 0], 'left'),
  ])('5 wide, 1 tall, left or right still moves or bounces: $label', (c) => expectMove(oneTall, c));

  it.each([
    moveCase([0, 0], 'up', [0, 0], 'down'),
    moveCase([0, 0], 'down', [0, 0], 'up'),
    moveCase([0, 0], 'left', [0, 0], 'right'),
    moveCase([0, 0], 'right', [0, 0], 'left'),
  ])('1×1: $label', (c) => expectMove(single, c));
});

/** One case per branch of the rule, each with its own grid. */
interface BranchCase extends MoveCase {
  readonly branch: string;
  readonly grid: Grid;
}

const BRANCHES: ReadonlyArray<BranchCase> = [
  { branch: 'forward', grid: gridOf(4, 3), ...moveCase([1, 1], 'right', [2, 1], 'right') },
  { branch: 'bounce', grid: gridOf(4, 3), ...moveCase([3, 1], 'right', [2, 1], 'left') },
  { branch: 'turn in place', grid: gridOf(1, 3), ...moveCase([0, 1], 'right', [0, 1], 'left') },
  { branch: 'not in bounds', grid: gridOf(4, 3), ...moveCase([NaN, 1], 'right', [NaN, 1], 'left') },
];

interface CountersCase {
  readonly name: string;
  readonly counters: CritterCounters;
}

describe('result keys (criteria 4 and 5)', () => {
  const countersCases: ReadonlyArray<CountersCase> = [
    { name: 'both counters', counters: { slowBeatCounter: 2, zigzagStep: 5 } },
    { name: 'only zigzagStep', counters: { zigzagStep: 0 } },
    { name: 'empty counters', counters: {} },
  ];
  const withCounters = BRANCHES.flatMap((branchCase) =>
    countersCases.map(({ name, counters }) => ({ ...branchCase, name, counters })),
  );

  it.each(BRANCHES)(
    '$branch without counters: exactly position and direction',
    ({ grid, from, direction, to, facing }) => {
      const result = runRule(critterAt(from, direction), grid);

      expect(Object.keys(result).sort()).toEqual(['direction', 'position']);
      expect(result).toStrictEqual({ position: to, direction: facing });
    },
  );

  it.each(withCounters)(
    '$branch with $name: exactly position, direction, and a copy of counters',
    ({ grid, from, direction, to, facing, counters }) => {
      const result = runRule(critterAt(from, direction, counters), grid);

      expect(Object.keys(result).sort()).toEqual(['counters', 'direction', 'position']);
      expect(result).toStrictEqual({ position: to, direction: facing, counters });
      expect(result.counters).not.toBe(counters);
    },
  );

  it('an own counters field set to undefined still counts as having the field', () => {
    const critter: Critter = { ...critterAt({ x: 1, y: 1 }, 'right'), counters: undefined };

    const result = runRule(critter, gridOf(4, 3));

    expect(Object.keys(result).sort()).toEqual(['counters', 'direction', 'position']);
    expect(result).toStrictEqual({
      position: { x: 2, y: 1 },
      direction: 'right',
      counters: undefined,
    });
  });
});

describe('positions that are not in bounds do not throw (criterion 8)', () => {
  // 4 wide and 3 tall, so x 0..3 and y 0..2 are in bounds. A fractional, NaN, or infinite
  // coordinate is still not an integer after ±1, so both neighbors fail isInBounds and the
  // critter turns around on a copy of its position (criterion 3).
  const grid = gridOf(4, 3);
  const cases: ReadonlyArray<MoveCase> = [
    moveCase([-1, 1], 'right', [0, 1], 'right', 'criterion 1: forward (0, 1) is in bounds'),
    moveCase([1, -1], 'down', [1, 0], 'down', 'criterion 1: forward (1, 0) is in bounds'),
    moveCase([-1, 1], 'left', [0, 1], 'right', 'criterion 2: only back (0, 1) is in bounds'),
    moveCase([4, 1], 'right', [3, 1], 'left', 'criterion 2: x = width, only back (3, 1) is in'),
    moveCase([-1, 1], 'up', [-1, 1], 'down', 'criterion 3: (-1, 0) and (-1, 2) are both out'),
    moveCase([-5, 1], 'right', [-5, 1], 'left', 'criterion 3: (-4, 1) and (-6, 1) are both out'),
    moveCase([1.5, 1], 'right', [1.5, 1], 'left', 'criterion 3: fractional x on the moving axis'),
    moveCase([1, 0.5], 'right', [1, 0.5], 'left', 'criterion 3: fractional y off the moving axis'),
    moveCase([NaN, 1], 'right', [NaN, 1], 'left', 'criterion 3: NaN x on the moving axis'),
    moveCase([NaN, 1], 'down', [NaN, 1], 'up', 'criterion 3: NaN x off the moving axis'),
    moveCase([1, NaN], 'up', [1, NaN], 'down', 'criterion 3: NaN y on the moving axis'),
    moveCase([Infinity, 1], 'left', [Infinity, 1], 'right', 'criterion 3: Infinity x'),
    moveCase([1, Infinity], 'up', [1, Infinity], 'down', 'criterion 3: Infinity y'),
    moveCase([-Infinity, 1], 'right', [-Infinity, 1], 'left', 'criterion 3: -Infinity x'),
  ];

  it.each(cases)('without counters: $label', (c) => expectMove(grid, c));

  it.each(cases)('with counters, the same move plus a copy: $label', (c) => {
    const counters: CritterCounters = { slowBeatCounter: 4 };

    const result = runRule(critterAt(c.from, c.direction, counters), grid);

    expect(result).toStrictEqual({ position: c.to, direction: c.facing, counters });
  });
});

describe('inputs are not changed (criterion 9)', () => {
  /** A copy of `grid` with colored cells and stretch fields, so there is nested data to change. */
  function paint(grid: Grid): Grid {
    const cells = grid.cells.map((cell, i): Cell => {
      if (i === 0) {
        const portalPair = { x: grid.width - 1, y: grid.height - 1 };
        return { colorIndex: 2, special: 'portal', portalPair };
      }
      return i % 2 === 1 ? { colorIndex: 5, special: 'web' } : cell;
    });
    return { ...grid, cells };
  }

  it.each(BRANCHES)(
    '$branch leaves a painted Grid and a Critter with counters Deep_Equal with copies',
    ({ grid, from, direction, to, facing }) => {
      const painted = paint(grid);
      const critter = critterAt(from, direction, { slowBeatCounter: 3, zigzagStep: 1 });
      const critterCopy = structuredClone(critter);
      const gridCopy = structuredClone(painted);

      const result = stubMovementRule(critter, painted);

      expect(critter).toStrictEqual(critterCopy);
      expect(painted).toStrictEqual(gridCopy);
      expect(result).toStrictEqual({
        position: to,
        direction: facing,
        counters: { slowBeatCounter: 3, zigzagStep: 1 },
      });
    },
  );
});
