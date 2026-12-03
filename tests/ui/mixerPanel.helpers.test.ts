// Unit tests for the pure helpers exported by mixerPanel.ts. Node only, with no DOM: importing the
// module must not touch `document` or `window`; only createMixerPanel() does.

import { describe, expect, it } from 'vitest';
import {
  INSTRUMENT_GROUP_ORDER,
  OCTAVE_MAX,
  OCTAVE_MIN,
  channelState,
  groupInstruments,
  levelFromPercent,
  levelPercent,
  noteTint,
  octaveOptions,
  octaveValue,
} from '../../src/ui/mixerPanel.js';
import type { InstrumentGroup, InstrumentOption } from '../../src/ui/ports.js';

function option(id: string, group: InstrumentGroup): InstrumentOption {
  return { id, label: id, group, kind: group === 'percussion' ? 'kit' : 'synth' };
}

describe('mixerPanel module', () => {
  it('imports in Node without a DOM', async () => {
    expect(typeof globalThis.document).toBe('undefined');
    expect(typeof globalThis.window).toBe('undefined');
    const module = await import('../../src/ui/mixerPanel.js');
    expect(typeof module.createMixerPanel).toBe('function');
  });
});

describe('groupInstruments', () => {
  it('orders groups by INSTRUMENT_GROUP_ORDER, keeps input order, and leaves out empty groups', () => {
    const list = [
      option('fx-creak', 'effects'),
      option('lead-1', 'lead'),
      option('synth-1', 'synth'),
      option('kit-drums', 'percussion'),
      option('lead-2', 'lead'),
      option('harmony-1', 'harmony'),
    ];

    const groups = groupInstruments(list);

    expect(groups.map((group) => group.key)).toEqual(['synth', 'lead', 'harmony', 'kit']);
    expect(groups.find((group) => group.key === 'lead')?.options.map((o) => o.id)).toEqual([
      'lead-1',
      'lead-2',
    ]);
    // Percussion and effects share the one kit group, in input order.
    expect(groups.find((group) => group.key === 'kit')?.options.map((o) => o.id)).toEqual([
      'fx-creak',
      'kit-drums',
    ]);
  });

  it('covers every group key in order and drops an unknown group', () => {
    expect(INSTRUMENT_GROUP_ORDER).toEqual(['synth', 'bass', 'lead', 'arpeggio', 'harmony', 'kit']);
    const unknown = { id: 'odd', label: 'Odd', group: 'drone', kind: 'synth' } as unknown;
    const groups = groupInstruments([option('bass-1', 'bass'), unknown as InstrumentOption]);
    expect(groups).toEqual([{ key: 'bass', options: [option('bass-1', 'bass')] }]);
    expect(groupInstruments([])).toEqual([]);
  });
});

describe('levelPercent and levelFromPercent', () => {
  it('round-trip every whole percent', () => {
    for (let percent = 0; percent <= 100; percent += 1) {
      expect(levelPercent(levelFromPercent(percent))).toBe(percent);
    }
  });

  it('clamp out-of-range values and read non-finite input as 0', () => {
    expect(levelPercent(0.754)).toBe(75);
    expect(levelPercent(1.5)).toBe(100);
    expect(levelPercent(-0.2)).toBe(0);
    expect(levelPercent(Number.NaN)).toBe(0);
    expect(levelFromPercent(150)).toBe(1);
    expect(levelFromPercent(-10)).toBe(0);
    expect(levelFromPercent(Number.NaN)).toBe(0);
  });
});

describe('octaveOptions and octaveValue', () => {
  it('lists −2..+2 lowest first, with true minus signs in the labels', () => {
    const options = octaveOptions();
    expect(options.map((o) => o.value)).toEqual(['-2', '-1', '0', '1', '2']);
    expect(options.map((o) => o.label)).toEqual(['\u22122', '\u22121', '0', '+1', '+2']);
    expect(options[0].value).toBe(String(OCTAVE_MIN));
    expect(options[options.length - 1].value).toBe(String(OCTAVE_MAX));
    expect(Object.isFrozen(options)).toBe(true);
  });

  it('rounds and clamps a channel octave to an option value', () => {
    expect(octaveValue(1)).toBe('1');
    expect(octaveValue(1.6)).toBe('2');
    expect(octaveValue(7)).toBe('2');
    expect(octaveValue(-9)).toBe('-2');
    expect(octaveValue(-0.2)).toBe('0');
    expect(octaveValue(Number.NaN)).toBe('0');
  });
});

describe('channelState', () => {
  it('lets mute win, then solo, then marks the rest suppressed while any channel is on solo', () => {
    expect(channelState(true, true, true)).toBe('muted');
    expect(channelState(true, false, false)).toBe('muted');
    expect(channelState(false, true, true)).toBe('solo');
    expect(channelState(false, false, true)).toBe('suppressed');
    expect(channelState(false, false, false)).toBe('ready');
  });
});

describe('noteTint', () => {
  it('accepts the eight Note_Colors in any case and rejects every other colour', () => {
    expect(noteTint('#ff6b00')).toBe('#ff6b00');
    expect(noteTint(' #FF69B4 ')).toBe('#ff69b4');
    expect(noteTint('#123456')).toBeNull();
    expect(noteTint('red')).toBeNull();
    expect(noteTint('')).toBeNull();
  });
});
