import { describe, expect, it } from 'vitest';
import { DEFAULT_CHANNEL_SETTINGS } from '../../src/audio/presets';
import { createDemoState } from '../../src/ui/demoPattern';
import {
  MAX_PRESET_FILE_BYTES,
  parseImportedShareLink,
  parsePresetFile,
  serializePreset,
} from '../../src/ui/presetFiles';
import type { MixerPreset } from '../../src/ui/presetFiles';
import { buildShareUrl } from '../../src/ui/shareUrl';
import { buildSongTemplate, SONG_TEMPLATES } from '../../src/ui/songTemplates';

const mix: MixerPreset = {
  kind: 'mixer-preset',
  masterVolume: 0.64,
  channels: {
    ...DEFAULT_CHANNEL_SETTINGS,
    ghost: { ...DEFAULT_CHANNEL_SETTINGS.ghost, volume: 0.53, pan: 0.18, octave: -2 },
    bat: { ...DEFAULT_CHANNEL_SETTINGS.bat, muted: true },
    pumpkin: { ...DEFAULT_CHANNEL_SETTINGS.pumpkin, solo: true, reverbSend: 0.72 },
  },
};

describe('TombsPad preset files', () => {
  it('round-trips a rectangular grid, critters, tempo and scale with the Share codec', () => {
    const preset = { kind: 'grid-pattern' as const, state: buildSongTemplate(SONG_TEMPLATES[0]) };
    expect(parsePresetFile(serializePreset(preset))).toEqual({ ok: true, preset });
  });

  it('round-trips all four mixer channels and the master volume', () => {
    expect(parsePresetFile(serializePreset(mix))).toEqual({ ok: true, preset: mix });
  });

  it('rejects a mixer preset if even one setting is not supported', () => {
    const corrupt = {
      ...mix,
      channels: { ...mix.channels, ghost: { ...mix.channels.ghost, presetId: 'unknown' } },
    };
    expect(parsePresetFile(serializePreset(corrupt)).ok).toBe(false);
    expect(parsePresetFile(serializePreset({ ...mix, masterVolume: -0.01 })).ok).toBe(false);
    expect(parsePresetFile(serializePreset(mix).replace('"octave": -2', '"octave": -2.5')).ok).toBe(
      false,
    );
  });

  it('rejects oversized, foreign, malformed and unsupported files', () => {
    expect(parsePresetFile(' '.repeat(MAX_PRESET_FILE_BYTES + 1)).ok).toBe(false);
    expect(parsePresetFile('{"foo":1}').ok).toBe(false);
    expect(parsePresetFile('{"format":').ok).toBe(false);
    expect(parsePresetFile(serializePreset(mix).replace('"version": 1', '"version": 2')).ok).toBe(
      false,
    );
    expect(
      parsePresetFile(
        '{"format":"tombspad-preset","version":1,"kind":"grid-pattern","pattern":"v1.bad"}',
      ).ok,
    ).toBe(false);
  });

  it('imports an existing Share link or just its hash as a grid pattern', () => {
    const state = createDemoState();
    const url = buildShareUrl('https://example.com/TombsPad/?hud=3d', state);
    const expected = { ok: true, preset: { kind: 'grid-pattern', state } };
    expect(parseImportedShareLink(url)).toEqual(expected);
    expect(parseImportedShareLink(new URL(url).hash)).toEqual(expected);
    expect(parseImportedShareLink(new URL(url).hash.slice(1))).toEqual(expected);
    expect(parseImportedShareLink('https://example.com/TombsPad/#v1.bad').ok).toBe(false);
    expect(parseImportedShareLink('https://example.com/TombsPad/').ok).toBe(false);
  });
});
