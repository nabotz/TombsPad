import { describe, expect, it } from 'vitest';
import { createInitialState, withCell } from '../../src/core/model/index.js';
import { encodeState } from '../../src/core/share/index.js';
import { resolveInitialState } from '../../src/ui/initialState.js';

function linkState() {
  const base = createInitialState();
  return {
    ...base,
    grid: withCell(base.grid, 3, 4, { colorIndex: 2 }),
    critters: [
      { id: 0, type: 'ghost' as const, position: { x: 1, y: 2 }, direction: 'right' as const },
    ],
    nextCritterId: 1,
  };
}

describe('resolveInitialState', () => {
  it('uses a valid 16x16 share link (with the leading #)', () => {
    const state = linkState();
    const result = resolveInitialState(`#${encodeState(state)}`);
    expect(result.source).toBe('link');
    expect(result.reason).toBeUndefined();
    expect(result.state).toEqual(state);
  });

  it('uses a valid 16x16 share link (without the leading #)', () => {
    const state = linkState();
    const result = resolveInitialState(encodeState(state));
    expect(result.source).toBe('link');
    expect(result.state).toEqual(state);
  });

  it.each(['', '#'])('starts a new pad for an empty hash %j', (hash) => {
    const result = resolveInitialState(hash);
    expect(result.source).toBe('new');
    expect(result.reason).toBe('empty');
    expect(result.state).toEqual(createInitialState());
  });

  it.each(['#garbage', 'garbage', '#v1.!!!', 'v1.AAAA'])(
    'starts a new pad with a reason for garbage %j',
    (hash) => {
      const result = resolveInitialState(hash);
      expect(result.source).toBe('new');
      expect(typeof result.reason).toBe('string');
      expect(result.reason).not.toBe('');
      expect(result.state).toEqual(createInitialState());
    },
  );

  it.each([true, false])('uses a valid 8x8 link (leading # = %s)', (withHash) => {
    const state = createInitialState({ width: 8, height: 8 });
    const encoded = encodeState(state);
    const result = resolveInitialState(withHash ? `#${encoded}` : encoded);
    expect(result.source).toBe('link');
    expect(result.reason).toBeUndefined();
    expect(result.state).toEqual(state);
  });

  it('uses a valid 32x32 link', () => {
    const base = createInitialState({ width: 32, height: 32 });
    const state = { ...base, grid: withCell(base.grid, 31, 31, { colorIndex: 5 }) };
    const result = resolveInitialState(`#${encodeState(state)}`);
    expect(result.source).toBe('link');
    expect(result.reason).toBeUndefined();
    expect(result.state).toEqual(state);
  });

  it.each([
    [7, 7],
    [33, 33],
    [8, 33],
  ])('starts a new 16x16 pad for a valid %ix%i link outside 8-32', (width, height) => {
    const encoded = encodeState(createInitialState({ width, height }));
    const result = resolveInitialState(`#${encoded}`);
    expect(result.source).toBe('new');
    expect(result.reason).toBe(`grid is ${width}x${height}, outside the supported 8-32 range`);
    expect(result.state).toEqual(createInitialState());
    expect(result.state.grid.width).toBe(16);
    expect(result.state.grid.height).toBe(16);
  });
});
