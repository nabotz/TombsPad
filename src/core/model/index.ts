// Public entry point of the core model. Later modules add their exports here.

export type {
  ColorIndex,
  CellSpecial,
  Direction,
  CritterType,
  ScaleId,
  CritterId,
  Position,
  Cell,
  Grid,
  CritterCounters,
  Critter,
  NoteEvent,
  CritterMove,
  State,
  MovementRule,
  StepFunction,
  StepResult,
} from './types';

export {
  FORMAT_VERSION,
  COLOR_COUNT,
  GRID_MIN_SIZE,
  GRID_MAX_SIZE,
  DEFAULT_GRID_SIZE,
  TEMPO_MIN,
  TEMPO_MAX,
  DEFAULT_TEMPO,
  DEFAULT_SCALE_ID,
  SEED_MAX,
  MAX_CRITTERS,
  SCALE_IDS,
} from './constants';

export { cellAt, isInBounds, withCell } from './grid';

export { isValidState } from './validate';

export { createInitialState } from './state';
export type { CreateInitialStateOptions } from './state';

export { allocateCritterId } from './ids';
export type { AllocateCritterIdResult } from './ids';

export { stubMovementRule } from './stubMovement';

export { createStep, stepWith } from './step';

export { step } from './defaultStep';
