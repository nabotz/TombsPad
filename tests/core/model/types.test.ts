// Type-level checks for the shared data model. `tsc` enforces them in `npm run build`,
// because tsconfig.json includes tests/. In Vitest these blocks only need to run and pass.

import { describe, expectTypeOf, it } from 'vitest';
import { SCALE_IDS } from '../../../src/core/model/index';
import type {
  Cell,
  CellSpecial,
  ColorIndex,
  Critter,
  CritterCounters,
  CritterId,
  CritterMove,
  CritterType,
  Direction,
  Grid,
  MovementRule,
  NoteEvent,
  Position,
  ScaleId,
  State,
  StepFunction,
  StepResult,
} from '../../../src/core/model/index';

/**
 * Never called, so nothing is mutated at runtime. Every statement must fail to compile:
 * an unused `@ts-expect-error` directive is itself a tsc error.
 */
function readonlyViolations(
  state: State,
  grid: Grid,
  cell: Cell,
  position: Position,
  critter: Critter,
  counters: CritterCounters,
  note: NoteEvent,
  move: CritterMove,
): void {
  // @ts-expect-error State.version is readonly
  state.version = 2;
  // @ts-expect-error State.grid is readonly
  state.grid = grid;
  // @ts-expect-error State.critters is readonly
  state.critters = [];
  // @ts-expect-error State.scaleId is readonly
  state.scaleId = 'phrygian';
  // @ts-expect-error State.tempo is readonly
  state.tempo = 90;
  // @ts-expect-error State.seed is readonly
  state.seed = 1;
  // @ts-expect-error State.nextCritterId is readonly
  state.nextCritterId = 1;

  // @ts-expect-error Grid.width is readonly
  grid.width = 1;
  // @ts-expect-error Grid.height is readonly
  grid.height = 1;
  // @ts-expect-error Grid.cells is readonly
  grid.cells = [];

  // @ts-expect-error Cell.colorIndex is readonly
  cell.colorIndex = null;
  // @ts-expect-error Cell.special is readonly
  cell.special = 'web';
  // @ts-expect-error Cell.portalPair is readonly
  cell.portalPair = position;

  // @ts-expect-error Position.x is readonly
  position.x = 1;
  // @ts-expect-error Position.y is readonly
  position.y = 1;

  // @ts-expect-error Critter.id is readonly
  critter.id = 1;
  // @ts-expect-error Critter.type is readonly
  critter.type = 'bat';
  // @ts-expect-error Critter.position is readonly
  critter.position = position;
  // @ts-expect-error Critter.direction is readonly
  critter.direction = 'up';
  // @ts-expect-error Critter.counters is readonly
  critter.counters = counters;

  // @ts-expect-error CritterCounters.slowBeatCounter is readonly
  counters.slowBeatCounter = 1;
  // @ts-expect-error CritterCounters.zigzagStep is readonly
  counters.zigzagStep = 1;

  // @ts-expect-error NoteEvent.critterId is readonly
  note.critterId = 1;
  // @ts-expect-error NoteEvent.critterType is readonly
  note.critterType = 'ghost';
  // @ts-expect-error NoteEvent.x is readonly
  note.x = 1;
  // @ts-expect-error NoteEvent.y is readonly
  note.y = 1;
  // @ts-expect-error NoteEvent.colorIndex is readonly
  note.colorIndex = 0;

  // @ts-expect-error CritterMove.position is readonly
  move.position = position;
  // @ts-expect-error CritterMove.direction is readonly
  move.direction = 'down';
  // @ts-expect-error CritterMove.counters is readonly
  move.counters = counters;

  // @ts-expect-error Grid.cells is a ReadonlyArray
  state.grid.cells.push(cell);
  // @ts-expect-error Grid.cells is a ReadonlyArray
  state.grid.cells.pop();
  // @ts-expect-error Grid.cells is a ReadonlyArray
  state.grid.cells.splice(0, 1);
  // @ts-expect-error Grid.cells is a ReadonlyArray
  state.grid.cells.sort();

  // @ts-expect-error State.critters is a ReadonlyArray
  state.critters.push(critter);
  // @ts-expect-error State.critters is a ReadonlyArray
  state.critters.pop();
  // @ts-expect-error State.critters is a ReadonlyArray
  state.critters.splice(0, 1);
  // @ts-expect-error State.critters is a ReadonlyArray
  state.critters.sort();

  // @ts-expect-error SCALE_IDS is readonly
  SCALE_IDS.push('phrygian');
  // @ts-expect-error SCALE_IDS is readonly
  SCALE_IDS.pop();
  // @ts-expect-error SCALE_IDS is readonly
  SCALE_IDS.splice(0, 1);
  // @ts-expect-error SCALE_IDS is readonly
  SCALE_IDS.sort();
}

