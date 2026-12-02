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

  it.each([true, false])('rejects a valid 8x8 link (leading # = %s)', (withHash) => {
    const encoded = encodeState(createInitialState({ width: 8, height: 8 }));
    const result = resolveInitialState(withHash ? `#${encoded}` : encoded);
    expect(result.source).toBe('new');
    expect(result.reason).toBe('grid is 8x8, expected 16x16');
    expect(result.state).toEqual(createInitialState());
    expect(result.state.grid.width).toBe(16);
    expect(result.state.grid.height).toBe(16);
  });
});
