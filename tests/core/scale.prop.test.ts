import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import type { ColorIndex } from '../../src/core/model';
import { colorToNote, midiToHz, SCALE_IDS } from '../../src/core/scale';

describe('ScaleSystem property tests', () => {
  it('colorToNote returns non-null integer in [21,108] for every scale', () => {
    for (const id of SCALE_IDS) {
      fc.assert(
        fc.property(fc.integer({ min: 0, max: 7 }), (i) => {
          const note = colorToNote(id, i as ColorIndex);
          return note !== null && Number.isInteger(note) && note >= 21 && note <= 108;
        }),
      );
    }
  });

  it('colorToNote is deterministic', () => {
    for (const id of SCALE_IDS) {
      fc.assert(
        fc.property(fc.integer({ min: 0, max: 7 }), (i) => {
          return colorToNote(id, i as ColorIndex) === colorToNote(id, i as ColorIndex);
        }),
      );
    }
  });

  it('colorToNote is monotonically non-decreasing', () => {
    for (const id of SCALE_IDS) {
      fc.assert(
        fc.property(fc.integer({ min: 0, max: 6 }), (i) => {
          const a = colorToNote(id, i as ColorIndex);
          const b = colorToNote(id, (i + 1) as ColorIndex);
          return a !== null && b !== null && a <= b;
        }),
      );
    }
  });

  it('colorToNote returns null for out-of-range input', () => {
    fc.assert(
      fc.property(
        fc.oneof(fc.integer({ max: -1 }), fc.integer({ min: 8 })),
        (i) => colorToNote('pentatonic_minor', i as unknown as ColorIndex) === null,
      ),
    );
  });

  it('midiToHz(69) equals 440Hz', () => {
    expect(Math.abs(midiToHz(69) - 440)).toBeLessThan(0.001);
  });
});
