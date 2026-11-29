// Property tests for stepWith and createStep (Requirements 8, 9, and 10).
//
// The helpers at the top are shared by every property in this file. A "table rule" is a
// movement rule that looks up its move by critter.id in a table drawn by fast-check, so the
// properties also cover moves the stub never makes: jumps, any new direction, and counters
// that are added, changed, or dropped. moveTableArb and stateWithTableArb take the Position
// arbitrary as a parameter, so a property can also draw positions outside the grid.

import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  createStep,
  GRID_MIN_SIZE,
  isInBounds,
  isValidState,
  MAX_CRITTERS,
  step,
  stubMovementRule,
} from '../../../src/core/model/index';
import type {
  Cell,
  Critter,
  CritterCounters,
  CritterId,
  CritterMove,
  Grid,
  MovementRule,
  NoteEvent,
  Position,
  State,
  StepFunction,
  StepResult,
} from '../../../src/core/model/index';
import { directionArb, positionArb, stateArb } from './arbitraries';

const NUM_RUNS = 200;

/** Largest width and height of a full State, so MAX_CRITTERS critters build quickly. */
const FULL_GRID_MAX_SIZE = 4;

/** The move a table rule returns for each critter id of one State. */
type MoveTable = ReadonlyMap<CritterId, CritterMove>;

/** Gives the arbitrary for the Position a table rule returns for a critter on `grid`. */
type PositionArbFor = (grid: Grid) => fc.Arbitrary<Position>;

/** The counters part of a move: no key, an own key set to undefined, or counters. */
type CountersField = Pick<CritterMove, 'counters'>;

/** A State and a move table with one move for each of its critters. */
interface StateWithTable {
  readonly state: State;
  readonly table: MoveTable;
}

/**
 * Valid State for step(). Three quarters come from stateArb() (0 to 8 critters on grids of 1 to
 * 16 per side). The other quarter are full: exactly MAX_CRITTERS critters on a grid of at most
 * 4 × 4, so many critters share a cell.
 */
function inputStateArb(): fc.Arbitrary<State> {
  const side = fc.integer({ min: GRID_MIN_SIZE, max: FULL_GRID_MAX_SIZE });
  const full = fc
    .tuple(side, side)
    .chain(([width, height]) =>
      stateArb({ minCritters: MAX_CRITTERS, maxCritters: MAX_CRITTERS, width, height }),
    );
  return fc.oneof({ arbitrary: stateArb(), weight: 3 }, { arbitrary: full, weight: 1 });
}

function isFull(state: State): boolean {
  return state.critters.length === MAX_CRITTERS;
}

/** Integer from 0 to Number.MAX_SAFE_INTEGER, with both ends favored. Never -0. */
function counterValueArb(): fc.Arbitrary<number> {
  return fc.oneof(
    { arbitrary: fc.nat({ max: Number.MAX_SAFE_INTEGER }), weight: 3 },
    { arbitrary: fc.constantFrom(0, Number.MAX_SAFE_INTEGER), weight: 1 },
  );
}

/**
 * Counters that pass Requirement 4.13 and 4.18. Each field is present in about 2 of 3 draws,
 * so `{}` comes up too, and an absent field is left out instead of set to undefined.
 */
function countersArb(): fc.Arbitrary<CritterCounters> {
  const counter = fc.option(counterValueArb(), { nil: null, freq: 3 });
  return fc.tuple(counter, counter).map(([slowBeatCounter, zigzagStep]): CritterCounters => ({
    ...(slowBeatCounter === null ? {} : { slowBeatCounter }),
    ...(zigzagStep === null ? {} : { zigzagStep }),
  }));
}

/**
 * The counters part of a move. Half the draws have valid counters from countersArb. The rest
 * have none: no counters key in 2 of 3, and an own `counters: undefined` in 1 of 3, which
 * step() must treat as no counters (Requirement 8.6).
 */
function countersFieldArb(): fc.Arbitrary<CountersField> {
  return fc.oneof(
    { arbitrary: fc.constant<CountersField>({}), weight: 2 },
    { arbitrary: fc.constant<CountersField>({ counters: undefined }), weight: 1 },
    { arbitrary: countersArb().map((counters): CountersField => ({ counters })), weight: 3 },
  );
}

/** A move for a critter on `grid`: a Position from positionArbFor(grid) and any Direction. */
function moveArb(grid: Grid, positionArbFor: PositionArbFor): fc.Arbitrary<CritterMove> {
  return fc
    .tuple(positionArbFor(grid), directionArb(), countersFieldArb())
    .map(([position, direction, countersField]): CritterMove => ({
      position,
      direction,
      ...countersField,
    }));
}

/**
 * One move for each critter of `state`, keyed by critter id. The ids of a Valid_State are
 * unique, so the table has exactly one entry per critter. Positions come from positionArbFor,
 * which defaults to positionArb: in bounds, integers, and never -0.
 */
function moveTableArb(
  state: State,
  positionArbFor: PositionArbFor = positionArb,
): fc.Arbitrary<MoveTable> {
  const count = state.critters.length;
  return fc
    .array(moveArb(state.grid, positionArbFor), { minLength: count, maxLength: count })
    .map(
      (moves): MoveTable =>
        new Map(
          state.critters.map((critter, i): [CritterId, CritterMove] => [critter.id, moves[i]]),
        ),
    );
}

/**
 * A movement rule that returns `table.get(critter.id)`. It ignores the grid and everything else
 * about the critter. A critter with no entry is a bug in the test, so the rule throws.
 */
