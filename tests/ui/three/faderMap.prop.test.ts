// Property test for the HUD_3D fader mapping (three-hud-mixer design.md "Correctness Properties").

import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { handleToLevel, levelToHandle } from '../../../src/ui/three/faderMap.js';

/** Iterations per property; the spec asks for at least 100. */
const NUM_RUNS = 300;

/** An integer Level percent, as the overlay range input reports it. */
const percentArb = fc.integer({ min: 0, max: 100 });

/**
 * A finite slot travel > 0 over a wide range. fast-check samples doubles across their bit
 * patterns, so tiny, slot-sized (60..300) and huge travels all show up.
 */
const travelArb = fc.oneof(
  {
    weight: 3,
    arbitrary: fc.double({ min: 1e-3, max: 1e6, noNaN: true, noDefaultInfinity: true }),
  },
  { weight: 1, arbitrary: fc.constantFrom(1e-3, 1, 60, 300, 1e6) },
);

describe('faderMap properties', () => {
  // Feature: three-hud-mixer, Property 3: Fader level ↔ handle round-trip
  // **Validates: Requirements 9.4, 9.5**
  it('Feature: three-hud-mixer, Property 3: Fader level ↔ handle round-trip', () => {
    fc.assert(
      fc.property(percentArb, percentArb, travelArb, (p, q, travel) => {
        const offset = levelToHandle(p / 100, travel);

        // Round trip back to the same integer percent.
        expect(Math.round(handleToLevel(offset, travel) * 100)).toBe(p);

        // The handle stays inside the slot.
        expect(offset).toBeGreaterThanOrEqual(0);
        expect(offset).toBeLessThanOrEqual(travel);

        // A higher percent never moves the handle down.
        const [lo, hi] = p <= q ? [p, q] : [q, p];
        expect(levelToHandle(lo / 100, travel)).toBeLessThanOrEqual(
          levelToHandle(hi / 100, travel),
        );

        // Ends of the slot: 0% at the bottom, 100% at the top.
        expect(levelToHandle(0, travel)).toBe(0);
        expect(levelToHandle(1, travel)).toBe(travel);
      }),
      { numRuns: NUM_RUNS },
    );
  });
});
