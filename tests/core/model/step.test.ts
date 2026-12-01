// Unit tests for createStep (Requirements 6, 8, and 9): createStep does not call the rule, the
// Step_Function calls the rule once per critter in list order, how the next State is built from
// the rule's moves, the empty-critters shortcut, errors thrown by the rule, moves to positions
// that are not in bounds, and which NoteEvents a step produces and in what order.

import { describe, expect, it, vi } from 'vitest';
import type { Mock } from 'vitest';
import {
  createInitialState,
  createStep,
  isValidState,
  stubMovementRule,
} from '../../../src/core/model/index';
import type {
  Cell,
  Critter,
  CritterCounters,
  CritterId,
  CritterMove,
  CritterType,
  Direction,
  MovementRule,
  NoteEvent,
  State,
  StepResult,
} from '../../../src/core/model/index';

type Pair = readonly [x: number, y: number];

/** One cell to paint: its position and the Cell to put there. */
type Paint = readonly [x: number, y: number, cell: Cell];

/** Size of the grid in paintedState. */
const WIDTH = 4;
const HEIGHT = 3;

/** Above every critter id used in this file, so every fixture State is a Valid_State. */
const NEXT_CRITTER_ID = 20;

/**
 * The cells paintedState colors. Includes colorIndex 0, colored cells with stretch fields, and
 * an empty cell with a special. Every other cell is { colorIndex: null }.
 */
const PAINT: ReadonlyArray<Paint> = [
  [0, 0, { colorIndex: 0 }],
  [1, 0, { colorIndex: 3, special: 'web' }],
  [2, 1, { colorIndex: 7, special: 'portal', portalPair: { x: 0, y: 2 } }],
  [3, 2, { colorIndex: null, special: 'tombstone' }],
];

/** Positions that are not In_Bounds on the WIDTH × HEIGHT grid. */
const OUT_OF_BOUNDS: ReadonlyArray<{ readonly label: string; readonly at: Pair }> = [
  { label: 'negative x', at: [-1, 0] },
  { label: 'negative y', at: [1, -2] },
  { label: 'fractional x', at: [0.5, 1] },
  { label: 'fractional y', at: [1, 1.5] },
  { label: 'NaN x', at: [NaN, 1] },
  { label: 'NaN y', at: [1, NaN] },
  { label: 'Infinity x', at: [Infinity, 0] },
  { label: '-Infinity y', at: [0, -Infinity] },
  { label: 'x = width', at: [WIDTH, 0] },
  { label: 'y = height', at: [0, HEIGHT] },
];

/** A copy of `state` with each listed cell replaced. */
function paint(state: State, paints: ReadonlyArray<Paint>): State {
  const { width } = state.grid;
  const cells = [...state.grid.cells];
  for (const [x, y, cell] of paints) {
    cells[y * width + x] = cell;
  }
  return { ...state, grid: { ...state.grid, cells } };
}

/** A WIDTH × HEIGHT State with the PAINT cells and non-default scaleId, tempo, and seed. */
function paintedState(): State {
  const base = createInitialState({
    width: WIDTH,
    height: HEIGHT,
    scaleId: 'phrygian',
    tempo: 90,
    seed: 7,
  });
  return paint(base, PAINT);
}

/** `base` (paintedState by default) with `critters` and nextCritterId NEXT_CRITTER_ID. */
function withCritters(critters: ReadonlyArray<Critter>, base: State = paintedState()): State {
  return { ...base, critters, nextCritterId: NEXT_CRITTER_ID };
}

/** A critter that has a counters field only when `counters` is given. */
function critter(
  id: CritterId,
  type: CritterType,
  at: Pair,
  direction: Direction,
  counters?: CritterCounters,
): Critter {
  return {
    id,
    type,
    position: { x: at[0], y: at[1] },
    direction,
    ...(counters === undefined ? {} : { counters }),
  };
}

/** A CritterMove that has a counters field only when `counters` is given. */
function move(at: Pair, direction: Direction, counters?: CritterCounters): CritterMove {
  return {
    position: { x: at[0], y: at[1] },
    direction,
    ...(counters === undefined ? {} : { counters }),
  };
}

/**
 * Three critters whose ids are not in ascending order, so list order and id order differ.
 * Two of them have counters.
 */
function threeCritters(): ReadonlyArray<Critter> {
  return [
    critter(9, 'bat', [1, 1], 'right'),
    critter(2, 'ghost', [3, 0], 'down', { slowBeatCounter: 1 }),
    critter(5, 'spider', [0, 2], 'up', { zigzagStep: 4 }),
  ];
}

