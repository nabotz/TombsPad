import { getInstrumentPreset, type ChannelSettings } from '../audio/presets.js';
import type { CritterType, State } from '../core/model/index.js';
import { encodeState, SHARE_MAX_INPUT_LENGTH } from '../core/share/index.js';
import { resolveInitialState } from './initialState.js';

export const MAX_PRESET_FILE_BYTES = 64_000;

export interface GridPattern {
  readonly kind: 'grid-pattern';
  readonly state: State;
}

export interface MixerPreset {
  readonly kind: 'mixer-preset';
  readonly masterVolume: number;
  readonly channels: Readonly<Record<CritterType, ChannelSettings>>;
}

export type ProjectPreset = GridPattern | MixerPreset;
export type PresetKind = ProjectPreset['kind'];

type ImportResult =
  | { readonly ok: true; readonly preset: ProjectPreset }
  | { readonly ok: false; readonly message: string };

export function serializePreset(preset: ProjectPreset): string {
  const payload =
    preset.kind === 'grid-pattern'
      ? { kind: preset.kind, pattern: encodeState(preset.state) }
      : { kind: preset.kind, masterVolume: preset.masterVolume, channels: preset.channels };
  return JSON.stringify({ format: 'tombspad-preset', version: 1, ...payload }, null, 2);
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function inRange(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
}

function parseChannel(value: unknown): ChannelSettings | null {
  if (!record(value)) return null;
  const { presetId, volume, muted, solo, octave, pan, reverbSend } = value;
  if (
    typeof presetId !== 'string' ||
    !getInstrumentPreset(presetId) ||
    !inRange(volume, 0, 1) ||
    typeof muted !== 'boolean' ||
    typeof solo !== 'boolean' ||
    !inRange(octave, -2, 2) ||
    !Number.isInteger(octave) ||
    !inRange(pan, -1, 1) ||
    !inRange(reverbSend, 0, 1)
  ) {
    return null;
  }
  return { presetId, volume, muted, solo, octave, pan, reverbSend };
}

function importPattern(payload: string): ImportResult {
  const result = resolveInitialState(payload);
  return result.source === 'link'
    ? { ok: true, preset: { kind: 'grid-pattern', state: result.state } }
    : { ok: false, message: 'This grid pattern could not be opened.' };
}

export function parsePresetFile(text: string): ImportResult {
  if (text.length > MAX_PRESET_FILE_BYTES) {
    return { ok: false, message: 'This preset file is too large.' };
  }
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { ok: false, message: 'This preset file contains invalid JSON.' };
  }
  if (!record(data) || data.format !== 'tombspad-preset') {
    return { ok: false, message: 'Choose a TombsPad preset file.' };
  }
  if (data.version !== 1) {
    return { ok: false, message: 'This preset version is unsupported.' };
  }
  if (data.kind === 'grid-pattern' && typeof data.pattern === 'string') {
    return importPattern(data.pattern);
  }
  if (data.kind === 'mixer-preset' && record(data.channels) && inRange(data.masterVolume, 0, 1)) {
    const ghost = parseChannel(data.channels.ghost);
    const pumpkin = parseChannel(data.channels.pumpkin);
    const bat = parseChannel(data.channels.bat);
    const spider = parseChannel(data.channels.spider);
    if (ghost && pumpkin && bat && spider) {
      return {
        ok: true,
        preset: {
          kind: 'mixer-preset',
          masterVolume: data.masterVolume,
          channels: { ghost, pumpkin, bat, spider },
        },
      };
    }
  }
  return { ok: false, message: 'This preset has missing or invalid settings.' };
}

export function parseImportedShareLink(text: string): ImportResult {
  const input = text.trim();
  const invalid = { ok: false, message: 'Paste a complete TombsPad share link.' } as const;
  if (input.length > SHARE_MAX_INPUT_LENGTH + 2048) return invalid;
  let payload = input;
  try {
    const url = new URL(input);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return invalid;
    payload = url.hash;
  } catch {
    // Pasting just the share hash is also supported.
  }
  const result = importPattern(payload);
  return result.ok ? result : invalid;
}
