// Property tests for the popover placement maths (ui-polish design.md "Correctness Properties",
// Property 3), plus the margin floor for any finite input and the non-finite fallback.
// Node only: popoverLayout.ts is pure.

import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { computePopoverLayout, DEFAULT_POPOVER_MARGIN } from '../../src/ui/popoverLayout.js';
import type { Rect } from '../../src/ui/popoverLayout.js';

interface Box {
  readonly width: number;
  readonly height: number;
}

/** The margin computePopoverLayout actually uses for a `margin` argument. */
function effectiveMargin(margin: number | undefined): number {
  if (margin === undefined || !Number.isFinite(margin)) return DEFAULT_POPOVER_MARGIN;
  return Math.max(0, margin);
}

/** An anchor anywhere from one viewport off-screen on either side, fractional like a DOMRect. */
function anchorArb(viewport: Box): fc.Arbitrary<Rect> {
  const span = (length: number): fc.Arbitrary<number> =>
    fc.double({ min: -length - 50, max: 2 * length + 50, noNaN: true });
  return fc.record({
    x: span(viewport.width),
    y: span(viewport.height),
    width: fc.double({ min: 0, max: 400, noNaN: true }),
    height: fc.double({ min: 0, max: 200, noNaN: true }),
  });
}

/**
 * A case where the popover fits: viewport = size + 2·margin + slack on each axis. Viewport, size
 * and margin are whole pixels (innerWidth and offsetWidth are integers), so the precondition
 * holds exactly. The margin is omitted about a fifth of the time to cover the default.
 */
const fitsArb = fc
  .record({
    margin: fc.option(fc.integer({ min: 0, max: 48 }), { nil: undefined, freq: 4 }),
    roomWidth: fc.integer({ min: 0, max: 3000 }),
    roomHeight: fc.integer({ min: 0, max: 2000 }),
  })
  .chain(({ margin, roomWidth, roomHeight }) => {
    const m = effectiveMargin(margin);
    const viewport = { width: roomWidth + 2 * m, height: roomHeight + 2 * m };
    return fc.record({
      margin: fc.constant(margin),
      viewport: fc.constant(viewport),
      size: fc.record({
        width: fc.integer({ min: 0, max: roomWidth }),
        height: fc.integer({ min: 0, max: roomHeight }),
      }),
      anchor: anchorArb(viewport),
    });
  });

const finiteArb = fc.double({ noNaN: true, noDefaultInfinity: true });

/** The nine numeric inputs, in the order anchor x/y/width/height, size, viewport, margin. */
type Inputs = [number, number, number, number, number, number, number, number, number];

/** Lay out `values`, passing values[8] as the margin, or no margin when `omitMargin` is set. */
function layoutFor(values: Inputs, omitMargin = false) {
  const [x, y, width, height, sizeWidth, sizeHeight, viewWidth, viewHeight, margin] = values;
  return computePopoverLayout(
    { x, y, width, height },
    { width: sizeWidth, height: sizeHeight },
    { width: viewWidth, height: viewHeight },
    omitMargin ? undefined : margin,
  );
}

const inputsArb: fc.Arbitrary<Inputs> = fc.tuple(
  finiteArb,
  finiteArb,
  finiteArb,
  finiteArb,
  finiteArb,
  finiteArb,
  finiteArb,
  finiteArb,
  finiteArb,
);

describe('computePopoverLayout properties', () => {
  // Feature: ui-polish, Property 3: The popover stays inside the viewport
  // **Validates: Requirements 4.6**
  it('Feature: ui-polish, Property 3: The popover stays inside the viewport', () => {
    fc.assert(
      fc.property(fitsArb, ({ margin, viewport, size, anchor }) => {
        const m = effectiveMargin(margin);
        const layout = computePopoverLayout(anchor, size, viewport, margin);

        expect(layout.left).toBeGreaterThanOrEqual(m);
        expect(layout.left).toBeLessThanOrEqual(viewport.width - size.width - m);
        expect(layout.top).toBeGreaterThanOrEqual(m);
        expect(layout.top).toBeLessThanOrEqual(viewport.height - size.height - m);
        expect(layout.overflow).toBe(false);
        expect(['above', 'below']).toContain(layout.placement);
      }),
      { numRuns: 300 },
    );
  });

  it('never places the popover before the margin, for any finite input', () => {
    fc.assert(
      fc.property(inputsArb, fc.boolean(), (values, omitMargin) => {
        const layout = layoutFor(values, omitMargin);
        const floor = effectiveMargin(omitMargin ? undefined : values[8]);

        expect(layout.left).toBeGreaterThanOrEqual(floor);
        expect(layout.top).toBeGreaterThanOrEqual(floor);
      }),
      { numRuns: 300 },
    );
  });

  it('never throws on non-finite input and falls back to the margin corner', () => {
    const badArb = fc.constantFrom(Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY);
    fc.assert(
      fc.property(inputsArb, fc.integer({ min: 0, max: 8 }), badArb, (values, index, bad) => {
        const inputs = [...values] as Inputs;
        inputs[index] = bad;

        let layout: ReturnType<typeof computePopoverLayout> | undefined;
        expect(() => {
          layout = layoutFor(inputs);
        }).not.toThrow();

        const m = effectiveMargin(inputs[8]);
        expect(layout).toEqual({ left: m, top: m, placement: 'below', overflow: true });
      }),
      { numRuns: 200 },
    );
  });
});