/**
 * A mock rule that returns `moves[critter.id]`, the same object on every call. It throws for an
 * id that has no move, so a test that forgets one fails loudly.
 */
function tableRule(moves: Readonly<Record<CritterId, CritterMove>>): Mock<MovementRule> {
  return vi.fn<MovementRule>((input) => {
    const result = moves[input.id];
    if (result === undefined) {
      throw new Error(`tableRule has no move for critter ${input.id}`);
    }
    return result;
  });
}

/**
 * Runs createStep(rule)(state) and checks that the input State stays Deep_Equal with a copy taken
 * before the call.
 */
function runStep(rule: MovementRule, state: State): StepResult {
  const copy = structuredClone(state);
  const result = createStep(rule)(state);
  expect(state).toStrictEqual(copy);
  return result;
}

/** The State the Step_Function must return for `input` when the next critters are `critters`. */
function expectedNext(input: State, critters: ReadonlyArray<Critter>): State {
  return {
    version: input.version,
    grid: input.grid,
    critters,
    scaleId: input.scaleId,
    tempo: input.tempo,
    seed: input.seed,
    nextCritterId: input.nextCritterId,
  };
}

/** Runs `run`, checks that it throws, and returns what it threw. */
function thrownBy(run: () => void): unknown {
  try {
    run();
  } catch (error) {
    return error;
  }
  return expect.unreachable('expected the call to throw');
}

describe('fixtures', () => {
  it('paintedState and withCritters(threeCritters()) are Valid_States', () => {
    expect(isValidState(paintedState())).toBe(true);
    expect(isValidState(withCritters(threeCritters()))).toBe(true);
  });
});

describe('createStep (Requirement 6 criteria 3 and 6)', () => {
  it('does not call rule when the Step_Function is created', () => {
    const rule = vi.fn<MovementRule>();

    const stepFunction = createStep(rule);

    expect(stepFunction).toBeTypeOf('function');
    expect(rule).not.toHaveBeenCalled();
  });

  it('the Step_Function uses the test rule, not the stub', () => {
    const input = withCritters([critter(9, 'bat', [1, 1], 'right')]);
    const rule = tableRule({ 9: move([0, 2], 'up', { zigzagStep: 1 }) });

    const result = runStep(rule, input);

    expect(rule).toHaveBeenCalledTimes(1);
    expect(result.state.critters).toStrictEqual([
      critter(9, 'bat', [0, 2], 'up', { zigzagStep: 1 }),
    ]);
    // The stub would move the same critter forward one cell instead.
    const stubbed = createStep(stubMovementRule)(input);
    expect(stubbed.state.critters).toStrictEqual([critter(9, 'bat', [2, 1], 'right')]);
    expect(result.state).not.toStrictEqual(stubbed.state);
  });
});

describe('calls the rule once per critter, in list order (Requirement 8 criteria 2 and 3)', () => {
  it('passes each critter and the grid Deep_Equal with the input, the same grid every call', () => {
    const input = withCritters(threeCritters());
    const copy = structuredClone(input);
    const rule = tableRule({
      9: move([2, 1], 'right'),
      2: move([3, 1], 'down'),
      5: move([0, 1], 'up', { zigzagStep: 4 }),
    });

    runStep(rule, input);

    // One call per critter, in list order (ids 9, 2, 5), each with exactly (critter, grid).
    expect(rule.mock.calls).toStrictEqual(copy.critters.map((c) => [c, copy.grid]));
    const firstGrid = rule.mock.calls[0][1];
    for (const [, grid] of rule.mock.calls) {
      expect(grid).toBe(firstGrid);
    }
  });
});

