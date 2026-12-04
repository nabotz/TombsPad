import { describe, expect, it } from 'vitest';
import { getPresetOrDefault } from '../../src/audio/presets';
import { instrumentNotes } from '../../src/ui/instrumentNotes';

describe('instrument notes', () => {
  it('names the pitched sounds using the scale and the current octave', () => {
    const celesta = getPresetOrDefault('celesta', 'ghost');
    expect(instrumentNotes(celesta, 'harmonic_minor', 1)).toEqual([
      'A4',
      'B4',
      'C5',
      'D5',
      'E5',
      'F5',
      'G♯5',
      'A5',
    ]);
    expect(instrumentNotes(celesta, 'phrygian', -1)).toEqual([
      'E2',
      'F2',
      'G2',
      'A2',
      'B2',
      'C3',
      'D3',
      'E3',
    ]);
  });

  it('names the kit slots in symbol order regardless of the scale or octave', () => {
    const kit = getPresetOrDefault('kit-graveyard', 'spider');
    const notes = instrumentNotes(kit, 'harmonic_minor', 0);
    expect(notes).toHaveLength(8);
    expect(notes.slice(0, 4)).toEqual(['Kick', 'Brush Snare', 'Shaker', 'Rimshot']);
    expect(instrumentNotes(kit, 'phrygian', 2)).toEqual(notes);
  });
});