function tableRule(table: MoveTable): MovementRule {
  return (critter) => {
    const move = table.get(critter.id);
    if (move === undefined) {
      throw new Error(`no move in the table for critter id ${critter.id}`);
    }
    return move;
  };
}

/**
 * A State from `states` (default inputStateArb()) and a move table drawn for that exact State,
 * so every critter has a move and every Position arbitrary sees the right grid.
 */
function stateWithTableArb(
  positionArbFor: PositionArbFor = positionArb,
  states: fc.Arbitrary<State> = inputStateArb(),
): fc.Arbitrary<StateWithTable> {
  return states.chain((state) =>
    moveTableArb(state, positionArbFor).map((table): StateWithTable => ({ state, table })),
  );
}

/** The keys of a NoteEvent, sorted (Requirement 9.1). */
const NOTE_EVENT_KEYS = ['colorIndex', 'critterId', 'critterType', 'x', 'y'];

/** Integer from 0 to size - 1: a coordinate inside the grid on that axis. */
function insideArb(size: number): fc.Arbitrary<number> {
  return fc.integer({ min: 0, max: size - 1 });
}

/**
 * A coordinate that is not in 0..size - 1 on its axis: one cell past an edge (-1 or size), an
 * integer far outside, a fraction between -1 and size + 1 (so truncating or flooring it would
 * land inside), or NaN, Infinity, or -Infinity.
 */
function offAxisArb(size: number): fc.Arbitrary<number> {
  const farOutside = fc.oneof(
    fc.integer({ min: -1_000_000, max: -2 }),
    fc.integer({ min: size + 1, max: size + 1_000_000 }),
  );
  const fraction = fc
    .tuple(fc.integer({ min: -1, max: size }), fc.integer({ min: 1, max: 99 }))
    .map(([whole, hundredths]) => whole + hundredths / 100);
  return fc.oneof(
    { arbitrary: fc.constantFrom(-1, size), weight: 3 },
    { arbitrary: farOutside, weight: 1 },
    { arbitrary: fraction, weight: 2 },
    {
      arbitrary: fc.constantFrom(Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY),
      weight: 2,
    },
  );
}

/** Position off `grid`: x off, y off, or both, with the other coordinate inside. */
function offGridPositionArb(grid: Grid): fc.Arbitrary<Position> {
  const xOff = offAxisArb(grid.width);
  const yOff = offAxisArb(grid.height);
  return fc
    .oneof(
      fc.tuple(xOff, insideArb(grid.height)),
      fc.tuple(insideArb(grid.width), yOff),
      fc.tuple(xOff, yOff),
    )
    .map(([x, y]): Position => ({ x, y }));
}

/**
 * Position on `grid` with x, y, or both set to -0. Requirement 2.4 counts -0 as 0, so these
 * are in bounds and their cell plays, with the -0 kept in the note.
 */
function minusZeroPositionArb(grid: Grid): fc.Arbitrary<Position> {
  return fc.oneof(
    insideArb(grid.height).map((y): Position => ({ x: -0, y })),
    insideArb(grid.width).map((x): Position => ({ x, y: -0 })),
    fc.constant<Position>({ x: -0, y: -0 }),
  );
}

/** Position of a colored cell of `grid`, or null when every cell is empty. */
function coloredPositionArb(grid: Grid): fc.Arbitrary<Position> | null {
  const colored = grid.cells.flatMap((cell, i): Position[] =>
    cell.colorIndex === null ? [] : [{ x: i % grid.width, y: Math.floor(i / grid.width) }],
  );
  return colored.length === 0 ? null : fc.constantFrom(...colored);
}

/**
 * Any Position a movement rule might return for a critter on `grid`. About 6 in 10 draws are
 * in bounds: positionArb(grid), a colored cell (weighted so notes come up often), or a -0
 * coordinate. The rest are off the grid from offGridPositionArb. On a grid with no colored
 * cell, the colored option is left out.
 */
function anyPositionArb(grid: Grid): fc.Arbitrary<Position> {
  const colored = coloredPositionArb(grid);
  const options: fc.WeightedArbitrary<Position>[] = [
    { arbitrary: positionArb(grid), weight: 2 },
    ...(colored === null ? [] : [{ arbitrary: colored, weight: 3 }]),
    { arbitrary: minusZeroPositionArb(grid), weight: 1 },
    { arbitrary: offGridPositionArb(grid), weight: 4 },
  ];
  return fc.oneof(...options);
}

/**
 * The cell index 0..size - 1 that `v` names, or -1 when it names none. Checks membership in the
 * integer range one value at a time with ===, so fractions, NaN, and ±Infinity match nothing,
 * and -0 matches 0 as Requirement 2.4 says. It does not use isInBounds or cellAt, so the
 * oracle does not trust the code under test.
 */
function oracleCoordinate(v: number, size: number): number {
  for (let i = 0; i < size; i += 1) {
    if (v === i) {
      return i;
    }
  }
  return -1;
}

/** The cell of `grid` at `position` (read at y * width + x), or undefined when it is off. */
function oracleCell(grid: Grid, position: Position): Cell | undefined {
  const column = oracleCoordinate(position.x, grid.width);
  const row = oracleCoordinate(position.y, grid.height);
  return column < 0 || row < 0 ? undefined : grid.cells[row * grid.width + column];
}

/**
 * The notes Requirement 9.8 asks for: one per critter of `next` whose position is in bounds on a
 * colored cell of the input `grid`, in critter order, each with exactly the five NoteEvent
 * keys. x and y are the critter's position as is, so a -0 stays -0.
 */