describe('next State (Requirement 8 criteria 4 to 7)', () => {
  it('keeps id and type per index and takes position, direction, and counters from the move', () => {
    const input = withCritters(threeCritters());
    const moves: Readonly<Record<CritterId, CritterMove>> = {
      // No counters on the input critter; the move adds them.
      9: move([2, 1], 'right', { slowBeatCounter: 2, zigzagStep: 0 }),
      // Counters on the input critter; the move has none, so the next critter has none.
      2: move([3, 1], 'down'),
      // Empty counters on the move stay as an empty object.
      5: move([0, 1], 'left', {}),
    };

    const result = runStep(tableRule(moves), input);

    expect(result.state).toStrictEqual(
      expectedNext(input, [
        critter(9, 'bat', [2, 1], 'right', { slowBeatCounter: 2, zigzagStep: 0 }),
        critter(2, 'ghost', [3, 1], 'down'),
        critter(5, 'spider', [0, 1], 'left', {}),
      ]),
    );
    expect(result.state.critters.map((c) => c.id)).toEqual(input.critters.map((c) => c.id));
  });

  it('copies position and counters instead of reusing the objects the rule returned', () => {
    const input = withCritters([critter(9, 'bat', [1, 1], 'right')]);
    const returned = move([2, 1], 'right', { slowBeatCounter: 3 });

    const [next] = runStep(tableRule({ 9: returned }), input).state.critters;

    expect(next.position).toStrictEqual(returned.position);
    expect(next.position).not.toBe(returned.position);
    expect(next.counters).toStrictEqual(returned.counters);
    expect(next.counters).not.toBe(returned.counters);
  });

  it.each([
    { label: 'has no counters field', returned: move([3, 1], 'down') },
    {
      label: 'has counters: undefined',
      returned: { position: { x: 3, y: 1 }, direction: 'down', counters: undefined } as CritterMove,
    },
  ])('leaves counters out when the move $label (criterion 6)', ({ returned }) => {
    const input = withCritters([critter(2, 'ghost', [3, 0], 'down', { slowBeatCounter: 1 })]);

    const [next] = runStep(tableRule({ 2: returned }), input).state.critters;

    expect(Object.keys(next).sort()).toEqual(['direction', 'id', 'position', 'type']);
    expect(next).toStrictEqual(critter(2, 'ghost', [3, 1], 'down'));
  });

  it('drops extra keys the rule returns, including its own id and type', () => {
    const input = withCritters([critter(9, 'bat', [1, 1], 'right')]);
    const noisy = {
      position: { x: 2, y: 1 },
      direction: 'right',
      counters: { zigzagStep: 2 },
      id: 99,
      type: 'ghost',
      colorIndex: 3,
      speed: 2,
    } as CritterMove;

    const result = runStep(tableRule({ 9: noisy }), input);

    expect(result.state).toStrictEqual(
      expectedNext(input, [critter(9, 'bat', [2, 1], 'right', { zigzagStep: 2 })]),
    );
  });
});

describe('no critters (Requirement 8 criterion 8)', () => {
  it.each([
    { label: 'the default State', make: () => createInitialState() },
    { label: 'a painted State', make: () => withCritters([]) },
  ])('$label: returns a Deep_Equal State and no notes without calling rule', ({ make }) => {
    const input = make();
    const copy = structuredClone(input);
    const rule = vi.fn<MovementRule>();

    const result = runStep(rule, input);

    expect(result.state).toStrictEqual(copy);
    expect(result.notes).toStrictEqual([]);
    expect(rule).not.toHaveBeenCalled();
  });
});

describe('a rule that throws (Requirement 6 criterion 7, Requirement 8 criterion 11)', () => {
  it.each([
    { label: 'an Error', value: new Error('rule failed') },
    { label: 'a RangeError', value: new RangeError('bad move') },
    { label: 'a plain object', value: { reason: 'not an Error' } },
  ])('rethrows $label unchanged and leaves the input as it was', ({ value }) => {
    const input = withCritters(threeCritters());
    const copy = structuredClone(input);
    const rule = vi.fn<MovementRule>(() => {
      throw value;
    });

    const thrown = thrownBy(() => createStep(rule)(input));

    expect(thrown).toBe(value);
    expect(rule).toHaveBeenCalledTimes(1);
    expect(input).toStrictEqual(copy);
  });

  it('throwing on the second critter returns no partial result, after exactly two calls', () => {
    const input = withCritters(threeCritters());
    const copy = structuredClone(input);
    const error = new Error('second critter');
    const rule = vi
      .fn<MovementRule>(() => move([0, 0], 'up'))
      .mockImplementationOnce(() => move([2, 1], 'right'))
      .mockImplementationOnce(() => {
        throw error;
      });
    let result: StepResult | undefined;

    const thrown = thrownBy(() => {
      result = createStep(rule)(input);
    });

    expect(thrown).toBe(error);
    expect(result).toBeUndefined();
    expect(rule.mock.calls.map(([c]) => c.id)).toEqual([9, 2]);
    expect(input).toStrictEqual(copy);
  });
});

