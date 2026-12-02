// Unit tests for applyCellClick: dispatch of a cell click to placeCritter / removeCritter.

import { describe, it, expect } from 'vitest';
import { applyCellClick, type CritterSelection } from '../../../src/core/critters/cellClick.js';
import { createInitialState } from '../../../src/core/model/state.js';
import { MAX_CRITTERS } from '../../../src/core/model/constants.js';
import type { Critter, State } from '../../../src/core/model/types.js';

const GHOST_RIGHT: CritterSelection = { type: 'ghost', direction: 'right' };

function withCritters(state: State, critters: Critter[]): State {
  const maxId = critters.reduce((m, c) => Math.max(m, c.id), -1);
  return { ...state, critters, nextCritterId: maxId + 1 };
}

function critter(id: number, x: number, y: number, type: Critter['type'] = 'ghost'): Critter {
  return { id, type, position: { x, y }, direction: 'up' };
}

describe('applyCellClick', () => {
  it('add on an empty cell places the selected critter', () => {
    const state = createInitialState({ width: 4, height: 4 });
    const result = applyCellClick(state, { x: 1, y: 2 }, 'add', {
      type: 'bat',
      direction: 'left',
    });

    expect(result.success).toBe(true);
    expect(result.critterId).toBe(0);
    expect(result.state.critters).toEqual([
      { id: 0, type: 'bat', position: { x: 1, y: 2 }, direction: 'left' },
    ]);
    expect(result.state.nextCritterId).toBe(1);
  });

  it('add on an occupied cell stacks a second critter', () => {
    const state = withCritters(createInitialState({ width: 4, height: 4 }), [critter(0, 2, 2)]);
    const result = applyCellClick(state, { x: 2, y: 2 }, 'add', {
      type: 'spider',
      direction: 'down',
    });

    expect(result.success).toBe(true);
    const atCell = result.state.critters.filter((c) => c.position.x === 2 && c.position.y === 2);
    expect(atCell.map((c) => c.id)).toEqual([0, 1]);
    expect(atCell[1]).toMatchObject({ type: 'spider', direction: 'down' });
  });

  it('remove deletes the single critter at the cell', () => {
    const state = withCritters(createInitialState({ width: 4, height: 4 }), [
      critter(0, 1, 1),
      critter(1, 3, 3),
    ]);
    const result = applyCellClick(state, { x: 1, y: 1 }, 'remove', GHOST_RIGHT);

    expect(result.success).toBe(true);
    expect(result.state.critters.map((c) => c.id)).toEqual([1]);
  });

  it('remove deletes only the first critter of a stack', () => {
    const state = withCritters(createInitialState({ width: 4, height: 4 }), [
      critter(0, 2, 0, 'pumpkin'),
      critter(1, 2, 0, 'bat'),
    ]);
    const result = applyCellClick(state, { x: 2, y: 0 }, 'remove', GHOST_RIGHT);

    expect(result.success).toBe(true);
    expect(result.state.critters).toEqual([critter(1, 2, 0, 'bat')]);
  });

  it('remove on an empty cell fails and returns the same state object', () => {
    const state = createInitialState({ width: 4, height: 4 });
    const result = applyCellClick(state, { x: 0, y: 0 }, 'remove', GHOST_RIGHT);

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/No critter/);
    expect(result.state).toBe(state);
  });

  it('add at an out-of-bounds position fails and returns the same state object', () => {
    const state = createInitialState({ width: 4, height: 4 });
    const result = applyCellClick(state, { x: 4, y: 0 }, 'add', GHOST_RIGHT);

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/out of bounds/);
    expect(result.state).toBe(state);
  });

  it('an unknown mode fails and returns the same state object', () => {
    const state = createInitialState({ width: 4, height: 4 });
    const result = applyCellClick(state, { x: 0, y: 0 }, 'fly' as never, GHOST_RIGHT);

    expect(result).toEqual({ success: false, state, error: 'Invalid mode: fly' });
    expect(result.state).toBe(state);
  });

  it('add fails at MAX_CRITTERS and returns the same state object', () => {
    const base = createInitialState({ width: 16, height: 16 });
    const full = withCritters(
      base,
      Array.from({ length: MAX_CRITTERS }, (_, i) => critter(i, i % 16, Math.floor(i / 16))),
    );
    const result = applyCellClick(full, { x: 15, y: 15 }, 'add', GHOST_RIGHT);

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/Maximum/);
    expect(result.state).toBe(full);
  });
});
