// Unit tests for the pure helpers exported by settingsPopover.ts, and the copy.ts helpers it uses
// for its summary and Volume readout. Node only, with no DOM: importing settingsPopover.ts (and
// popover.ts through it) must not touch `document` or `window`.

import { describe, expect, it } from 'vitest';
import { TEMPO_MAX, TEMPO_MIN } from '../../src/core/model/index.js';
import { COPY, percentValueText, settingsSummary } from '../../src/ui/copy.js';
import {
  TEMPO_STEP,
  masterPercent,
  shouldCommitTempo,
  stepTempo,
} from '../../src/ui/settingsPopover.js';

describe('settingsPopover and popover modules', () => {
  it('import in Node without a DOM', async () => {
    expect(typeof globalThis.document).toBe('undefined');
    expect(typeof globalThis.window).toBe('undefined');
    const settings = await import('../../src/ui/settingsPopover.js');
    const popover = await import('../../src/ui/popover.js');
    expect(typeof settings.createSettingsPopover).toBe('function');
    expect(typeof popover.createPopover).toBe('function');
  });
});

describe('stepTempo', () => {
  it('adds the delta without snapping to the step grid', () => {
    expect(TEMPO_STEP).toBe(5);
    expect(stepTempo(120, TEMPO_STEP)).toBe(125);
    expect(stepTempo(116, TEMPO_STEP)).toBe(121);
    expect(stepTempo(116, -TEMPO_STEP)).toBe(111);
  });

  it('clamps to the tempo range and leaves NaN for the port to reject', () => {
    expect(stepTempo(TEMPO_MAX - 2, TEMPO_STEP)).toBe(TEMPO_MAX);
    expect(stepTempo(TEMPO_MAX, TEMPO_STEP)).toBe(TEMPO_MAX);
    expect(stepTempo(TEMPO_MIN + 2, -TEMPO_STEP)).toBe(TEMPO_MIN);
    expect(stepTempo(TEMPO_MIN, -TEMPO_STEP)).toBe(TEMPO_MIN);
    expect(stepTempo(Number.NaN, TEMPO_STEP)).toBeNaN();
  });
});

describe('shouldCommitTempo', () => {
  it('skips an entry that already shows the stored tempo', () => {
    expect(shouldCommitTempo('120', 120)).toBe(false);
    expect(shouldCommitTempo('125', 120)).toBe(true);
    expect(shouldCommitTempo('', 120)).toBe(true);
    expect(shouldCommitTempo('120.0', 120)).toBe(true);
  });
});

describe('masterPercent', () => {
  it('rounds to a whole percent, clamps, and reads non-finite input as 0', () => {
    expect(masterPercent(0.75)).toBe(75);
    expect(masterPercent(0.333)).toBe(33);
    expect(masterPercent(0)).toBe(0);
    expect(masterPercent(1)).toBe(100);
    expect(masterPercent(1.4)).toBe(100);
    expect(masterPercent(-0.3)).toBe(0);
    expect(masterPercent(Number.NaN)).toBe(0);
    expect(masterPercent(Number.POSITIVE_INFINITY)).toBe(0);
  });
});

describe('copy helpers used by the popover', () => {
  it('build the anchor summary and the percent readout', () => {
    expect(settingsSummary(116, 'harmonic_minor')).toBe('116 \u00b7 Harmonic minor');
    expect(percentValueText(masterPercent(0.75))).toBe('75%');
    expect(COPY.settings.slowerGlyph).toBe('\u2212');
    expect(COPY.settings.fasterGlyph).toBe('+');
  });
});