describe('a move to a position that is not in bounds (Requirement 8 criterion 10)', () => {
  it.each(OUT_OF_BOUNDS)('$label: builds that critter and still moves the next one', ({ at }) => {
    const input = withCritters([
      critter(9, 'bat', [1, 1], 'right'),
      critter(2, 'ghost', [3, 0], 'down'),
    ]);
    const rule = tableRule({
      9: move(at, 'left', { slowBeatCounter: 1 }),
      2: move([3, 1], 'down'),
    });

    // A throw here fails the test, so reaching the checks below means nothing threw.
    const result = runStep(rule, input);

    expect(rule).toHaveBeenCalledTimes(2);
    expect(result.state).toStrictEqual(
      expectedNext(input, [
        critter(9, 'bat', at, 'left', { slowBeatCounter: 1 }),
        critter(2, 'ghost', [3, 1], 'down'),
      ]),
    );
  });
});

/** The keys of a NoteEvent, in the order step() writes them. */
const NOTE_KEYS: ReadonlyArray<string> = ['critterId', 'critterType', 'x', 'y', 'colorIndex'];

/** Checks that every note has exactly the five NoteEvent keys and no others. */
function expectNoteKeys(notes: ReadonlyArray<NoteEvent>): void {
  for (const note of notes) {
    expect(Object.keys(note)).toEqual(NOTE_KEYS);
  }
}

describe('a critter that ends on a Colored_Cell (Requirement 9 criterion 2)', () => {
  const COLORED: ReadonlyArray<{
    readonly label: string;
    readonly to: Pair;
    readonly expected: NoteEvent;
  }> = [
    {
      label: 'colorIndex 0',
      to: [0, 0],
      expected: { critterId: 9, critterType: 'bat', x: 0, y: 0, colorIndex: 0 },
    },
    {
      label: "colorIndex 3 with special 'web'",
      to: [1, 0],
      expected: { critterId: 9, critterType: 'bat', x: 1, y: 0, colorIndex: 3 },
    },
    {
      label: "colorIndex 7 with special 'portal' and a portalPair",
      to: [2, 1],
      expected: { critterId: 9, critterType: 'bat', x: 2, y: 1, colorIndex: 7 },
    },
  ];

  it.each(COLORED)('$label: gives one NoteEvent with exactly five keys', ({ to, expected }) => {
    // Starts on the Empty_Cell (1, 1). The counters must not show up in the note.
    const input = withCritters([critter(9, 'bat', [1, 1], 'right', { zigzagStep: 2 })]);

    const result = runStep(tableRule({ 9: move(to, 'up', { zigzagStep: 3 }) }), input);

    expect(result.notes).toStrictEqual([expected]);
    expectNoteKeys(result.notes);
  });

  it('reads the cell at the new position, not the one the critter started on', () => {
    // Leaves (1, 0), colorIndex 3, for (0, 0), colorIndex 0.
    const input = withCritters([critter(2, 'ghost', [1, 0], 'left')]);

    const result = runStep(tableRule({ 2: move([0, 0], 'left') }), input);

    expect(result.notes).toStrictEqual([
      { critterId: 2, critterType: 'ghost', x: 0, y: 0, colorIndex: 0 },
    ]);
    expectNoteKeys(result.notes);
  });

  it('gives the same notes whether or not the cells have special and portalPair', () => {
    const critters = [critter(9, 'bat', [1, 1], 'up'), critter(2, 'ghost', [3, 0], 'down')];
    const withStretch = withCritters(critters);
    const plain = withCritters(
      critters,
      paint(paintedState(), [
        [1, 0, { colorIndex: 3 }],
        [2, 1, { colorIndex: 7 }],
      ]),
    );
    const moves: Readonly<Record<CritterId, CritterMove>> = {
      9: move([1, 0], 'up'),
      2: move([2, 1], 'left'),
    };
    const expected: ReadonlyArray<NoteEvent> = [
      { critterId: 9, critterType: 'bat', x: 1, y: 0, colorIndex: 3 },
      // The portal cell's portalPair is (0, 2); the note still has the critter's own position.
      { critterId: 2, critterType: 'ghost', x: 2, y: 1, colorIndex: 7 },
    ];

    const stretchNotes = runStep(tableRule(moves), withStretch).notes;
    const plainNotes = runStep(tableRule(moves), plain).notes;

    expect(stretchNotes).toStrictEqual(expected);
    expect(plainNotes).toStrictEqual(expected);
    expectNoteKeys(stretchNotes);
  });
});