function expectedNotes(next: State, grid: Grid): NoteEvent[] {
  const notes: NoteEvent[] = [];
  for (const critter of next.critters) {
    const cell = oracleCell(grid, critter.position);
    if (cell !== undefined && cell.colorIndex !== null) {
      const { x, y } = critter.position;
      notes.push({
        critterId: critter.id,
        critterType: critter.type,
        x,
        y,
        colorIndex: cell.colorIndex,
      });
    }
  }
  return notes;
}

/**
 * The next critters Requirements 8.5, 8.6, and 8.10 ask for: `id` and `type` from the input
 * critter, and `position`, `direction`, and `counters` from its move, with no counters key when
 * the move's counters are missing or undefined. This holds for moves off the grid too.
 */
function expectedNextCritters(state: State, rule: MovementRule): Critter[] {
  return state.critters.map((critter): Critter => {
    const { position, direction, counters } = rule(critter, state.grid);
    const base: Critter = { id: critter.id, type: critter.type, position, direction };
    return counters === undefined ? base : { ...base, counters };
  });
}

/** How often each case of Property 16 came up over one fc.assert run. */
interface NoteCoverage {
  runsWithNotes: number;
  runsWithoutNotes: number;
  runsWithoutNotesWithCritters: number;
  runsWithTwoNotesOnOneCell: number;
  emptyCellLandings: number;
  offGridMoves: number;
  minusZeroNotes: number;
}

function emptyNoteCoverage(): NoteCoverage {
  return {
    runsWithNotes: 0,
    runsWithoutNotes: 0,
    runsWithoutNotesWithCritters: 0,
    runsWithTwoNotesOnOneCell: 0,
    emptyCellLandings: 0,
    offGridMoves: 0,
    minusZeroNotes: 0,
  };
}

/**
 * The body of Property 16 for one State and rule: step does not throw (Requirements 8.10 and
 * 9.7), every next critter is built from its move (8.10), and the notes are exactly the ones
 * the oracle computes from the next State and the input grid (9.2 to 9.9). Adds what came up
 * to `coverage`.
 */
function checkNotes(state: State, rule: MovementRule, coverage: NoteCoverage): void {
  // The generator itself must give what the property is about.
  expect(isValidState(state)).toBe(true);

  const stepFn = createStep(rule);
  expect(() => stepFn(state)).not.toThrow();
  const { state: next, notes } = stepFn(state);

  expect(next.critters).toStrictEqual(expectedNextCritters(state, rule));
  expect(notes).toStrictEqual(expectedNotes(next, state.grid));
  for (const note of notes) {
    expect(Object.keys(note).sort()).toStrictEqual(NOTE_EVENT_KEYS);
  }

  if (notes.length > 0) {
    coverage.runsWithNotes += 1;
  } else {
    coverage.runsWithoutNotes += 1;
    if (state.critters.length > 0) {
      coverage.runsWithoutNotesWithCritters += 1;
    }
  }
  const notesPerCell = new Map<string, number>();
  for (const { x, y } of notes) {
    const key = `${x},${y}`; // -0 prints as 0, so it counts as the same cell
    notesPerCell.set(key, (notesPerCell.get(key) ?? 0) + 1);
    if (Object.is(x, -0) || Object.is(y, -0)) {
      coverage.minusZeroNotes += 1;
    }
  }
  if ([...notesPerCell.values()].some((count) => count >= 2)) {
    coverage.runsWithTwoNotesOnOneCell += 1;
  }
  for (const critter of next.critters) {
    const cell = oracleCell(state.grid, critter.position);
    if (cell === undefined) {
      coverage.offGridMoves += 1;
    } else if (cell.colorIndex === null) {
      coverage.emptyCellLandings += 1;
    }
  }
}

/** How often each case of Property 17 came up over one fc.assert run. */
interface DeterminismCoverage {
  runsWithNotes: number;
  runsWhereAAndBDiffer: number;
}

function emptyDeterminismCoverage(): DeterminismCoverage {
  return { runsWithNotes: 0, runsWhereAAndBDiffer: 0 };
}

/**
 * A few numbers of a Step_Result. When two summaries differ, the results are not Deep_Equal.
 * Equal summaries say nothing, so this only counts pairs that surely differ.
 */
function resultSummary({ state, notes }: StepResult): string {
  const { grid, tempo, seed, critters } = state;
  return [grid.width, grid.height, tempo, seed, critters.length, notes.length].join(',');
}

/**
 * The body of Property 17 for one pair of States. Every call goes to the same `stepFn`, so
 * anything it kept between calls would change a later result: `a` twice in a row and a JSON
 * copy of `a` (Requirement 10.1), then `b`, then `a` again (10.9). Each result is compared with
 * a structuredClone of the first one, taken right after that call, so a later call that changed
 * the first result or the input it shares objects with (such as `grid`) is caught too. Adds what
 * came up to `coverage`.
 */
function checkDeterminism(
  stepFn: StepFunction,
  a: State,
  b: State,
  coverage: DeterminismCoverage,
): void {
  // The generator itself must give what the property is about.
  expect(isValidState(a)).toBe(true);
  expect(isValidState(b)).toBe(true);
  // Valid_State has no -0, NaN, or undefined field, so the JSON copy is exact: a separate
  // object tree that is Deep_Equal to `a`.
  const aCopy = JSON.parse(JSON.stringify(a)) as State;
  expect(aCopy).toStrictEqual(a);

  const expected = structuredClone(stepFn(a));
  expect(stepFn(a)).toStrictEqual(expected);
  expect(stepFn(aCopy)).toStrictEqual(expected);
  const forB = stepFn(b);
  expect(stepFn(a)).toStrictEqual(expected);

  if (expected.notes.length > 0) {
    coverage.runsWithNotes += 1;
  }
  if (resultSummary(forB) !== resultSummary(expected)) {
    coverage.runsWhereAAndBDiffer += 1;
  }
}

