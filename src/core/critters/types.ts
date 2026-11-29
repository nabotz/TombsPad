// TEMP: Replace with shared model from src/core/model/
// These types are placeholders until Part C locks the core-model spec
// Updated to reflect shared model decisions (numeric color indices, flat grid, critter IDs)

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
  x: number;
  y: number;
}

/**
 * A single critter with its state
 */
export interface Critter {
  id: number; // Unique numeric ID assigned from state counter
  type: CritterType;
  position: Position;
  direction: Direction;
  /**
   * Optional counters for special behaviors (stretch goals)
   * - slowBeatCounter: for spider web slow effect (skip every other beat)
   * - zigzagStep: for bat zig-zag pattern
   */
  counters?: {
    slowBeatCounter?: number;
    zigzagStep?: number;
  };
}

/**
 * A single cell in the grid
 * TEMP: Color is numeric index 0-7 (not hex). Null means empty/unpainted.
 * This representation may change when Part C delivers the shared model.
 */
export interface Cell {
  colorIndex: number | null; // 0-7 = painted color index, null = empty/unpainted
  /**
   * Special cell properties (stretch goals)
   */
  special?: 'tombstone' | 'web' | 'candle' | 'portal';
}

/**
 * The game grid
 * TEMP: Flat array representation with helper function
 */
export interface Grid {
  width: number; // default 16
  height: number; // default 16
  cells: Cell[]; // Flat array: index = y * width + x
}

/**
 * TEMP helper: Access cell at (x, y) in flat array
 * Will be replaced by shared model's grid accessor
 */
export function cellAt(grid: Grid, x: number, y: number): Cell | null {
  if (x < 0 || x >= grid.width || y < 0 || y >= grid.height) {
    return null;
  }
  return grid.cells[y * grid.width + x];
}

/**
 * TEMP helper: Set cell at (x, y) in flat array
 * Will be replaced by shared model's grid mutator
 */
export function setCellAt(grid: Grid, x: number, y: number, cell: Cell): void {
  if (x < 0 || x >= grid.width || y < 0 || y >= grid.height) {
    return;
  }
  grid.cells[y * grid.width + x] = cell;
}

/**
 * Complete game state
 */
export interface GameState {
  grid: Grid;
  critters: Critter[];
  nextCritterId: number; // Counter for assigning unique critter IDs
  scaleId: string; // Musical scale identifier (e.g., 'harmonic-minor', 'phrygian')
  tempo: number; // Beats per minute
}

/**
 * Event emitted when a critter triggers a note
 * Only emitted when the cell is painted (colorIndex !== null)
 */
export interface NoteEvent {
  critterId: number;
  critterType: CritterType;
  x: number;
  y: number;
  colorIndex: number; // 0-7, never null (only painted cells emit events)
}

/**
 * Result of movement logic
 */
export interface MovementResult {
  nextState: GameState;
  noteEvents: NoteEvent[]; // In deterministic order (by position in critters array)
}

/**
 * Result of placement logic
 */
export interface PlacementResult {
  success: boolean;
  state: GameState;
  critterId?: number; // ID of the placed critter
  error?: string;
}

