import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { createInitialState, withCell } from '../../src/core/model/index.js';
import type { State } from '../../src/core/model/index.js';
import { decodeState, encodeState } from '../../src/core/share/index.js';
import { GRID_SIZE_MAX, GRID_SIZE_MIN } from '../../src/ui/gridResize.js';
import { resolveInitialState } from '../../src/ui/initialState.js';
import { stateArb } from '../core/model/arbitraries.js';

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

/** A valid State whose width and height are each drawn from GRID_SIZE_MIN..GRID_SIZE_MAX. */
const customGridStateArb: fc.Arbitrary<State> = fc
  .tuple(
    fc.integer({ min: GRID_SIZE_MIN, max: GRID_SIZE_MAX }),
    fc.integer({ min: GRID_SIZE_MIN, max: GRID_SIZE_MAX }),
  )
  .chain(([width, height]) => stateArb({ width, height }));

const PROPERTY_9_RUNS = 100;

describe('Feature: altar-update, Property 9: Share round-trips custom grids', () => {
  // **Validates: Requirements 9.1, 9.2**
  it('decodes and resolves every 8-32 Active_Field back to the same state', () => {
    let runs = 0;
    fc.assert(
      fc.property(customGridStateArb, (state) => {
        runs += 1;
        const encoded = encodeState(state);
        const decoded = decodeState(encoded);
        expect(decoded.ok).toBe(true);
        if (decoded.ok) expect(decoded.state).toEqual(state);

        const resolved = resolveInitialState(`#${encoded}`);
        expect(resolved.source).toBe('link');
        expect(resolved.reason).toBeUndefined();
        expect(resolved.state).toEqual(state);
      }),
      { numRuns: PROPERTY_9_RUNS },
    );
    expect(runs).toBeGreaterThanOrEqual(PROPERTY_9_RUNS);
  });
});
