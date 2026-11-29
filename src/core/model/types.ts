// Shared data model for TombsPad. Type-only module.

/** Palette slot 0..7 (COLOR_COUNT values). Hex colors live in render code only. */
export type ColorIndex = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;

/** Stretch-goal cell behaviors. */
export type CellSpecial = 'tombstone' | 'web' | 'candle' | 'portal';

/** 'up' is y - 1 (row 0 at the top), 'left' is x - 1. */
export type Direction = 'up' | 'down' | 'left' | 'right';

export type CritterType = 'ghost' | 'pumpkin' | 'bat' | 'spider';

export type ScaleId = 'pentatonic_minor' | 'harmonic_minor' | 'phrygian';

/** Unique within one State, allocated from State.nextCritterId. */
export type CritterId = number;

/** Zero-based grid coordinates: x is the column, y is the row. */
export interface Position {
  readonly x: number;
  readonly y: number;
}

export interface Cell {
  readonly colorIndex: ColorIndex | null;
  readonly special?: CellSpecial;
  readonly portalPair?: Position;
}

export interface Grid {
  readonly width: number;
  readonly height: number;
  /** Row-major: the cell at (x, y) is at index y * width + x. */
  readonly cells: ReadonlyArray<Cell>;
}

/** Per-critter counters for stretch-goal behaviors. */
export interface CritterCounters {
  readonly slowBeatCounter?: number;
  readonly zigzagStep?: number;
}

export interface Critter {
  readonly id: CritterId;
  readonly type: CritterType;
  readonly position: Position;
  readonly direction: Direction;
  readonly counters?: CritterCounters;
}

/** Emitted when a critter ends a step on a colored cell. */
export interface NoteEvent {
  readonly critterId: CritterId;
  readonly critterType: CritterType;
  readonly x: number;
  readonly y: number;
  readonly colorIndex: ColorIndex;
}

/** Result of a MovementRule for one critter. */
export interface CritterMove {
  readonly position: Position;
  readonly direction: Direction;
  readonly counters?: CritterCounters;
}

/** One full creation. */
export interface State {
  readonly version: number;
  readonly grid: Grid;
  readonly critters: ReadonlyArray<Critter>;
  readonly scaleId: ScaleId;
  readonly tempo: number;
  readonly seed: number;
  readonly nextCritterId: number;
}

export type MovementRule = (critter: Critter, grid: Grid) => CritterMove;

export type StepFunction = (state: State) => StepResult;

export interface StepResult {
  readonly state: State;
  readonly notes: ReadonlyArray<NoteEvent>;
}