describe('a critter that ends on an Empty_Cell (Requirement 9 criterion 3)', () => {
  const EMPTY: ReadonlyArray<{ readonly label: string; readonly from: Pair; readonly to: Pair }> = [
    { label: 'a plain Empty_Cell, leaving the colorIndex 0 cell', from: [0, 0], to: [0, 1] },
    {
      label: "an Empty_Cell with special 'tombstone', leaving the portal cell",
      from: [2, 1],
      to: [3, 2],
    },
    {
      label: "an Empty_Cell with special 'tombstone', from an Empty_Cell",
      from: [1, 1],
      to: [3, 2],
    },
  ];

  it.each(EMPTY)('$label: gives no note', ({ from, to }) => {
    const input = withCritters([critter(5, 'spider', from, 'down')]);

    const result = runStep(tableRule({ 5: move(to, 'down') }), input);

    expect(result.state.critters).toStrictEqual([critter(5, 'spider', to, 'down')]);
    expect(result.notes).toStrictEqual([]);
  });
});

describe('two critters of the same type on the same Colored_Cell (Requirement 9 criterion 4)', () => {
  // Both pumpkins reach (1, 0), colorIndex 3: one from below, one from the right.
  const RULES: ReadonlyArray<{ readonly label: string; readonly makeRule: () => MovementRule }> = [
    {
      label: 'a table rule',
      makeRule: () => tableRule({ 6: move([1, 0], 'up'), 1: move([1, 0], 'left') }),
    },
    { label: 'stubMovementRule', makeRule: () => stubMovementRule },
  ];

  it.each(RULES)('$label: gives one NoteEvent per critter', ({ makeRule }) => {
    const input = withCritters([
      critter(6, 'pumpkin', [1, 1], 'up'),
      critter(1, 'pumpkin', [2, 0], 'left'),
    ]);

    const result = runStep(makeRule(), input);

    expect(result.state.critters).toStrictEqual([
      critter(6, 'pumpkin', [1, 0], 'up'),
      critter(1, 'pumpkin', [1, 0], 'left'),
    ]);
    expect(result.notes).toStrictEqual([
      { critterId: 6, critterType: 'pumpkin', x: 1, y: 0, colorIndex: 3 },
      { critterId: 1, critterType: 'pumpkin', x: 1, y: 0, colorIndex: 3 },
    ]);
    expectNoteKeys(result.notes);
  });
});

describe('a critter that stays on its Colored_Cell (Requirement 9 criterion 5)', () => {
  /** A 1×1 State whose only cell has colorIndex 5, with `critters`. */
  function oneByOne(critters: ReadonlyArray<Critter>): State {
    const base = createInitialState({ width: 1, height: 1 });
    return withCritters(critters, paint(base, [[0, 0, { colorIndex: 5 }]]));
  }

  it('a table rule that turns it around in place on a 1×1 grid still gives a note', () => {
    const input = oneByOne([critter(4, 'pumpkin', [0, 0], 'right')]);

    const result = runStep(tableRule({ 4: move([0, 0], 'left') }), input);

    expect(result.state.critters).toStrictEqual([critter(4, 'pumpkin', [0, 0], 'left')]);
    expect(result.notes).toStrictEqual([
      { critterId: 4, critterType: 'pumpkin', x: 0, y: 0, colorIndex: 5 },
    ]);
    expectNoteKeys(result.notes);
  });

  const TURNS: ReadonlyArray<{ readonly direction: Direction; readonly turned: Direction }> = [
    { direction: 'up', turned: 'down' },
    { direction: 'down', turned: 'up' },
    { direction: 'left', turned: 'right' },
    { direction: 'right', turned: 'left' },
  ];

  it.each(TURNS)(
    'stubMovementRule facing $direction on a 1×1 grid turns to $turned and still gives a note',
    ({ direction, turned }) => {
      const input = oneByOne([critter(4, 'pumpkin', [0, 0], direction)]);

      const result = runStep(stubMovementRule, input);

      expect(result.state.critters).toStrictEqual([critter(4, 'pumpkin', [0, 0], turned)]);
      expect(result.notes).toStrictEqual([
        { critterId: 4, critterType: 'pumpkin', x: 0, y: 0, colorIndex: 5 },
      ]);
      expectNoteKeys(result.notes);
    },
  );

  it('a table rule that keeps it in place on the 4×3 grid still gives a note', () => {
    const input = withCritters([critter(9, 'bat', [2, 1], 'down')]);

    const result = runStep(tableRule({ 9: move([2, 1], 'down') }), input);

    expect(result.notes).toStrictEqual([
      { critterId: 9, critterType: 'bat', x: 2, y: 1, colorIndex: 7 },
    ]);
    expectNoteKeys(result.notes);
  });
});

