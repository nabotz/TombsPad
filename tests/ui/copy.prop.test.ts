// Property test for the HUD copy table (ui-polish design.md "Correctness Properties", Property 4):
// every leaf string of COPY, and every string the parameterised helpers build, is well formed.
// Also checks that COPY is deeply frozen. Node only: copy.ts is pure.

import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { SCALE_IDS, TEMPO_MAX, TEMPO_MIN } from '../../src/core/model/index.js';
import type { ColorIndex } from '../../src/core/model/index.js';
import {
  BANNED_JARGON,
  BANNED_PHRASES,
  COPY,
  copyStrings,
  critterControlLabel,
  exampleLoaded,
  inspectorTitle,
  instrumentLabel,
  octaveLabel,
  percentValueText,
  runeLabel,
  runeTip,
  settingsSummary,
  soundsLoading,
  tempoValueText,
} from '../../src/ui/copy.js';

/** Longest allowed copy string (the voice rule in copy.ts and ui-polish task 1.7). */
const MAX_LENGTH = 90;

/** Asserts the Property 4 rules for one string; `where` names it in a failure. */
function expectWellFormed(text: string, where: string): void {
  expect(typeof text, where).toBe('string');
  expect(text.trim().length, `${where} is blank`).toBeGreaterThan(0);
  expect(text.length, `${where} is longer than ${MAX_LENGTH}: ${text}`).toBeLessThanOrEqual(
    MAX_LENGTH,
  );
  const lower = text.toLowerCase();
  for (const phrase of BANNED_PHRASES) {
    expect(lower.includes(phrase.toLowerCase()), `${where} has "${phrase}"`).toBe(false);
  }
  for (const jargon of BANNED_JARGON) {
    expect(lower.includes(jargon), `${where} has "${jargon}"`).toBe(false);
  }
  // "BPM" is only allowed as the bare unit label beside the tempo value.
  if (/\bbpm\b/i.test(text)) expect(text.trim(), `${where} uses BPM in a sentence`).toBe('BPM');
}

// Generated arguments for the helpers, drawn from the values the HUD actually passes.

const nameWordArb = fc.constantFrom(
  'Graveyard',
  'Lullaby',
  'Midnight',
  'Waltz',
  'Crypt',
  'Creep',
  'Hollow',
  'Moon',
  'Bone',
  'March',
);
const exampleNameArb = fc
  .array(nameWordArb, { minLength: 1, maxLength: 3 })
  .map((words) => words.join(' '));
const colorIndexArb = fc.integer({ min: 0, max: 7 }).map((index) => index as ColorIndex);
const kitSoundArb = fc.constantFrom('Kick', 'Snare', 'Bone rattle', 'Creaking door', 'Owl hoot');
const critterNameArb = fc.constantFrom(...Object.values(COPY.critters.names));
const mixerControlArb = fc.constantFrom<string>(
  COPY.mixer.instrument,
  COPY.mixer.level,
  COPY.mixer.mute,
  COPY.mixer.solo,
  COPY.mixer.more,
  COPY.mixer.octave,
  COPY.mixer.reverb,
  COPY.mixer.audition,
);
const tempoArb = fc.integer({ min: TEMPO_MIN, max: TEMPO_MAX });
const instrumentIdArb = fc.constantFrom(
  ...Object.keys(COPY.instruments.names),
  'synth-not-in-table',
  'kit-new-pack',
);
const catalogNameArb = fc.constantFrom('Velvet Pad', 'Bone Marimba', 'Old Radio Choir');

/** One helper call with generated arguments: its name (for failures) and the string it built. */
const helperStringArb: fc.Arbitrary<{ helper: string; text: string }> = fc.oneof(
  exampleNameArb.map((name) => ({ helper: 'exampleLoaded', text: exampleLoaded(name) })),
  colorIndexArb.map((index) => ({ helper: 'runeLabel', text: runeLabel(index) })),
  fc
    .tuple(colorIndexArb, fc.option(kitSoundArb, { nil: undefined }))
    .map(([index, sound]) => ({ helper: 'runeTip', text: runeTip(index, sound) })),
  fc.tuple(critterNameArb, mixerControlArb).map(([name, control]) => ({
    helper: 'critterControlLabel',
    text: critterControlLabel(name, control),
  })),
  fc
    .tuple(critterNameArb, fc.nat({ max: 0xffffffff }))
    .map(([name, id]) => ({ helper: 'inspectorTitle', text: inspectorTitle(name, id) })),
  fc
    .integer({ min: -12, max: 12 })
    .map((shift) => ({ helper: 'octaveLabel', text: octaveLabel(shift) })),
  tempoArb.map((tempo) => ({ helper: 'tempoValueText', text: tempoValueText(tempo) })),
  fc
    .integer({ min: 1, max: 999 })
    .chain((total) => fc.tuple(fc.integer({ min: 0, max: total }), fc.constant(total)))
    .map(([loaded, total]) => ({ helper: 'soundsLoading', text: soundsLoading(loaded, total) })),
  fc.tuple(instrumentIdArb, catalogNameArb).map(([id, fallback]) => ({
    helper: 'instrumentLabel',
    text: instrumentLabel(id, fallback),
  })),
  fc
    .tuple(tempoArb, fc.constantFrom(...SCALE_IDS))
    .map(([tempo, scale]) => ({ helper: 'settingsSummary', text: settingsSummary(tempo, scale) })),
  fc
    .integer({ min: 0, max: 100 })
    .map((percent) => ({ helper: 'percentValueText', text: percentValueText(percent) })),
);

/** Every object or array under `node`, `node` included. */
function objectNodes(node: unknown): object[] {
  if (typeof node !== 'object' || node === null) return [];
  return [node, ...Object.values(node).flatMap((child: unknown) => objectNodes(child))];
}

describe('copy table properties', () => {
  // Feature: ui-polish, Property 4: The copy table is well formed
  // **Validates: Requirements 7.1, 7.3**
  it('Feature: ui-polish, Property 4: The copy table is well formed', () => {
    const strings = copyStrings();
    expect(strings.length).toBeGreaterThan(0);

    // `examples` checks every leaf string once on top of the random draws.
    fc.assert(
      fc.property(fc.constantFrom(...strings), (text) => {
        expectWellFormed(text, 'COPY string');
      }),
      { numRuns: 100, examples: strings.map((text) => [text]) },
    );

    fc.assert(
      fc.property(helperStringArb, ({ helper, text }) => {
        expectWellFormed(text, helper);
      }),
      { numRuns: 300 },
    );
  });

  it('COPY is deeply frozen', () => {
    const nodes = objectNodes(COPY);
    expect(nodes.length).toBeGreaterThan(1);
    for (const node of nodes) expect(Object.isFrozen(node)).toBe(true);
  });
});
