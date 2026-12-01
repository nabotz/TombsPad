// Unit tests for moveCritter
// Tests bounce behavior, 1-cell grids, corners, basic movement

import { describe, it, expect } from 'vitest';
import { moveCritter } from '../../../src/core/critters/move.js';
import type { Critter, Grid } from '../../../src/core/critters/types.js';

// Helper to create a test grid
function createGrid(width: number, height: number): Grid {
  const cells = Array.from({ length: width * height }, () => ({
    colorIndex: null as number | null,
  }));
  return { width, height, cells };
}

// Helper to create a test critter
function createCritter(x: number, y: number, direction: Critter['direction']): Critter {
  return {
    id: 1,
    type: 'ghost',
    position: { x, y },
    direction,
  };
}

describe('moveCritter', () => {
  describe('basic movement', () => {
    it('moves up one cell', () => {
      const grid = createGrid(5, 5);
      const critter = createCritter(2, 2, 'up');
      const move = moveCritter(critter, grid);
      expect(move.position).toEqual({ x: 2, y: 1 });
      expect(move.direction).toBe('up');
    });

    it('moves down one cell', () => {
      const grid = createGrid(5, 5);
      const critter = createCritter(2, 2, 'down');
      const move = moveCritter(critter, grid);
      expect(move.position).toEqual({ x: 2, y: 3 });
      expect(move.direction).toBe('down');
    });

    it('moves left one cell', () => {
      const grid = createGrid(5, 5);
      const critter = createCritter(2, 2, 'left');
      const move = moveCritter(critter, grid);
      expect(move.position).toEqual({ x: 1, y: 2 });
      expect(move.direction).toBe('left');
    });

    it('moves right one cell', () => {
      const grid = createGrid(5, 5);
      const critter = createCritter(2, 2, 'right');
      const move = moveCritter(critter, grid);
      expect(move.position).toEqual({ x: 3, y: 2 });
      expect(move.direction).toBe('right');
    });
  });

  describe('boundary bounce (reverse and move back)', () => {
    it('bounces at top edge', () => {
      const grid = createGrid(5, 5);
      const critter = createCritter(2, 0, 'up');
      const move = moveCritter(critter, grid);
      expect(move.position).toEqual({ x: 2, y: 1 }); // Moved down
      expect(move.direction).toBe('down'); // Reversed
    });

    it('bounces at bottom edge', () => {
      const grid = createGrid(5, 5);
      const critter = createCritter(2, 4, 'down');
      const move = moveCritter(critter, grid);
      expect(move.position).toEqual({ x: 2, y: 3 }); // Moved up
      expect(move.direction).toBe('up'); // Reversed
    });

    it('bounces at left edge', () => {
      const grid = createGrid(5, 5);
      const critter = createCritter(0, 2, 'left');
      const move = moveCritter(critter, grid);
      expect(move.position).toEqual({ x: 1, y: 2 }); // Moved right
      expect(move.direction).toBe('right'); // Reversed
    });

    it('bounces at right edge', () => {
      const grid = createGrid(5, 5);
      const critter = createCritter(4, 2, 'right');
      const move = moveCritter(critter, grid);
      expect(move.position).toEqual({ x: 3, y: 2 }); // Moved left
      expect(move.direction).toBe('left'); // Reversed
    });
  });

  describe('1-cell grid', () => {
    it('stays in place on 1x1 grid moving up', () => {
      const grid = createGrid(1, 1);
      const critter = createCritter(0, 0, 'up');
      const move = moveCritter(critter, grid);
      expect(move.position).toEqual({ x: 0, y: 0 }); // Stays in place
      expect(move.direction).toBe('down'); // Direction reversed
    });

    it('stays in place on 1x1 grid moving right', () => {
      const grid = createGrid(1, 1);
      const critter = createCritter(0, 0, 'right');
      const move = moveCritter(critter, grid);
      expect(move.position).toEqual({ x: 0, y: 0 });
      expect(move.direction).toBe('left');
    });

    it('stays in y on 1xN grid moving up', () => {
      const grid = createGrid(1, 5);
      const critter = createCritter(0, 2, 'left');
      const move = moveCritter(critter, grid);
      expect(move.position).toEqual({ x: 0, y: 2 }); // x clamped
      expect(move.direction).toBe('right');
    });

    it('stays in x on Nx1 grid moving up', () => {
      const grid = createGrid(5, 1);
      const critter = createCritter(2, 0, 'up');
      const move = moveCritter(critter, grid);
      expect(move.position).toEqual({ x: 2, y: 0 }); // y clamped
      expect(move.direction).toBe('down');
    });
  });

  describe('corners', () => {
    it('bounces at top-left corner moving up', () => {
      const grid = createGrid(5, 5);
      const critter = createCritter(0, 0, 'up');
      const move = moveCritter(critter, grid);
      expect(move.position).toEqual({ x: 0, y: 1 });
      expect(move.direction).toBe('down');
    });

    it('bounces at top-left corner moving left', () => {
      const grid = createGrid(5, 5);
      const critter = createCritter(0, 0, 'left');
      const move = moveCritter(critter, grid);
      expect(move.position).toEqual({ x: 1, y: 0 });
      expect(move.direction).toBe('right');
    });

    it('bounces at bottom-right corner moving down', () => {
      const grid = createGrid(5, 5);
      const critter = createCritter(4, 4, 'down');
      const move = moveCritter(critter, grid);
      expect(move.position).toEqual({ x: 4, y: 3 });
      expect(move.direction).toBe('up');
    });

    it('bounces at bottom-right corner moving right', () => {
      const grid = createGrid(5, 5);
      const critter = createCritter(4, 4, 'right');
      const move = moveCritter(critter, grid);
      expect(move.position).toEqual({ x: 3, y: 4 });
      expect(move.direction).toBe('left');
    });
  });

  describe('position is always in bounds', () => {
    it('never produces negative x', () => {
      const grid = createGrid(3, 3);
      const critter = createCritter(0, 1, 'left');
      const move = moveCritter(critter, grid);
      expect(move.position.x).toBeGreaterThanOrEqual(0);
    });

    it('never produces x >= width', () => {
      const grid = createGrid(3, 3);
      const critter = createCritter(2, 1, 'right');
      const move = moveCritter(critter, grid);
      expect(move.position.x).toBeLessThan(grid.width);
    });

    it('never produces negative y', () => {
      const grid = createGrid(3, 3);
      const critter = createCritter(1, 0, 'up');
      const move = moveCritter(critter, grid);
      expect(move.position.y).toBeGreaterThanOrEqual(0);
    });

    it('never produces y >= height', () => {
      const grid = createGrid(3, 3);
      const critter = createCritter(1, 2, 'down');
      const move = moveCritter(critter, grid);
      expect(move.position.y).toBeLessThan(grid.height);
    });
  });
});