describe('notes follow the critter order in state.critters (Requirement 9 criterion 6)', () => {
  it('keeps list order and skips a critter in between that gives no note', () => {
    // threeCritters has ids 9, 2, 5 in list order. Ascending id order and cell order (row by
    // row) would both put 5 before 9.
    const input = withCritters(threeCritters());
    const rule = tableRule({
      9: move([2, 1], 'right'),
      // An Empty_Cell, so critter 2 gives no note.
      2: move([3, 1], 'down'),
      5: move([0, 0], 'up', { zigzagStep: 5 }),
    });

    const result = runStep(rule, input);

    expect(result.notes).toStrictEqual([
      { critterId: 9, critterType: 'bat', x: 2, y: 1, colorIndex: 7 },
      { critterId: 5, critterType: 'spider', x: 0, y: 0, colorIndex: 0 },
    ]);
    expectNoteKeys(result.notes);
  });

  it('keeps list order when every critter gives a note', () => {
    // List order is 9, 2, 5. Ascending id order would be 2, 5, 9 and cell order 5, 9, 2.
    const input = withCritters(threeCritters());
    const rule = tableRule({
      9: move([1, 0], 'up'),
      2: move([2, 1], 'left', { slowBeatCounter: 0 }),
      5: move([0, 0], 'up'),
    });

    const result = runStep(rule, input);

    expect(result.notes).toStrictEqual([
      { critterId: 9, critterType: 'bat', x: 1, y: 0, colorIndex: 3 },
      { critterId: 2, critterType: 'ghost', x: 2, y: 1, colorIndex: 7 },
      { critterId: 5, critterType: 'spider', x: 0, y: 0, colorIndex: 0 },
    ]);
    expectNoteKeys(result.notes);
  });
});

describe('a move to a position that is not in bounds gives no note (Requirement 9 criterion 7)', () => {
  /**
   * paintedState with every Empty_Cell given colorIndex 6, so every cell in the grid is colored.
   * A note for a position that is not in bounds would then show up, including one read from the
   * wrong row (x = width, y = 0 is index 4, which holds the cell (0, 1)).
   */
  function allColoredState(): State {
    const base = paintedState();
    const cells = base.grid.cells.map((cell): Cell =>
      cell.colorIndex === null ? { ...cell, colorIndex: 6 } : cell,
    );
    return { ...base, grid: { ...base.grid, cells } };
  }

  it.each(OUT_OF_BOUNDS)(
    '$label: no note for that critter, the next critter still plays, nothing throws',
    ({ at }) => {
      // Critter 9 starts on a colored cell and leaves the grid; critter 2 lands on (2, 1).
      const input = withCritters(
        [critter(9, 'bat', [1, 1], 'right'), critter(2, 'ghost', [3, 0], 'down')],
        allColoredState(),
      );
      expect(isValidState(input)).toBe(true);
      const rule = tableRule({ 9: move(at, 'left'), 2: move([2, 1], 'down') });

      // A throw here fails the test, so reaching the checks below means nothing threw.
      const result = runStep(rule, input);

      expect(rule).toHaveBeenCalledTimes(2);
      expect(result.notes).toStrictEqual([
        { critterId: 2, critterType: 'ghost', x: 2, y: 1, colorIndex: 7 },
      ]);
      expectNoteKeys(result.notes);
    },
  );
});

describe('no critter ends on a Colored_Cell (Requirement 9 criterion 9)', () => {
  // Every critter starts on a colored cell. stubMovementRule moves them to (0, 1), (2, 2), and
  // (2, 0), all Empty_Cells.
  const RULES: ReadonlyArray<{ readonly label: string; readonly makeRule: () => MovementRule }> = [
    {
      label: 'a table rule (Empty_Cells and a position that is not in bounds)',
      makeRule: () =>
        tableRule({
          9: move([0, 1], 'down'),
          2: move([3, 2], 'down'),
          5: move([-1, 0], 'left'),
        }),
    },
    { label: 'stubMovementRule', makeRule: () => stubMovementRule },
  ];

  it.each(RULES)('$label: notes is an empty array', ({ makeRule }) => {
    const input = withCritters([
      critter(9, 'bat', [0, 0], 'down'),
      critter(2, 'ghost', [2, 1], 'down', { slowBeatCounter: 1 }),
      critter(5, 'spider', [1, 0], 'right'),
    ]);

    const result = runStep(makeRule(), input);

    expect(result.state.critters).toHaveLength(3);
    expect(result.notes).toStrictEqual([]);
  });
});