/**
 * Freezes `value` and every object and array inside it with Object.freeze, and returns `value`.
 * It walks all own keys, string and symbol, so array elements are frozen too. The `seen` set
 * stops at cycles; a Valid_State has none, but the helper then works on any value.
 */
function deepFreeze<T>(value: T): T {
  freezeTree(value, new WeakSet<object>());
  return value;
}

function freezeTree(value: unknown, seen: WeakSet<object>): void {
  if (typeof value !== 'object' || value === null || seen.has(value)) {
    return;
  }
  seen.add(value);
  for (const key of Reflect.ownKeys(value)) {
    freezeTree(Reflect.get(value, key), seen);
  }
  Object.freeze(value);
}

/**
 * The path of every object and array of `state` that is not frozen. It checks all the objects
 * and arrays a Valid_State has: the State, its grid, the cells array, each cell and its
 * portalPair, the critters array, and each critter with its position and counters. An empty
 * list means deepFreeze reached all of them. The parts are listed by hand instead of walked
 * like deepFreeze does, so this check cannot share a bug with the helper it checks.
 */
function unfrozenParts(state: State): string[] {
  const parts: [string, object][] = [
    ['state', state],
    ['state.grid', state.grid],
    ['state.grid.cells', state.grid.cells],
    ['state.critters', state.critters],
  ];
  state.grid.cells.forEach((cell, i) => {
    parts.push([`state.grid.cells[${i}]`, cell]);
    if (cell.portalPair !== undefined) {
      parts.push([`state.grid.cells[${i}].portalPair`, cell.portalPair]);
    }
  });
  state.critters.forEach((critter, i) => {
    parts.push([`state.critters[${i}]`, critter]);
    parts.push([`state.critters[${i}].position`, critter.position]);
    if (critter.counters !== undefined) {
      parts.push([`state.critters[${i}].counters`, critter.counters]);
    }
  });
  return parts.filter(([, part]) => !Object.isFrozen(part)).map(([path]) => path);
}

/** How often each case of Property 18 came up over one fc.assert run. */
interface FreezeCoverage {
  runsWithCritters: number;
  runsWithNotes: number;
  frozenPortalPairs: number;
  frozenCounters: number;
}

function emptyFreezeCoverage(): FreezeCoverage {
  return { runsWithCritters: 0, runsWithNotes: 0, frozenPortalPairs: 0, frozenCounters: 0 };
}

/**
 * The body of Property 18 for one State. Takes two structuredClone copies of `state` and
 * freezes one with deepFreeze, then checks that every object and array of that copy is frozen
 * and that both copies are still Deep_Equal. Calling `stepFn` with the frozen copy must not
 * throw, and its result must be Deep_Equal to the result for the plain copy (Requirement 10.2).
 * step.ts is an ES module and runs in strict mode, so any write to the frozen input would throw
 * a TypeError here. Adds what came up to `coverage`.
 */
function checkFrozen(stepFn: StepFunction, state: State, coverage: FreezeCoverage): void {
  // The generator itself must give what the property is about.
  expect(isValidState(state)).toBe(true);

  const plain = structuredClone(state);
  const frozen = deepFreeze(structuredClone(state));
  expect(unfrozenParts(frozen)).toStrictEqual([]);
  expect(frozen).toStrictEqual(plain);

  expect(() => stepFn(frozen)).not.toThrow();
  const fromFrozen = stepFn(frozen);
  expect(fromFrozen).toStrictEqual(stepFn(plain));

  if (frozen.critters.length > 0) {
    coverage.runsWithCritters += 1;
  }
  if (fromFrozen.notes.length > 0) {
    coverage.runsWithNotes += 1;
  }
  coverage.frozenPortalPairs += frozen.grid.cells.filter(
    (cell) => cell.portalPair !== undefined,
  ).length;
  coverage.frozenCounters += frozen.critters.filter(
    (critter) => critter.counters !== undefined,
  ).length;
}

