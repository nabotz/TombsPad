// Property tests for the Frame_Manager viewport maths (three-hud-mixer design.md "Correctness
// Properties"). The arbitraries are top-level so later properties in this file can reuse them.

import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { viewportScissor, type BufferRect, type Rect } from '../../../src/ui/three/viewport.js';

/** Iterations per property; the spec asks for at least 100. */
const NUM_RUNS = 500;

/** A finite double of any magnitude, up to +/-Number.MAX_VALUE. */
const finiteDouble = fc.double({ noNaN: true, noDefaultInfinity: true });

const nonFinite = fc.constantFrom(Number.NaN, Infinity, -Infinity);

/** One rect position component: mostly on screen, sometimes huge or non-finite. */
const coordArb: fc.Arbitrary<number> = fc.oneof(
  { weight: 6, arbitrary: fc.double({ min: -2000, max: 4000, noNaN: true }) },
  { weight: 1, arbitrary: finiteDouble },
  { weight: 1, arbitrary: nonFinite },
);

/** One rect size: mostly a normal size, sometimes zero, negative, huge or non-finite. */
const sizeArb: fc.Arbitrary<number> = fc.oneof(
  { weight: 6, arbitrary: fc.double({ min: 0, max: 3000, noNaN: true }) },
  { weight: 1, arbitrary: fc.constant(0) },
  { weight: 1, arbitrary: fc.double({ min: -3000, max: 0, noNaN: true }) },
  { weight: 1, arbitrary: finiteDouble },
  { weight: 1, arbitrary: nonFinite },
);

const rectArb: fc.Arbitrary<Rect> = fc.record({ x: coordArb, y: coordArb, w: sizeArb, h: sizeArb });

/** A clip that partly overlaps `area` (offsets and sizes are fractions of the area size). */
function partialClip(area: Rect): fc.Arbitrary<Rect> {
  const frac = fc.double({ min: -1, max: 2, noNaN: true });
  const sizeFrac = fc.double({ min: 0, max: 2, noNaN: true });
  return fc
    .record({ fx: frac, fy: frac, fw: sizeFrac, fh: sizeFrac })
    .map(({ fx, fy, fw, fh }) => ({
      x: area.x + fx * area.w,
      y: area.y + fy * area.h,
      w: fw * area.w,
      h: fh * area.h,
    }));
}

/** A clip that lies fully beside `area` on one side (touching or with a gap). */
function disjointClip(area: Rect): fc.Arbitrary<Rect> {
  const gap = fc.double({ min: 0, max: 500, noNaN: true });
  const size = fc.double({ min: 0, max: 2000, noNaN: true });
  return fc
    .record({ side: fc.constantFrom('left', 'right', 'above', 'below'), gap, w: size, h: size })
    .map(({ side, gap: g, w, h }) => {
      switch (side) {
        case 'left':
          return { x: area.x - w - g, y: area.y, w, h };
        case 'right':
          return { x: area.x + area.w + g, y: area.y, w, h };
        case 'above':
          return { x: area.x, y: area.y - h - g, w, h };
        default:
          return { x: area.x, y: area.y + area.h + g, w, h };
      }
    });
}

/** A clip that covers `area` with some padding. */
function coveringClip(area: Rect): fc.Arbitrary<Rect> {
  return fc.double({ min: 0, max: 500, noNaN: true }).map((pad) => ({
    x: area.x - pad,
    y: area.y - pad,
    w: area.w + 2 * pad,
    h: area.h + 2 * pad,
  }));
}

/** An area and a clip: independent, partial, disjoint or covering. */
const areaClipArb: fc.Arbitrary<{ area: Rect; clip: Rect }> = rectArb.chain((area) =>
  fc
    .oneof(
      { weight: 2, arbitrary: rectArb },
      { weight: 3, arbitrary: partialClip(area) },
      { weight: 2, arbitrary: disjointClip(area) },
      { weight: 1, arbitrary: coveringClip(area) },
    )
    .map((clip) => ({ area, clip })),
);

/** Device pixel ratio: common values, above the cap of 2, zero/negative, huge or non-finite. */
const dprArb: fc.Arbitrary<number> = fc.oneof(
  { weight: 2, arbitrary: fc.constantFrom(1, 1.25, 1.5, 2, 2.625, 3, 4) },
  { weight: 3, arbitrary: fc.double({ min: 0.1, max: 2, noNaN: true }) },
  { weight: 2, arbitrary: fc.double({ min: 2, max: 8, noNaN: true }) },
  { weight: 1, arbitrary: fc.double({ min: -4, max: 0, noNaN: true }) },
  { weight: 1, arbitrary: finiteDouble },
  { weight: 1, arbitrary: nonFinite },
);

/** Optional dpr cap: usually the default, sometimes an explicit value. */
const maxDprArb: fc.Arbitrary<number | undefined> = fc.oneof(
  { weight: 3, arbitrary: fc.constant(undefined) },
  { weight: 1, arbitrary: fc.double({ min: 0.5, max: 4, noNaN: true }) },
);

function expectIntegerRect(r: BufferRect): void {
  for (const key of ['x', 'y', 'w', 'h'] as const) {
    expect(Number.isFinite(r[key])).toBe(true);
    expect(Number.isInteger(r[key])).toBe(true);
  }
}

describe('viewportScissor properties', () => {
  // Feature: three-hud-mixer, Property 1: Scissor lies inside the viewport
  // **Validates: Requirements 4.8, 4.9**
  it('Feature: three-hud-mixer, Property 1: Scissor lies inside the viewport', () => {
    fc.assert(
      fc.property(areaClipArb, dprArb, maxDprArb, ({ area, clip }, dpr, maxDpr) => {
        const { viewport, scissor } = viewportScissor(area, clip, dpr, maxDpr);

        expectIntegerRect(viewport);
        expectIntegerRect(scissor);

        expect(viewport.w).toBeGreaterThanOrEqual(0);
        expect(viewport.h).toBeGreaterThanOrEqual(0);
        expect(scissor.w).toBeGreaterThanOrEqual(0);
        expect(scissor.h).toBeGreaterThanOrEqual(0);

        expect(scissor.x).toBeGreaterThanOrEqual(viewport.x);
        expect(scissor.y).toBeGreaterThanOrEqual(viewport.y);
        expect(scissor.x + scissor.w).toBeLessThanOrEqual(viewport.x + viewport.w);
        expect(scissor.y + scissor.h).toBeLessThanOrEqual(viewport.y + viewport.h);
      }),
      { numRuns: NUM_RUNS },
    );
  });
});
