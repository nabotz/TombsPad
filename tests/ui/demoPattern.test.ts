import { describe, expect, it } from 'vitest';
import { isValidState, step } from '../../src/core/model/index.js';
import { createDemoState } from '../../src/ui/demoPattern.js';

describe('createDemoState', () => {
  it('builds a valid 16x16 4-channel state that triggers all 4 critters on beat 1', () => {
    const demo = createDemoState();
    expect(isValidState(demo)).toBe(true);
    expect(demo.grid.width).toBe(16);
    expect(demo.grid.height).toBe(16);
    expect(demo.critters.map((c) => c.type).sort()).toEqual(['bat', 'ghost', 'pumpkin', 'spider']);

    const firstBeat = step(demo);
    expect(firstBeat.notes).toHaveLength(4);
    expect(firstBeat.notes.map((n) => n.critterType).sort()).toEqual([
      'bat',
      'ghost',
      'pumpkin',
      'spider',
    ]);
  });
});
