// Temporary movement rule used by step() until the critter movement rules from
// src/core/critters/ are merged. Critters walk straight and bounce back at the grid edge.

import { isInBounds } from './grid';
import type {
  CritterCounters,
  CritterMove,
  Direction,
  Grid,
  MovementRule,
  Position,
} from './types';

const OPPOSITE_DIRECTION: Readonly<Record<Direction, Direction>> = {
  up: 'down',
  down: 'up',
  left: 'right',
  right: 'left',
};

/**
 * The position one cell from `position` in `direction`. Only the coordinate on the moving axis
 * changes; the other one is copied as is.
 */
function oneCellToward(position: Position, direction: Direction): Position {
  const { x, y } = position;
  switch (direction) {
    case 'up':
      return { x, y: y - 1 };
    case 'down':
      return { x, y: y + 1 };
    case 'left':
      return { x: x - 1, y };
    case 'right':
      return { x: x + 1, y };
  }
}

/** Forward if in bounds, else turn around and step back, else turn around in place. */
function walkOrBounce(position: Position, direction: Direction, grid: Grid): CritterMove {
  const forward = oneCellToward(position, direction);
  if (isInBounds(grid, forward.x, forward.y)) {
    return { position: forward, direction };
  }
  const opposite = OPPOSITE_DIRECTION[direction];
  const back = oneCellToward(position, opposite);
  if (isInBounds(grid, back.x, back.y)) {
    return { position: back, direction: opposite };
  }
  return { position: { x: position.x, y: position.y }, direction: opposite };
}

/**
 * A shallow copy, so the move never shares a counters object with the input critter. The
 * fields are numbers, so the copy is Deep_Equal to the original. An own `counters: undefined`
 * stays undefined instead of becoming {}.
 */
function copyCounters(counters: CritterCounters | undefined): CritterCounters | undefined {
  return counters === undefined ? undefined : { ...counters };
}

/**
 * Moves the critter one cell forward. At the grid edge it turns around and moves one cell back
 * in the same beat. When neither cell is in bounds (a 1-wide grid for left/right, or a 1-tall
 * grid for up/down), it stays on a copy of its position and still turns around.
 *
 * The resulting position and direction depend only on the critter's position and direction and
 * on grid.width and grid.height. The rule never reads id, type, counters, or cell contents, so
 * notes stay the job of step(). Positions that are not in bounds (negative, fractional, NaN,
 * Infinity) do not throw; they follow the same three cases. The inputs are never changed.
 *
 * The result has `counters` only when the critter has its own `counters` field.
 */
export const stubMovementRule: MovementRule = (critter, grid) => {
  const move = walkOrBounce(critter.position, critter.direction, grid);
  if (!Object.hasOwn(critter, 'counters')) {
    return move;
  }
  return { ...move, counters: copyCounters(critter.counters) };
};
