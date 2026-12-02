// @ts-expect-error node:fs has no ambient declarations without @types/node
import { existsSync } from 'node:fs';
// @ts-expect-error node:path has no ambient declarations without @types/node
import { dirname, resolve } from 'node:path';
// @ts-expect-error node:url has no ambient declarations without @types/node
import { fileURLToPath } from 'node:url';
import { describe, expect, it, beforeEach } from 'vitest';
import {
  INSTRUMENT_PRESETS,
  getPresetAudioPaths,
  getKitColorLabel,
  resolveTargetMidi,
  selectNearestSample,
} from '../../src/audio/presets.js';
import {
  computeEffectiveChannelGain,
  getAllChannelSettings,
  getChannelSettings,
  getSampleLoadingStatus,
  resetChannelsToDefaults,
  setChannelMuted,
  setChannelOctave,
  setChannelPreset,
  setChannelSolo,
  setChannelVolume,
} from '../../src/audio/AudioEngine.js';

describe('Hybrid DAW audio presets and mixer state', () => {
  beforeEach(() => {
    resetChannelsToDefaults();
  });

  it('defines 20 unique presets with synth fallbacks and valid kit sizes', () => {
    expect(INSTRUMENT_PRESETS).toHaveLength(20);
    const ids = new Set(INSTRUMENT_PRESETS.map((p) => p.id));
    expect(ids.size).toBe(INSTRUMENT_PRESETS.length);

    for (const preset of INSTRUMENT_PRESETS) {
      expect(preset.synth.harmonics.length).toBeGreaterThanOrEqual(1);
      expect(preset.synth.attack).toBeGreaterThan(0);
      if (preset.kind === 'sample') {
        expect(preset.samples?.length).toBe(3);
      }
      if (preset.kind === 'kit') {
        expect(preset.kit).toHaveLength(8);
      }
    }
  });

  it('references compressed .ogg assets that all exist in public/', () => {
    const publicDir = resolve(dirname(fileURLToPath(import.meta.url)), '../../public');
    let checkedPaths = 0;
    for (const preset of INSTRUMENT_PRESETS) {
      for (const relPath of getPresetAudioPaths(preset)) {
        expect(relPath.endsWith('.ogg')).toBe(true);
        expect(existsSync(resolve(publicDir, relPath))).toBe(true);
        checkedPaths += 1;
      }
    }
    expect(checkedPaths).toBe(62);
  });

  it('resolves MIDI targets within piano bounds [21, 108] and picks nearest root sample', () => {
    expect(resolveTargetMidi(45, -1)).toBe(33);
    expect(resolveTargetMidi(21, -2)).toBe(21);
    expect(resolveTargetMidi(105, 2)).toBe(108);

    const roots = [
      { rootMidi: 33, path: 'bass-33.ogg' },
      { rootMidi: 45, path: 'bass-45.ogg' },
      { rootMidi: 57, path: 'bass-57.ogg' },
    ];
    const exact = selectNearestSample(roots, 45);
    expect(exact.sample.rootMidi).toBe(45);
    expect(exact.playbackRate).toBe(1);

    const upOctave = selectNearestSample(roots, 69);
    expect(upOctave.sample.rootMidi).toBe(57);
    expect(upOctave.playbackRate).toBeCloseTo(2, 6);
  });

  it('computes effective channel gain with DAW Mute and Solo precedence', () => {
    expect(computeEffectiveChannelGain({ volume: 0.75, muted: false, solo: false }, false)).toBe(
      0.75,
    );
    expect(computeEffectiveChannelGain({ volume: 0.75, muted: true, solo: true }, true)).toBe(0);
    expect(computeEffectiveChannelGain({ volume: 0.75, muted: false, solo: false }, true)).toBe(0);
    expect(computeEffectiveChannelGain({ volume: 0.75, muted: false, solo: true }, true)).toBe(
      0.75,
    );
  });

  it('updates channel presets, volume, mute, solo, and octave cleanly in Node', () => {
    const updated = setChannelPreset('ghost', 'breathy-flute');
    expect(updated.presetId).toBe('breathy-flute');
    expect(getChannelSettings('ghost').octave).toBe(1);

    setChannelVolume('pumpkin', 1.5);
    expect(getChannelSettings('pumpkin').volume).toBe(1);

    setChannelMuted('bat', true);
    setChannelSolo('bat', true);
    setChannelOctave('spider', -5);
    const all = getAllChannelSettings();
    expect(all.bat.muted).toBe(true);
    expect(all.bat.solo).toBe(true);
    expect(all.spider.octave).toBe(-2);
    expect(getKitColorLabel('kit-graveyard', 0)).toBe('Kick');
    expect(getKitColorLabel('kit-haunted-fx', 0)).toBe('Tombstone Hit');
    expect(getKitColorLabel('whisper-choir', 0)).toBeNull();

    const loadStatus = getSampleLoadingStatus();
    expect(loadStatus.loading).toBe(false);
    expect(loadStatus.pending).toBe(0);
  });
});