describe('step properties', () => {
  // **Validates: Requirements 8.9**
  it('Feature: core-model, Property 15: step menghasilkan State berikutnya yang valid (createStep(stubMovementRule))', () => {
    const stepWithStub = createStep(stubMovementRule);
    let runsWithCritters = 0;
    let runsFull = 0;
    let crittersWithCounters = 0;
    let crittersWithoutCounters = 0;

    fc.assert(
      fc.property(inputStateArb(), (state) => {
        // The generator itself must give what the property is about.
        expect(isValidState(state)).toBe(true);
        if (state.critters.length > 0) {
          runsWithCritters += 1;
        }
        if (isFull(state)) {
          runsFull += 1;
        }
        for (const critter of state.critters) {
          if (Object.hasOwn(critter, 'counters')) {
            crittersWithCounters += 1;
          } else {
            crittersWithoutCounters += 1;
          }
        }

        const { state: next } = stepWithStub(state);
        expect(isValidState(next)).toBe(true);
      }),
      { numRuns: NUM_RUNS },
    );

    // States with critters, including full ones, must have come up, and the stub must have
    // carried counters over for some critters and left them out for others.
    expect(runsWithCritters).toBeGreaterThan(0);
    expect(runsFull).toBeGreaterThan(0);
    expect(crittersWithCounters).toBeGreaterThan(0);
    expect(crittersWithoutCounters).toBeGreaterThan(0);
  });

  // **Validates: Requirements 8.12**
  it('Feature: core-model, Property 15: step menghasilkan State berikutnya yang valid (createStep dengan rule uji dari tabel per critter.id: Position In_Bounds, Direction apa pun, counters sah atau tidak ada)', () => {
    let runsWithCritters = 0;
    let runsFull = 0;
    let movesWithCounters = 0;
    let movesWithEmptyCounters = 0;
    let movesWithoutCountersKey = 0;
    let movesWithUndefinedCounters = 0;

    fc.assert(
      fc.property(stateWithTableArb(), ({ state, table }) => {
        // The generator itself must give what the property is about: a Valid_State, and one
        // move per critter with a Position in bounds and without -0 (Requirement 8.12).
        expect(isValidState(state)).toBe(true);
        expect(table.size).toBe(state.critters.length);
        if (state.critters.length > 0) {
          runsWithCritters += 1;
        }
        if (isFull(state)) {
          runsFull += 1;
        }
        for (const move of table.values()) {
          const { x, y } = move.position;
          expect(isInBounds(state.grid, x, y)).toBe(true);
          expect(Object.is(x, -0) || Object.is(y, -0)).toBe(false);
          if (!Object.hasOwn(move, 'counters')) {
            movesWithoutCountersKey += 1;
          } else if (move.counters === undefined) {
            movesWithUndefinedCounters += 1;
          } else {
            movesWithCounters += 1;
            if (Object.keys(move.counters).length === 0) {
              movesWithEmptyCounters += 1;
            }
          }
        }

        const { state: next } = createStep(tableRule(table))(state);
        expect(isValidState(next)).toBe(true);
      }),
      { numRuns: NUM_RUNS },
    );

    // States with critters, including full ones, must have come up. The table rules must have
    // returned moves with counters (some of them `{}`) and moves without: with no counters key
    // and with an own counters key set to undefined.
    expect(runsWithCritters).toBeGreaterThan(0);
    expect(runsFull).toBeGreaterThan(0);
    expect(movesWithCounters).toBeGreaterThan(0);
    expect(movesWithEmptyCounters).toBeGreaterThan(0);
    expect(movesWithoutCountersKey).toBeGreaterThan(0);
    expect(movesWithUndefinedCounters).toBeGreaterThan(0);
  });

  // **Validates: Requirements 9.2, 9.3, 9.4, 9.5, 9.6, 9.8, 9.9**
  it('Feature: core-model, Property 16: notes sepadan dengan critter pada cell berwarna (createStep(stubMovementRule))', () => {
    const coverage = emptyNoteCoverage();

    fc.assert(
      fc.property(inputStateArb(), (state) => {
        checkNotes(state, stubMovementRule, coverage);
      }),
      { numRuns: NUM_RUNS },
    );

    // Notes must have come up, some runs with two or more on one cell (full States), some
    // critters must have landed on empty cells, and some runs must have had no notes. The
    // stub never leaves the grid from a Valid_State (Requirement 7.7), so off-grid moves are
    // covered by the table rule below.
    expect(coverage.runsWithNotes).toBeGreaterThan(0);
    expect(coverage.runsWithTwoNotesOnOneCell).toBeGreaterThan(0);
    expect(coverage.emptyCellLandings).toBeGreaterThan(0);
    expect(coverage.runsWithoutNotes).toBeGreaterThan(0);
  });

  // **Validates: Requirements 9.2, 9.3, 9.4, 9.5, 9.6, 9.7, 9.8, 9.9, 8.10**
  it('Feature: core-model, Property 16: notes sepadan dengan critter pada cell berwarna (createStep dengan rule uji dari tabel per critter.id: Position sembarang, termasuk tepat di luar tepi, negatif, pecahan, NaN, Infinity, dan -0)', () => {
    const coverage = emptyNoteCoverage();

    fc.assert(
      fc.property(stateWithTableArb(anyPositionArb), ({ state, table }) => {
        checkNotes(state, tableRule(table), coverage);
      }),
      { numRuns: NUM_RUNS },
    );

    // Notes must have come up, including ones at a -0 coordinate and runs with two or more on
    // one cell. Critters must have landed on empty cells and off the grid, and some runs with
    // critters must have had no notes at all (Requirement 9.9).
    expect(coverage.runsWithNotes).toBeGreaterThan(0);
    expect(coverage.minusZeroNotes).toBeGreaterThan(0);
    expect(coverage.runsWithTwoNotesOnOneCell).toBeGreaterThan(0);
    expect(coverage.emptyCellLandings).toBeGreaterThan(0);
    expect(coverage.offGridMoves).toBeGreaterThan(0);
    expect(coverage.runsWithoutNotes).toBeGreaterThan(0);
    expect(coverage.runsWithoutNotesWithCritters).toBeGreaterThan(0);
  });

  // **Validates: Requirements 10.1, 10.9**
  it('Feature: core-model, Property 17: step deterministik dan tanpa state lintas-panggilan (createStep(stubMovementRule))', () => {
    const coverage = emptyDeterminismCoverage();

    fc.assert(
      fc.property(inputStateArb(), inputStateArb(), (a, b) => {
        // A new Step_Function per run, shared by every call in the run, so a failing run can
        // be replayed from its a and b alone.
        checkDeterminism(createStep(stubMovementRule), a, b, coverage);
      }),
      { numRuns: NUM_RUNS },
    );

    // Notes must have come up, and b must have given a different result from a in some runs;
    // otherwise calling with b in between could not have changed anything.
    expect(coverage.runsWithNotes).toBeGreaterThan(0);
    expect(coverage.runsWhereAAndBDiffer).toBeGreaterThan(0);
  });

  // **Validates: Requirements 10.1, 10.9**
  it('Feature: core-model, Property 17: step deterministik dan tanpa state lintas-panggilan (step dari index.ts)', () => {
    const coverage = emptyDeterminismCoverage();

    fc.assert(
      fc.property(inputStateArb(), inputStateArb(), (a, b) => {
        // step is one module-level function, so it is also shared across runs.
        checkDeterminism(step, a, b, coverage);
      }),
      { numRuns: NUM_RUNS },
    );

    expect(coverage.runsWithNotes).toBeGreaterThan(0);
    expect(coverage.runsWhereAAndBDiffer).toBeGreaterThan(0);
  });

  // **Validates: Requirements 10.2**
  it('Feature: core-model, Property 18: step bekerja pada input yang dibekukan (createStep(stubMovementRule))', () => {
    const stepWithStub = createStep(stubMovementRule);
    const coverage = emptyFreezeCoverage();

    fc.assert(
      fc.property(inputStateArb(), (state) => {
        checkFrozen(stepWithStub, state, coverage);
      }),
      { numRuns: NUM_RUNS },
    );

    // States with critters must have come up, with notes in some runs, and the frozen trees
    // must have held portalPairs and counters, so every kind of nested object was frozen.
    expect(coverage.runsWithCritters).toBeGreaterThan(0);
    expect(coverage.runsWithNotes).toBeGreaterThan(0);
    expect(coverage.frozenPortalPairs).toBeGreaterThan(0);
    expect(coverage.frozenCounters).toBeGreaterThan(0);
  });

  // **Validates: Requirements 10.2**
  it('Feature: core-model, Property 18: step bekerja pada input yang dibekukan (createStep dengan rule uji dari tabel per critter.id; hanya State yang dibekukan, bukan Critter_Move dari rule)', () => {
    const coverage = emptyFreezeCoverage();

    fc.assert(
      fc.property(stateWithTableArb(anyPositionArb), ({ state, table }) => {
        // The rule only reads critter.id, so the same table serves the frozen copy and the
        // plain copy, whose critters have the same ids.
        checkFrozen(createStep(tableRule(table)), state, coverage);
      }),
      { numRuns: NUM_RUNS },
    );

    expect(coverage.runsWithCritters).toBeGreaterThan(0);
    expect(coverage.runsWithNotes).toBeGreaterThan(0);
    expect(coverage.frozenPortalPairs).toBeGreaterThan(0);
    expect(coverage.frozenCounters).toBeGreaterThan(0);
  });

  /** What the throwing test rule of Property 19 throws: a new Error, a plain object, or a string. */
  type ThrownKind = 'Error' | 'object' | 'string';

  /**
   * One run of Property 19. On the 'stub' and 'table' paths the call returns. On the 'throw'
   * path the test rule returns the move from `table` for critters 0 to k − 1 and throws at
   * critter k.
   */
  type NoMutationCase =
    | { readonly path: 'stub'; readonly state: State }
    | { readonly path: 'table'; readonly state: State; readonly table: MoveTable }
    | {
        readonly path: 'throw';
        readonly state: State;
        readonly table: MoveTable;
        readonly k: number;
        readonly thrownKind: ThrownKind;
      };

  /** What a call did: returned a Step_Result or threw a value. */
  type CallOutcome =
    | { readonly threw: false; readonly result: StepResult }
    | { readonly threw: true; readonly thrown: unknown };

  /**
   * A 'throw' case: a State from inputStateArb with at least one critter, a move table for it,
   * an index k of one of its critters, and what to throw there. k is 0 or the last index in
   * about half the draws, so both ends come up often, and spread over the whole list in the
   * other half. An Error is drawn as often as a plain object and a string together.
   */
  function throwCaseArb(): fc.Arbitrary<NoMutationCase> {
    return inputStateArb()
      .filter((state) => state.critters.length > 0)
      .chain((state) => {
        const last = state.critters.length - 1;
        return fc
          .tuple(
            moveTableArb(state),
            fc.oneof(fc.constantFrom(0, last), fc.integer({ min: 0, max: last })),
            fc.oneof(
              { arbitrary: fc.constant<ThrownKind>('Error'), weight: 1 },
              { arbitrary: fc.constantFrom<ThrownKind>('object', 'string'), weight: 1 },
            ),
          )
          .map(([table, k, thrownKind]): NoMutationCase => ({
            path: 'throw',
            state,
            table,
            k,
            thrownKind,
          }));
      });
  }

  /**
   * A case for Property 19. A quarter of the runs use the stub on a State from inputStateArb, a
   * quarter use a table rule with Positions from anyPositionArb (in bounds, -0, and off the
   * grid), and half take the throw path.
   */
  function noMutationCaseArb(): fc.Arbitrary<NoMutationCase> {
    return fc.oneof(
      {
        arbitrary: inputStateArb().map((state): NoMutationCase => ({ path: 'stub', state })),
        weight: 1,
      },
      {
        arbitrary: stateWithTableArb(anyPositionArb).map(({ state, table }): NoMutationCase => ({
          path: 'table',
          state,
          table,
        })),
        weight: 1,
      },
      { arbitrary: throwCaseArb(), weight: 2 },
    );
  }

  /**
   * A value made fresh for one call, so `toBe` can only pass for the very value the rule threw.
   * A string is a primitive and is compared by value, which is as strict as `toBe` gets for it.
   */
  function newThrownValue(kind: ThrownKind, k: number): unknown {
    switch (kind) {
      case 'Error':
        return new Error(`test rule throws at critter ${k}`);
      case 'object':
        return { reason: 'test rule throws a plain object', k };
      case 'string':
        return `test rule throws a string at critter ${k}`;
    }
  }

  function outcomeOf(call: () => StepResult): CallOutcome {
    try {
      return { threw: false, result: call() };
    } catch (thrown) {
      return { threw: true, thrown };
    }
  }

  /**
   * The success path of Property 19 for one State and rule. Calls createStep(rule) with `state`,
   * then again with a rule that records the critter and grid it is handed and passes the call
   * on to `rule`. After each call `state` must be Deep_Equal to a structuredClone taken before
   * the first one (Requirement 10.3). The recorded objects must also still match that copy: the
   * rule holds on to them, so step must not have changed what it handed out, whether those are
   * the input's own objects (where `state` already shows any change) or copies of them.
   */
  function checkUnchangedAfterReturn(rule: MovementRule, state: State): void {
    // The generator itself must give what the property is about.
    expect(isValidState(state)).toBe(true);
    // structuredClone keeps -0 and NaN, and toStrictEqual compares numbers with Object.is.
    const before = structuredClone(state);

    createStep(rule)(state);
    expect(state).toStrictEqual(before);

    const received: [Critter, Grid][] = [];
    const recordingRule: MovementRule = (critter, grid) => {
      received.push([critter, grid]);
      return rule(critter, grid);
    };
    createStep(recordingRule)(state);
    expect(state).toStrictEqual(before);
    expect(received).toHaveLength(before.critters.length);
    received.forEach(([critter, grid], i) => {
      expect(critter).toStrictEqual(before.critters[i]);
      expect(grid).toStrictEqual(before.grid);
    });
  }

  /**
   * The throw path of Property 19 for one State. The test rule returns the move from `table`
   * for every critter before critter k and throws a fresh value at critter k, found by id (the
   * ids of a Valid_State are unique). The call must throw that exact value (Requirements 6.7
   * and 8.11), the rule must have run exactly k + 1 times, so step stopped at the throw, and
   * `state` must be Deep_Equal to a structuredClone taken before the call (Requirement 10.3).
   */
  function checkUnchangedAfterThrow(
    state: State,
    table: MoveTable,
    k: number,
    kind: ThrownKind,
  ): void {
    // The generator itself must give what the property is about.
    expect(isValidState(state)).toBe(true);
    expect(k).toBeGreaterThanOrEqual(0);
    expect(k).toBeLessThan(state.critters.length);
    const before = structuredClone(state);

    const thrown = newThrownValue(kind, k);
    const throwAtId = state.critters[k].id;
    const moveFromTable = tableRule(table);
    let calls = 0;
    const throwingRule: MovementRule = (critter, grid) => {
      calls += 1;
      if (critter.id === throwAtId) {
        throw thrown;
      }
      return moveFromTable(critter, grid);
    };

    const outcome = outcomeOf(() => createStep(throwingRule)(state));
    if (!outcome.threw) {
      return expect.unreachable(`step returned instead of rethrowing at critter ${k}`);
    }
    expect(outcome.thrown).toBe(thrown);
    expect(calls).toBe(k + 1);
    expect(state).toStrictEqual(before);
  }

  // **Validates: Requirements 6.7, 8.11, 10.3**
  it('Feature: core-model, Property 19: Semua fungsi inti tidak mengubah argumennya (bagian step: createStep(stubMovementRule), createStep dengan rule uji dari tabel per critter.id dengan Position sembarang, dan createStep dengan rule uji yang melempar Error, objek biasa, atau string di Critter ke-k)', () => {
    let stubRunsWithCritters = 0;
    let tableRunsWithCritters = 0;
    let throwRuns = 0;
    let throwsAtFirstOfMany = 0;
    let throwsAtLastOfMany = 0;
    const thrownKinds = new Set<ThrownKind>();

    fc.assert(
      fc.property(noMutationCaseArb(), (testCase) => {
        switch (testCase.path) {
          case 'stub':
            if (testCase.state.critters.length > 0) {
              stubRunsWithCritters += 1;
            }
            checkUnchangedAfterReturn(stubMovementRule, testCase.state);
            break;
          case 'table':
            if (testCase.state.critters.length > 0) {
              tableRunsWithCritters += 1;
            }
            checkUnchangedAfterReturn(tableRule(testCase.table), testCase.state);
            break;
          case 'throw': {
            const { state, table, k, thrownKind } = testCase;
            const last = state.critters.length - 1;
            throwRuns += 1;
            if (last > 0 && k === 0) {
              throwsAtFirstOfMany += 1;
            }
            if (last > 0 && k === last) {
              throwsAtLastOfMany += 1;
            }
            thrownKinds.add(thrownKind);
            checkUnchangedAfterThrow(state, table, k, thrownKind);
            break;
          }
        }
      }),
      { numRuns: NUM_RUNS },
    );

    // Both paths must have come up: calls that return, with the stub and with a table rule,
    // each on States with critters so the rule ran, and calls whose rule throws. The throw
    // must have hit the first critter and the last one of States with two or more critters,
    // so a throw came both before any move and after all the others, and the rule must have
    // thrown an Error, a plain object, and a string.
    expect(stubRunsWithCritters).toBeGreaterThan(0);
    expect(tableRunsWithCritters).toBeGreaterThan(0);
    expect(throwRuns).toBeGreaterThan(0);
    expect(throwsAtFirstOfMany).toBeGreaterThan(0);
    expect(throwsAtLastOfMany).toBeGreaterThan(0);
    expect([...thrownKinds].sort()).toStrictEqual(['Error', 'object', 'string']);
  });

  /** Longest chain of Property 20: n goes from 1 to 50 (Requirement 10.8). */
  const MAX_CHAIN_LENGTH = 50;

  /** Most critters of a crowded State in Property 20. */
  const CROWDED_MAX_CRITTERS = 16;

  /** The notes of every beat of a chain, in beat order, and the State after the last beat. */
  interface ChainResult {
    readonly notesPerBeat: readonly (readonly NoteEvent[])[];
    readonly finalState: State;
  }

  /**
   * A Valid_State to chain steps from. Three quarters come from stateArb() (0 to 8 critters on
   * grids of 1 to 16 per side). The other quarter are crowded: 9 to 16 critters on a grid of
   * at most 4 × 4, so critters share cells and bounce at the edges often. Unlike
   * inputStateArb, no State has MAX_CRITTERS critters, which keeps 50-beat chains fast.
   */
  function chainStateArb(): fc.Arbitrary<State> {
    const side = fc.integer({ min: GRID_MIN_SIZE, max: FULL_GRID_MAX_SIZE });
    const crowded = fc
      .tuple(side, side)
      .chain(([width, height]) =>
        stateArb({ minCritters: 9, maxCritters: CROWDED_MAX_CRITTERS, width, height }),
      );
    return fc.oneof({ arbitrary: stateArb(), weight: 3 }, { arbitrary: crowded, weight: 1 });
  }

  /**
   * A chain length from 1 to 50. Most are short: 3 in 5 draws are 1 to 8. One in 5 is spread
   * over the whole range, and 1 in 5 is exactly 1 or 50, so both ends come up in every run.
   */
  function chainLengthArb(): fc.Arbitrary<number> {
    return fc.oneof(
      { arbitrary: fc.integer({ min: 1, max: 8 }), weight: 3 },
      { arbitrary: fc.integer({ min: 1, max: MAX_CHAIN_LENGTH }), weight: 1 },
      { arbitrary: fc.constantFrom(1, MAX_CHAIN_LENGTH), weight: 1 },
    );
  }

  /**
   * Calls `stepFn` n times from `start`, feeding the State of each beat into the next call, and
   * returns the notes of every beat and the last State. Every State along the way must be a
   * Valid_State. The stub keeps them valid (Property 15), so this is a cheap check that every
   * beat of the chain starts from the kind of input Requirement 10.8 is about.
   */
  function runChain(stepFn: StepFunction, start: State, n: number): ChainResult {
    const notesPerBeat: (readonly NoteEvent[])[] = [];
    let state = start;
    for (let beat = 0; beat < n; beat += 1) {
      const result = stepFn(state);
      expect(isValidState(result.state)).toBe(true);
      notesPerBeat.push(result.notes);
      state = result.state;
    }
    return { notesPerBeat, finalState: state };
  }

  // **Validates: Requirements 10.8**
  it('Feature: core-model, Property 20: Rantai n step deterministik (createStep(stubMovementRule), n dari 1 sampai 50, dijalankan dari s lalu dari structuredClone(s) dengan Step_Function baru)', () => {
    let runsWithShortestChain = 0;
    let runsWithLongestChain = 0;
    let runsWithNotesOnManyBeats = 0;

    fc.assert(
      fc.property(chainStateArb(), chainLengthArb(), (state, n) => {
        // The generators themselves must give what the property is about.
        expect(isValidState(state)).toBe(true);
        expect(Number.isInteger(n) && n >= 1 && n <= MAX_CHAIN_LENGTH).toBe(true);
        // structuredClone gives a separate object tree, so the two chains share no input
        // objects. Anything that makes them differ must be kept between calls by createStep,
        // the stub, or a module.
        const copy = structuredClone(state);
        expect(copy).toStrictEqual(state);

        // The first chain is snapshotted right after it ends, so the second chain cannot pass
        // by changing the results of the first.
        const expected = structuredClone(runChain(createStep(stubMovementRule), state, n));
        const again = runChain(createStep(stubMovementRule), copy, n);
        expect(again.notesPerBeat).toHaveLength(n);
        expect(again.notesPerBeat).toStrictEqual(expected.notesPerBeat);
        expect(again.finalState).toStrictEqual(expected.finalState);

        if (n === 1) {
          runsWithShortestChain += 1;
        }
        if (n === MAX_CHAIN_LENGTH) {
          runsWithLongestChain += 1;
        }
        const beatsWithNotes = expected.notesPerBeat.filter((notes) => notes.length > 0).length;
        if (beatsWithNotes >= 2) {
          runsWithNotesOnManyBeats += 1;
        }
      }),
      { numRuns: NUM_RUNS },
    );

    // Chains of both lengths at the ends of the range must have come up, and some chains must
    // have played notes on two or more beats, so notes from later beats were compared too.
    expect(runsWithShortestChain).toBeGreaterThan(0);
    expect(runsWithLongestChain).toBeGreaterThan(0);
    expect(runsWithNotesOnManyBeats).toBeGreaterThan(0);
  });
});
