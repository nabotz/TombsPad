import { describe, expect, it } from 'vitest';
import { getInstrumentPreset, resolveTargetMidi } from '../../src/audio/presets';
import { step } from '../../src/core/model';
import type { CritterType, State } from '../../src/core/model';
import { colorToNote } from '../../src/core/scale';
import { decodeState, encodeState } from '../../src/core/share';
import { buildSongTemplate, SONG_TEMPLATES } from '../../src/ui/songTemplates';
import type { TemplateMix } from '../../src/ui/songTemplates';

function heardSteps(initial: State, mix: TemplateMix, count: number) {
  let state = initial;
  return Array.from({ length: count }, () => {
    const result = step(state);
    state = result.state;
    return result.notes.map((note) => ({
      type: note.critterType,
      pitch: resolveTargetMidi(
        colorToNote(state.scaleId, note.colorIndex)!,
        mix[note.critterType].octave,
      ),
    }));
  });
}

describe('built-in song templates', () => {
  it.each(SONG_TEMPLATES)('$name builds an independent, shareable altar and loops', (song) => {
    const state = buildSongTemplate(song);
    const rebuilt = buildSongTemplate(song);
    expect(rebuilt).toEqual(state);
    expect(rebuilt.grid).not.toBe(state.grid);
    expect(decodeState(encodeState(state))).toEqual({ ok: true, state });
    expect(Object.values(song.mix).every(({ presetId }) => getInstrumentPreset(presetId))).toBe(
      true,
    );

    const cycle = 2 * (state.grid.width - 1);
    const events = heardSteps(state, song.mix, 2 * cycle);
    expect(events.slice(cycle)).toEqual(events.slice(0, cycle));
    expect(events.slice(cycle / 2, cycle).flat().length).toBeGreaterThan(0);
  });

  it('plays the transposed celesta motif across the two celesta registers', () => {
    const [sugarPlum] = SONG_TEMPLATES;
    const notes = heardSteps(buildSongTemplate(sugarPlum), sugarPlum.mix, 8).flat();
    const isCelesta = ({ type }: { type: CritterType }) =>
      sugarPlum.mix[type].presetId === 'celesta';
    expect(notes.filter(isCelesta).map(({ pitch }) => pitch)).toEqual([72, 69, 72, 71, 68, 69]);
  });

  it('keeps the Moonlight triplet running across the turnaround with a descending bass', () => {
    const [, moonlight] = SONG_TEMPLATES;
    const events = heardSteps(buildSongTemplate(moonlight), moonlight.mix, 49);
    expect(events.map((beat) => beat[0]?.type)).toEqual(Array(49).fill('ghost'));
    expect(events.slice(0, 6).map((beat) => beat[0].pitch)).toEqual([64, 69, 72, 64, 69, 72]);
    expect(
      events
        .slice(0, 24)
        .flat()
        .filter(({ type }) => type === 'pumpkin')
        .map(({ pitch }) => pitch),
    ).toEqual([33, 31]);
  });
});
