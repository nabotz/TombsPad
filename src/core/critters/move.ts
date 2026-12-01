// Pure movement logic for critters
// Implements MovementRule pattern: (critter, grid) => CritterMove

import type { Critter, CritterMove, Direction, Grid, Position } from './types.js';
import { cellAt } from './types.js';

/**
 * Move a single critter one cell in its direction, with boundary handling
 * 
 * Boundary behavior:
 * - At an edge, reverse direction and immediately move one cell back
 * - On a 1-cell grid axis, stays in place but direction is still reversed
 * - Never produces out-of-bounds positions
 * 
 * Pure function: no randomness, Date, timers, or side effects
 */
export function moveCritter(critter: Critter, grid: Grid): CritterMove {
  // Calculate next position based on current direction
  const { x, y } = critter.position;
  const nextPos = getNextPosition(x, y, critter.direction);

  // Check if next position is out of bounds
  const outOfBounds =
    nextPos.x < 0 || nextPos.x >= grid.width ||
    nextPos.y < 0 || nextPos.y >= grid.height;

  if (!outOfBounds) {
    // Move is valid, proceed normally
    return {
      position: nextPos,
      direction: critter.direction,
      counters: critter.counters,
    };
  }

  // Hit a boundary: reverse direction and move one cell back
  const reversedDir = reverseDirection(critter.direction);
  const bounceBackPos = getNextPosition(x, y, reversedDir);

  // On a 1-cell grid, stay in place (bounceBackPos may equal original position)
  // Clamp to ensure we never go out of bounds
  const finalPos = {
    x: Math.max(0, Math.min(grid.width - 1, bounceBackPos.x)),
    y: Math.max(0, Math.min(grid.height - 1, bounceBackPos.y)),
  };

  return {
    position: finalPos,
    direction: reversedDir,
    counters: critter.counters,
  };
}

/**
 * Calculate next position in a given direction
 */
function getNextPosition(x: number, y: number, direction: Direction): Position {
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

/**
 * Reverse a direction (180 degrees)
 */
function reverseDirection(direction: Direction): Direction {
  switch (direction) {
    case 'up':
      return 'down';
    case 'down':
      return 'up';
    case 'left':
      return 'right';
    case 'right':
      return 'left';
  }
}

