import { describe, expect, it } from 'vitest';
import { createCatchUpGuard } from '../../src/ui/catchUpGuard.js';

/** Half a beat at 300 BPM, the smallest gap startApp uses. */
const GAP = 100;

describe('createCatchUpGuard', () => {
  it('allows the first step', () => {
    const guard = createCatchUpGuard(() => GAP);
    expect(guard.shouldStep(5000)).toBe(true);
  });

  it('allows only the first of a burst at the same ms, and does not record the dropped ones', () => {
    const guard = createCatchUpGuard(() => GAP);
    const burst = Array.from({ length: 10 }, () => guard.shouldStep(1000));
    expect(burst).toEqual([true, ...Array<boolean>(9).fill(false)]);
    // Measured from the allowed step at 1000, not from a dropped one.
    expect(guard.shouldStep(1000 + GAP - 1)).toBe(false);
    expect(guard.shouldStep(1000 + GAP)).toBe(true);
  });

  it('allows every step when steps are one full gap apart', () => {
    const guard = createCatchUpGuard(() => GAP);
    const times = Array.from({ length: 10 }, (_, i) => 1000 + i * GAP);
    expect(times.map((t) => guard.shouldStep(t))).toEqual(Array<boolean>(10).fill(true));
  });

  it('reads the gap on every call, so a tempo change takes effect on the next step', () => {
    let gap = 500; // half a beat at 60 BPM
    const guard = createCatchUpGuard(() => gap);
    expect(guard.shouldStep(0)).toBe(true);
    expect(guard.shouldStep(200)).toBe(false);
    gap = GAP; // tempo raised to 300 BPM
    expect(guard.shouldStep(200)).toBe(true);
    gap = 500; // and back down
    expect(guard.shouldStep(400)).toBe(false);
    expect(guard.shouldStep(700)).toBe(true);
  });

  it('allows a non-finite time without recording it', () => {
    const guard = createCatchUpGuard(() => GAP);
    expect(guard.shouldStep(NaN)).toBe(true);
    expect(guard.shouldStep(Infinity)).toBe(true);
    expect(guard.shouldStep(1000)).toBe(true);
    expect(guard.shouldStep(NaN)).toBe(true);
    expect(guard.shouldStep(1000 + GAP - 1)).toBe(false);
  });
});
