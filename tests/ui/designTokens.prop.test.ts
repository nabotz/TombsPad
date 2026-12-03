// Property tests for the HUD design tokens (ui-polish design.md "Correctness Properties",
// Properties 1 and 2), plus range and symmetry checks for contrastRatio. Node only: the token
// module is pure.

import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { ColorIndex } from '../../src/core/model/index.js';
import {
  ACCENTS,
  CANDLE,
  NOTE_COLORS,
  TEXT_ON_STONE,
  contrastRatio,
  onNoteColor,
} from '../../src/ui/designTokens.js';

/** WCAG 2.x AA for normal-size text (Requirement 1.4). */
const MIN_CONTRAST = 4.5;

/** The eight Note_Colors from Requirement 2.1, in palette order. */
const SPEC_NOTE_COLORS = [
  '#ff6b00',
  '#8b00ff',
  '#00ff41',
  '#ff0040',
  '#ffff00',
  '#00cfff',
  '#ff69b4',
  '#ffffff',
];

const colorIndexArb: fc.Arbitrary<ColorIndex> = fc
  .integer({ min: 0, max: NOTE_COLORS.length - 1 })
  .map((index) => index as ColorIndex);

/** A random sRGB colour as `#rrggbb` or, about a quarter of the time, as `#rgb`. */
const hexArb: fc.Arbitrary<string> = fc.oneof(
  {
    weight: 3,
    arbitrary: fc
      .integer({ min: 0, max: 0xffffff })
      .map((value) => `#${value.toString(16).padStart(6, '0')}`),
  },
  {
    weight: 1,
    arbitrary: fc
      .integer({ min: 0, max: 0xfff })
      .map((value) => `#${value.toString(16).padStart(3, '0')}`),
  },
);

describe('design token properties', () => {
  // Feature: ui-polish, Property 1: Text on stone meets the contrast floor
  // **Validates: Requirements 1.4**
  it('Feature: ui-polish, Property 1: Text on stone meets the contrast floor', () => {
    // `examples` runs every pair once on top of the random draws, so none can be skipped.
    fc.assert(
      fc.property(fc.constantFrom(...TEXT_ON_STONE), (pair) => {
        expect(contrastRatio(pair.fg, pair.bg), pair.role).toBeGreaterThanOrEqual(MIN_CONTRAST);
      }),
      { numRuns: 100, examples: TEXT_ON_STONE.map((pair) => [pair]) },
    );

    // The active-state text picked by onNoteColor on each note-coloured fill.
    fc.assert(
      fc.property(colorIndexArb, (index) => {
        const ratio = contrastRatio(onNoteColor(index), NOTE_COLORS[index]);
        expect(ratio, `note ${index}`).toBeGreaterThanOrEqual(MIN_CONTRAST);
      }),
      {
        numRuns: 100,
        examples: NOTE_COLORS.map((_, index) => [index as ColorIndex] as [ColorIndex]),
      },
    );
  });

  // Feature: ui-polish, Property 2: Every accent is a note colour or the candle accent
  // **Validates: Requirements 2.1, 2.2**
  it('Feature: ui-polish, Property 2: Every accent is a note colour or the candle accent', () => {
    expect([...NOTE_COLORS]).toEqual(SPEC_NOTE_COLORS);

    const allowed = new Set<string>([...NOTE_COLORS, CANDLE]);
    fc.assert(
      fc.property(fc.constantFrom(...ACCENTS), (accent) => {
        expect(allowed.has(accent), accent).toBe(true);
      }),
      { numRuns: 100, examples: ACCENTS.map((accent) => [accent]) },
    );
  });

  it('contrastRatio is symmetric and stays within [1, 21]', () => {
    fc.assert(
      fc.property(hexArb, hexArb, (a, b) => {
        const forward = contrastRatio(a, b);
        expect(contrastRatio(b, a)).toBe(forward);
        expect(forward).toBeGreaterThanOrEqual(1);
        expect(forward).toBeLessThanOrEqual(21);
      }),
      { numRuns: 200 },
    );

    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 10);
    expect(contrastRatio('#abc', '#aabbcc')).toBe(1);
  });
});
