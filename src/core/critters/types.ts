// TEMP: Replace with shared model from src/core/model/
// These types are placeholders until Part C's core-model spec merges
// Aligned with core-model decisions (readonly state, MovementRule pattern, scaleId literals)

/**
 * Type of Halloween creature
 */
export type CritterType = 'ghost' | 'pumpkin' | 'bat' | 'spider';

/**
 * Cardinal direction (no diagonals)
 */
export type Direction = 'up' | 'down' | 'left' | 'right';

/**
 * Grid position coordinates
 */
export interface Position {
  readonly x: number;
  readonly y: number;
}

/**
 * Musical scale identifier
 */
export type ScaleId = 'pentatonic_minor' | 'harmonic_minor' | 'phrygian';

/**
 * A single critter with its state
 */
export interface Critter {
  readonly id: number;
  readonly type: CritterType;
  readonly position: Position;
  readonly direction: Direction;
  /**
   * Optional counters for special behaviors (stretch goals)
   */
  readonly counters?: {
    readonly slowBeatCounter?: number;
    readonly zigzagStep?: number;
  };
}

/**
 * Result of a movement rule: new position, direction, and optional counters
 */
export interface CritterMove {
  readonly position: Position;
  readonly direction: Direction;
  readonly counters?: {
    readonly slowBeatCounter?: number;
    readonly zigzagStep?: number;
  };
}

/**
 * Movement rule function type
 * Pure function: given a critter and grid, returns the next move
 */
export type MovementRule = (critter: Critter, grid: Grid) => CritterMove;

/**
 * A single cell in the grid
 * TEMP: Empty cell is null (not undefined)
 */
export interface Cell {
  readonly colorIndex: number | null; // 0-7 = painted, null = empty
  readonly special?: 'tombstone' | 'web' | 'candle' | 'portal';
}

/**
 * The game grid with flat array
 */
export interface Grid {
  readonly width: number;
  readonly height: number;
  readonly cells: ReadonlyArray<Cell>;
}

/**
 * TEMP helper: Access cell at (x, y) in flat grid
 * Returns undefined for out-of-range, fractional, NaN, or Infinity coordinates
 * Returns null for valid empty cells
 */
export function cellAt(grid: Grid, x: number, y: number): Cell | undefined {
  // Reject non-finite or fractional coordinates
  if (!Number.isFinite(x) || !Number.isFinite(y)) {
    return undefined;
  }
  if (!Number.isInteger(x) || !Number.isInteger(y)) {
    return undefined;
  }
  // Reject out-of-bounds
  if (x < 0 || x >= grid.width || y < 0 || y >= grid.height) {
    return undefined;
  }
  return grid.cells[y * grid.width + x];
}

/**
 * Complete game state (readonly)
 */
export interface GameState {
  readonly version: number; // State format version
  readonly seed: number; // RNG seed for deterministic behavior
  readonly grid: Grid;
  readonly critters: ReadonlyArray<Critter>;
  readonly nextCritterId: number;
  readonly scaleId: ScaleId;
  readonly tempo: number;
}

/**
 * TEMP: Allocate a new critter ID
 * Returns { id, state } with incremented counter
 * Will be replaced by core-model's allocator
 */
export function allocateCritterId(state: GameState): { id: number; state: GameState } {
  return {
    id: state.nextCritterId,
    state: {
      ...state,
      nextCritterId: state.nextCritterId + 1,
    },
  };
}

/**
 * Result of placement logic
 */
export interface PlacementResult {
  readonly success: boolean;
  readonly state: GameState;
  readonly critterId?: number;
  readonly error?: string;
}

