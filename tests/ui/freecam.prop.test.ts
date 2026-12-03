// Property tests for the Freecam_Module (design.md "Correctness Properties"). The arbitraries are
// top-level so later properties in this file (pitch, horizon, front view) can reuse them.

import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  FREECAM_PITCH_EPS,
  GRAVEYARD_BOUNDS,
  step,
  type Bounds3,
  type FreecamInput,
  type FreecamPose,
  type Vec3,
} from '../../src/ui/freecam.js';

/** Iterations per property; the spec asks for at least 100. */
const NUM_RUNS = 300;

/** Any double, NaN and +/-Infinity included (fast-check's default `fc.double()`). */
const anyDouble = fc.double();

/** A finite double of any magnitude, up to +/-Number.MAX_VALUE. */
const finiteDouble = fc.double({ noNaN: true, noDefaultInfinity: true });

/**
 * One position component: mostly near the graveyard (inside and just outside the box), plus
 * extreme finite values and non-finite values, so the clamp is hit from every side.
 */
const positionComponentArb: fc.Arbitrary<number> = fc.oneof(
  { weight: 4, arbitrary: fc.double({ min: -60, max: 60, noNaN: true }) },
  { weight: 2, arbitrary: finiteDouble },
  { weight: 1, arbitrary: fc.constantFrom(Number.NaN, Infinity, -Infinity) },
);

const positionArb: fc.Arbitrary<Vec3> = fc.record({
  x: positionComponentArb,
  y: positionComponentArb,
  z: positionComponentArb,
});

/** An angle: mostly in a few turns, sometimes any double (huge, NaN, +/-Infinity). */
const angleArb: fc.Arbitrary<number> = fc.oneof(
  { weight: 3, arbitrary: fc.double({ min: -10, max: 10, noNaN: true }) },
  { weight: 1, arbitrary: anyDouble },
);

/** A pose with any position (often out of bounds), any yaw and pitch, and any roll. */
const freecamPoseArb: fc.Arbitrary<FreecamPose> = fc.record({
  position: positionArb,
  yaw: angleArb,
  pitch: angleArb,
  roll: angleArb,
});

/** One frame of input: any held keys and any look deltas, extreme and non-finite included. */
const freecamInputArb: fc.Arbitrary<FreecamInput> = fc.record({
  forward: fc.boolean(),
  back: fc.boolean(),
  strafeLeft: fc.boolean(),
  strafeRight: fc.boolean(),
  up: fc.boolean(),
  down: fc.boolean(),
  rollLeft: fc.boolean(),
  rollRight: fc.boolean(),
  yawDelta: angleArb,
  pitchDelta: angleArb,
});

/** Frame time: usually a normal frame, sometimes long, negative, huge or non-finite. */
const dtArb: fc.Arbitrary<number> = fc.oneof(
  { weight: 3, arbitrary: fc.double({ min: 0, max: 0.1, noNaN: true }) },
  { weight: 1, arbitrary: fc.double({ min: 0, max: 100, noNaN: true }) },
  { weight: 1, arbitrary: anyDouble },
);

/**
 * One bounds axis with finite min <= max, as `step` requires: two sorted finite doubles, either
 * near the graveyard or of any magnitude, and sometimes a single point (min === max).
 */
const axisRangeArb: fc.Arbitrary<{ min: number; max: number }> = fc.oneof(
  {
    weight: 3,
    arbitrary: fc
      .tuple(
        fc.double({ min: -50, max: 50, noNaN: true }),
        fc.double({ min: -50, max: 50, noNaN: true }),
      )
      .map(([a, b]) => ({ min: Math.min(a, b), max: Math.max(a, b) })),
  },
  {
    weight: 1,
    arbitrary: fc
      .tuple(finiteDouble, finiteDouble)
      .map(([a, b]) => ({ min: Math.min(a, b), max: Math.max(a, b) })),
  },
  { weight: 1, arbitrary: finiteDouble.map((v) => ({ min: v, max: v })) },
);

const bounds3Arb: fc.Arbitrary<Bounds3> = fc
  .tuple(axisRangeArb, axisRangeArb, axisRangeArb)
  .map(([x, y, z]) => ({
    min: { x: x.min, y: y.min, z: z.min },
    max: { x: x.max, y: y.max, z: z.max },
  }));

/** Every component of `p` is finite and inside `bounds` on its axis. */
function expectInside(p: Vec3, bounds: Bounds3): void {
  for (const axis of ['x', 'y', 'z'] as const) {
    expect(Number.isFinite(p[axis])).toBe(true);
    expect(p[axis]).toBeGreaterThanOrEqual(bounds.min[axis]);
    expect(p[axis]).toBeLessThanOrEqual(bounds.max[axis]);
  }
}

describe('Freecam_Module properties', () => {
  // Feature: altar-update, Property 3: Freecam stays in the graveyard
  // **Validates: Requirements 5.3**
  it('Feature: altar-update, Property 3: Freecam stays in the graveyard', () => {
    fc.assert(
      fc.property(freecamPoseArb, freecamInputArb, dtArb, bounds3Arb, (pose, input, dt, bounds) => {
        expectInside(step(pose, input, dt, bounds).position, bounds);
      }),
      { numRuns: NUM_RUNS },
    );
  });

  // Feature: altar-update, Property 3: Freecam stays in the graveyard (default bounds)
  // **Validates: Requirements 5.3**
  it('Feature: altar-update, Property 3: Freecam stays in the graveyard (GRAVEYARD_BOUNDS by default)', () => {
    fc.assert(
      fc.property(freecamPoseArb, freecamInputArb, dtArb, (pose, input, dt) => {
        expectInside(step(pose, input, dt).position, GRAVEYARD_BOUNDS);
      }),
      { numRuns: NUM_RUNS },
    );
  });

  // Feature: altar-update, Property 4: Freecam pitch is clamped
  // **Validates: Requirements 5.4**
  it('Feature: altar-update, Property 4: Freecam pitch is clamped', () => {
    fc.assert(
      fc.property(freecamPoseArb, freecamInputArb, dtArb, bounds3Arb, (pose, input, dt, bounds) => {
        const { pitch } = step(pose, input, dt, bounds);
        expect(Number.isFinite(pitch)).toBe(true);
        // Strictly inside (-PI/2, PI/2), and within the documented closed range.
        expect(pitch).toBeGreaterThan(-Math.PI / 2);
        expect(pitch).toBeLessThan(Math.PI / 2);
        expect(pitch).toBeGreaterThanOrEqual(-Math.PI / 2 + FREECAM_PITCH_EPS);
        expect(pitch).toBeLessThanOrEqual(Math.PI / 2 - FREECAM_PITCH_EPS);
      }),
      { numRuns: NUM_RUNS },
    );
  });
});
