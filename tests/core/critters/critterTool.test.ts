// Unit tests for bindCritterTool: wiring the critter tool to a Cell_Clicked_Event source.

import { describe, it, expect, vi } from 'vitest';
import {
  bindCritterTool,
  type CellClickSource,
  type CritterToolOptions,
} from '../../../src/ui/critterTool.js';
import { createInitialState } from '../../../src/core/model/state.js';
import type { State } from '../../../src/core/model/types.js';

const EVENT = {} as PointerEvent;

/** A source plus a state store, with spies on setState and onError. */
function setup(overrides: Partial<CritterToolOptions> = {}, active = true) {
  let state: State = createInitialState({ width: 8, height: 8 });
  const source: CellClickSource = { onCellClick: null };
  const setState = vi.fn((next: State) => {
    state = next;
  });
  const onError = vi.fn();
  const options: CritterToolOptions = {
    getState: () => state,
    setState,
    isActive: () => active,
    onError,
    ...overrides,
  };
  return { source, setState, onError, options, getState: () => state };
}

describe('bindCritterTool', () => {
  it('passes the click through when inactive and still calls the previous handler', () => {
    const { source, setState, options } = setup({}, false);
    const previous = vi.fn(() => undefined);
    source.onCellClick = previous;
    bindCritterTool(source, options);

    expect(source.onCellClick!(1, 2, EVENT)).toBeUndefined();
    expect(previous).toHaveBeenCalledWith(1, 2, EVENT);
    expect(setState).not.toHaveBeenCalled();
  });

  it('places the selected critter at (col, row) in add mode and cancels the tool action', () => {
    const { source, setState, options } = setup({
      initialSelection: { type: 'pumpkin', direction: 'up' },
    });
    bindCritterTool(source, options);

    expect(source.onCellClick!(3, 5, EVENT)).toBe(false);
    expect(setState).toHaveBeenCalledTimes(1);
    const next = setState.mock.calls[0][0];
    expect(next.critters).toEqual([
      { id: 0, type: 'pumpkin', position: { x: 3, y: 5 }, direction: 'up' },
    ]);
  });

  it('removes the critter at (col, row) in remove mode', () => {
    const { source, options, getState } = setup();
    const tool = bindCritterTool(source, options);
    source.onCellClick!(4, 4, EVENT);
    expect(getState().critters).toHaveLength(1);

    tool.setMode('remove');
    expect(tool.getMode()).toBe('remove');
    expect(source.onCellClick!(4, 4, EVENT)).toBe(false);
    expect(getState().critters).toEqual([]);
  });

  it('reports a failure through onError without calling setState', () => {
    const { source, setState, onError, options } = setup();
    bindCritterTool(source, options);

    expect(source.onCellClick!(99, 0, EVENT)).toBe(false);
    expect(onError).toHaveBeenCalledTimes(1);
    expect(onError.mock.calls[0][0]).toMatch(/out of bounds/);
    expect(setState).not.toHaveBeenCalled();
  });

  it('stops when the previous handler returns false', () => {
    const { source, setState, onError, options } = setup();
    source.onCellClick = () => false;
    bindCritterTool(source, options);

    expect(source.onCellClick!(1, 1, EVENT)).toBe(false);
    expect(setState).not.toHaveBeenCalled();
    expect(onError).not.toHaveBeenCalled();
  });

  it('rejects an invalid mode or selection with a RangeError', () => {
    const { source, options } = setup();
    const tool = bindCritterTool(source, options);

    expect(() => tool.setMode('fly' as never)).toThrow(RangeError);
    expect(() => tool.setSelection({ type: 'ghost', direction: 'north' as never })).toThrow(
      RangeError,
    );
    expect(() => tool.setSelection({ type: 'zombie' as never, direction: 'up' })).toThrow(
      RangeError,
    );
    expect(tool.getMode()).toBe('add');
    expect(tool.getSelection()).toEqual({ type: 'ghost', direction: 'right' });
  });

  it('dispose restores the previous handler and is safe to call twice', () => {
    const { source, setState, options } = setup();
    const previous = vi.fn(() => undefined);
    source.onCellClick = previous;
    const tool = bindCritterTool(source, options);
    expect(source.onCellClick).not.toBe(previous);

    tool.dispose();
    expect(source.onCellClick).toBe(previous);
    tool.dispose();
    expect(source.onCellClick).toBe(previous);

    source.onCellClick!(1, 1, EVENT);
    expect(setState).not.toHaveBeenCalled();
  });
});
