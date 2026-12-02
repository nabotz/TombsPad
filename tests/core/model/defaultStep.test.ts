// Unit tests for the default `step` export in defaultStep.ts (Requirements 6.4, 6.8, 8.1): its
// type, its result on an example State compared with createStep(moveCritter) and with the
// expected values, and that `step` and `createStep` from index.ts are functions as soon as the
// imports finish, whichever of defaultStep.ts and index.ts loads first.

import { describe, expect, expectTypeOf, it, vi } from 'vitest';
import { moveCritter } from '../../../src/core/critters/move';
import { createStep, FORMAT_VERSION, isValidState, step } from '../../../src/core/model/index';
import type { NoteEvent, State, StepFunction, StepResult } from '../../../src/core/model/index';

// A 3×2 grid. Row 0 is [empty, color 5, empty] and row 1 is [empty, empty, color 0].
const EXAMPLE: State = {
  version: FORMAT_VERSION,
  grid: {
    width: 3,
    height: 2,
    cells: [
      { colorIndex: null },
      { colorIndex: 5 },
      { colorIndex: null },
      { colorIndex: null },
      { colorIndex: null },
      { colorIndex: 0 },
    ],
  },
  critters: [
    // (1, 0) is in bounds, so moveCritter moves it right from (0, 0) onto the color-5 cell at
    // (1, 0), still facing right. It plays a note.
    { id: 4, type: 'ghost', position: { x: 0, y: 0 }, direction: 'right' },
    // Leaves the color-0 cell at (2, 1). It faces the right edge, so moveCritter turns it left
    // and moves it onto the empty cell at (1, 1). It plays no note. moveCritter passes counters
    // through unchanged, so zigzagStep stays 2.
    {
      id: 1,
      type: 'spider',
      position: { x: 2, y: 1 },
      direction: 'right',
      counters: { zigzagStep: 2 },
    },
  ],
  scaleId: 'phrygian',
  tempo: 90,
  seed: 7,
  nextCritterId: 5,
};

const EXPECTED_NOTE: NoteEvent = {
  critterId: 4,
  critterType: 'ghost',
  x: 1,
  y: 0,
  colorIndex: 5,
};

const EXPECTED: StepResult = {
  state: {
    ...EXAMPLE,
    critters: [
      { id: 4, type: 'ghost', position: { x: 1, y: 0 }, direction: 'right' },
      {
        id: 1,
        type: 'spider',
        position: { x: 1, y: 1 },
        direction: 'left',
        counters: { zigzagStep: 2 },
      },
    ],
  },
  notes: [EXPECTED_NOTE],
};

describe('step', () => {
  it('is a StepFunction', () => {
    expectTypeOf(step).toEqualTypeOf<StepFunction>();
    expect(typeof step).toBe('function');
  });

  it('equals createStep(moveCritter) on a State whose critter ends on a colored cell', () => {
    expect(isValidState(EXAMPLE)).toBe(true);

    const result = step(EXAMPLE);

    expect(result).toStrictEqual(createStep(moveCritter)(EXAMPLE));
    // Checked against fixed values as well, so the test fails if both functions go wrong the
    // same way.
    expect(result).toStrictEqual(EXPECTED);
    expect(result.notes).toHaveLength(1);
    expect(Object.keys(result.notes[0]).sort()).toEqual([
      'colorIndex',
      'critterId',
      'critterType',
      'x',
      'y',
    ]);
    expect(result.notes[0]).toStrictEqual(EXPECTED_NOTE);
  });
});

// vi.resetModules() clears the module cache, so each dynamic import() below evaluates the model
// modules again. The first import() decides which file is evaluated first. A fresh evaluation
// creates new function objects, so a `step` that differs (!==) from the statically imported one
// shows the modules really were evaluated again in that order.

async function loadDefaultStepFirst() {
  vi.resetModules();
  const defaultStep = await import('../../../src/core/model/defaultStep');
  const index = await import('../../../src/core/model/index');
  return { defaultStep, index };
}

async function loadIndexFirst() {
  vi.resetModules();
  const index = await import('../../../src/core/model/index');
  const defaultStep = await import('../../../src/core/model/defaultStep');
  return { defaultStep, index };
}

const IMPORT_ORDERS = [
  { order: 'defaultStep.ts, then index.ts', load: loadDefaultStepFirst },
  { order: 'index.ts, then defaultStep.ts', load: loadIndexFirst },
] as const;

describe('importing defaultStep.ts and index.ts', () => {
  it.each(IMPORT_ORDERS)(
    'gives a working step and a createStep function when the order is $order',
    async ({ load }) => {
      const { defaultStep, index } = await load();

      expect(typeof index.step).toBe('function');
      expect(typeof index.createStep).toBe('function');
      expect(index.step, 'index.ts re-exports the step of the same evaluation').toBe(
        defaultStep.step,
      );
      expect(index.step, 'the modules were evaluated again').not.toBe(step);
      expect(index.createStep, 'the modules were evaluated again').not.toBe(createStep);

      expect(index.step(EXAMPLE)).toStrictEqual(EXPECTED);
    },
  );

  it('evaluates the modules again on every round after vi.resetModules()', async () => {
    const first = await loadDefaultStepFirst();
    const second = await loadIndexFirst();

    expect(second.index.step).not.toBe(first.index.step);
    expect(second.index.createStep).not.toBe(first.index.createStep);
    expect(second.defaultStep.step).not.toBe(first.defaultStep.step);

    // Control: without a reset, import() returns the cached module, so the checks above can fail.
    const again = await import('../../../src/core/model/index');
    expect(again.step).toBe(second.index.step);
  });
});