describe('core-model types', () => {
  it('locks the literal unions and CritterId', () => {
    expectTypeOf<ColorIndex>().toEqualTypeOf<0 | 1 | 2 | 3 | 4 | 5 | 6 | 7>();
    expectTypeOf<CellSpecial>().toEqualTypeOf<'tombstone' | 'web' | 'candle' | 'portal'>();
    expectTypeOf<Direction>().toEqualTypeOf<'up' | 'down' | 'left' | 'right'>();
    expectTypeOf<CritterType>().toEqualTypeOf<'ghost' | 'pumpkin' | 'bat' | 'spider'>();
    expectTypeOf<ScaleId>().toEqualTypeOf<'pentatonic_minor' | 'harmonic_minor' | 'phrygian'>();
    expectTypeOf<CritterId>().toEqualTypeOf<number>();
  });

  it('locks the exact shape of Position, Cell, and Grid', () => {
    expectTypeOf<Position>().toEqualTypeOf<{ readonly x: number; readonly y: number }>();
    expectTypeOf<Cell>().toEqualTypeOf<{
      readonly colorIndex: ColorIndex | null;
      readonly special?: CellSpecial;
      readonly portalPair?: Position;
    }>();
    expectTypeOf<Grid>().toEqualTypeOf<{
      readonly width: number;
      readonly height: number;
      readonly cells: ReadonlyArray<Cell>;
    }>();
  });

  it('locks the exact shape of Critter and CritterCounters', () => {
    expectTypeOf<CritterCounters>().toEqualTypeOf<{
      readonly slowBeatCounter?: number;
      readonly zigzagStep?: number;
    }>();
    expectTypeOf<Critter>().toEqualTypeOf<{
      readonly id: CritterId;
      readonly type: CritterType;
      readonly position: Position;
      readonly direction: Direction;
      readonly counters?: CritterCounters;
    }>();
  });

  it('locks the exact shape of State', () => {
    expectTypeOf<State>().toEqualTypeOf<{
      readonly version: number;
      readonly grid: Grid;
      readonly critters: ReadonlyArray<Critter>;
      readonly scaleId: ScaleId;
      readonly tempo: number;
      readonly seed: number;
      readonly nextCritterId: number;
    }>();
  });

  it('locks NoteEvent, with a colorIndex that does not accept null', () => {
    expectTypeOf<NoteEvent>().toEqualTypeOf<{
      readonly critterId: CritterId;
      readonly critterType: CritterType;
      readonly x: number;
      readonly y: number;
      readonly colorIndex: ColorIndex;
    }>();
    expectTypeOf<null>().not.toExtend<NoteEvent['colorIndex']>();
  });

  it('locks the movement and step function types', () => {
    expectTypeOf<CritterMove>().toEqualTypeOf<{
      readonly position: Position;
      readonly direction: Direction;
      readonly counters?: CritterCounters;
    }>();
    expectTypeOf<MovementRule>().toEqualTypeOf<(critter: Critter, grid: Grid) => CritterMove>();
    expectTypeOf<StepResult>().toEqualTypeOf<{
      readonly state: State;
      readonly notes: ReadonlyArray<NoteEvent>;
    }>();
    expectTypeOf<StepFunction>().toEqualTypeOf<(state: State) => StepResult>();
  });

  it('types SCALE_IDS as a readonly array of ScaleId', () => {
    expectTypeOf(SCALE_IDS).toExtend<ReadonlyArray<ScaleId>>();
    expectTypeOf<(typeof SCALE_IDS)[number]>().toEqualTypeOf<ScaleId>();
  });

  it('rejects writes to readonly fields and arrays (checked by tsc)', () => {
    expectTypeOf(readonlyViolations).toBeFunction();
  });
});
