/**
 * AudioEngine.ts
 * Hybrid Web Audio API engine for TombsPad:
 * - Pure Web Audio DSP synthesis (PeriodicWave harmonics, detune chorus, 2-op FM,
 *   dynamic lowpass filter envelopes, vibrato, pitch punch, noise breath)
 * - Lazy-cached compressed original sample playback (public/audio/*.ogg) with pitch
 *   selection and 8-color percussion/foley kits, backed by instant synth fallback
 * - 4-channel DAW mixer (per-critter preset, volume, mute, solo, octave, pan, reverb send)
 * - Master bus routing: dry path + ConvolverNode reverb return -> masterGain -> limiter -> destination
 */

import { generateImpulseResponse } from './impulseResponse';
import {
  DEFAULT_CHANNEL_SETTINGS,
  INSTRUMENT_PRESETS,
  getInstrumentPreset,
  getPresetOrDefault,
  resolveTargetMidi,
  selectNearestSample,
  type ChannelSettings,
  type InstrumentPreset,
  type SynthVoiceSpec,
} from './presets';
import {
  getSampleBuffer,
  getSampleLoadingStatus,
  loadSampleBuffer,
  preloadPresetSamples,
  type SampleLoadStatus,
} from './sampleLoader';
import { colorToNote, midiToHz } from '../core/scale';
import type { ColorIndex, CritterType, NoteEvent, ScaleId } from '../core/model';

export type { ChannelSettings, InstrumentPreset } from './presets';
export type { SampleLoadStatus };
export { INSTRUMENT_PRESETS, getInstrumentPreset, getKitColorLabel } from './presets';
export { getSampleLoadingStatus };

const CRITTER_TYPES: readonly CritterType[] = ['ghost', 'pumpkin', 'bat', 'spider'];
const RETRIGGER_FADE_SEC = 0.015;

// ---------------------------------------------------------------------------
// Module-level audio graph & mixer state
// ---------------------------------------------------------------------------

interface ChannelBus {
  readonly gain: GainNode;
  readonly panner: StereoPannerNode | GainNode;
  readonly reverbSend: GainNode;
}

let ctx: AudioContext | null = null;
let dryBus: GainNode | null = null;
let reverbBus: GainNode | null = null;
let reverbDamp: BiquadFilterNode | null = null;
let convolver: ConvolverNode | null = null;
let wetReturnGain: GainNode | null = null;
let masterGain: GainNode | null = null;
let masterCompressor: DynamicsCompressorNode | null = null;
const channelBuses = new Map<CritterType, ChannelBus>();

const periodicWaves = new WeakMap<AudioContext, Map<string, PeriodicWave>>();
const noiseBuffers = new WeakMap<AudioContext, AudioBuffer>();
const kitTakeToggle = new Map<string, number>();
const noteOutputs = new Map<string, GainNode>();

const channelSettings: Record<CritterType, ChannelSettings> = {
  ghost: { ...DEFAULT_CHANNEL_SETTINGS.ghost },
  pumpkin: { ...DEFAULT_CHANNEL_SETTINGS.pumpkin },
  bat: { ...DEFAULT_CHANNEL_SETTINGS.bat },
  spider: { ...DEFAULT_CHANNEL_SETTINGS.spider },
};

// ---------------------------------------------------------------------------
// Pure mixer math helpers (exported for unit tests)
// ---------------------------------------------------------------------------

export function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

export function computeEffectiveChannelGain(
  channel: Pick<ChannelSettings, 'volume' | 'muted' | 'solo'>,
  anySoloActive: boolean,
): number {
  if (channel.muted) return 0;
  if (anySoloActive && !channel.solo) return 0;
  return clamp(channel.volume, 0, 1);
}

// ---------------------------------------------------------------------------
// Audio graph setup & caches
// ---------------------------------------------------------------------------

function createChannelBus(audioCtx: AudioContext, dry: GainNode, reverb: GainNode): ChannelBus {
  const gain = audioCtx.createGain();
  const panner =
    typeof audioCtx.createStereoPanner === 'function'
      ? audioCtx.createStereoPanner()
      : audioCtx.createGain();
  const reverbSend = audioCtx.createGain();

  gain.connect(panner);
  panner.connect(dry);
  panner.connect(reverbSend);
  reverbSend.connect(reverb);

  return { gain, panner, reverbSend };
}

function syncChannelBuses(): void {
  const anySolo = CRITTER_TYPES.some((type) => channelSettings[type].solo);
  for (const type of CRITTER_TYPES) {
    const bus = channelBuses.get(type);
    if (!bus) continue;
    const ch = channelSettings[type];
    bus.gain.gain.value = computeEffectiveChannelGain(ch, anySolo);
    bus.reverbSend.gain.value = clamp(ch.reverbSend, 0, 1);
    if ('pan' in bus.panner) {
      bus.panner.pan.value = clamp(ch.pan, -1, 1);
    }
  }
}

function ensureContext(): void {
  if (ctx !== null) return;

  ctx = new AudioContext();

  dryBus = ctx.createGain();
  dryBus.gain.value = 1.0;

  reverbBus = ctx.createGain();
  reverbBus.gain.value = 1.0;

  // Dampen high-frequency fizz on the algorithmic reverb send for a warm hall tail.
  reverbDamp = ctx.createBiquadFilter();
  reverbDamp.type = 'lowpass';
  reverbDamp.frequency.value = 2600;
  reverbDamp.Q.value = 0.7;

  convolver = ctx.createConvolver();
  convolver.buffer = generateImpulseResponse(ctx, 1.8, 2.4, false);

  wetReturnGain = ctx.createGain();
  wetReturnGain.gain.value = 0.32;

  masterGain = ctx.createGain();
  masterGain.gain.value = 0.8;

  masterCompressor = ctx.createDynamicsCompressor();
  masterCompressor.threshold.value = -6;
  masterCompressor.knee.value = 12;
  masterCompressor.ratio.value = 3;
  masterCompressor.attack.value = 0.005;
  masterCompressor.release.value = 0.15;

  dryBus.connect(masterGain);
  reverbBus.connect(reverbDamp);
  reverbDamp.connect(convolver);
  convolver.connect(wetReturnGain);
  wetReturnGain.connect(masterGain);

  masterGain.connect(masterCompressor);
  masterCompressor.connect(ctx.destination);

  for (const type of CRITTER_TYPES) {
    channelBuses.set(type, createChannelBus(ctx, dryBus, reverbBus));
  }
  syncChannelBuses();
}

function getOrCreatePeriodicWave(
  audioCtx: AudioContext,
  harmonics: readonly number[],
): PeriodicWave {
  let cache = periodicWaves.get(audioCtx);
  if (!cache) {
    cache = new Map();
    periodicWaves.set(audioCtx, cache);
  }
  const key = harmonics.join(',');
  const existing = cache.get(key);
  if (existing) return existing;

  const size = Math.max(2, harmonics.length + 1);
  const real = new Float32Array(size);
  const imag = new Float32Array(size);
  for (let i = 0; i < harmonics.length; i += 1) {
    imag[i + 1] = harmonics[i];
  }
  const wave = audioCtx.createPeriodicWave(real, imag, { disableNormalization: false });
  cache.set(key, wave);
  return wave;
}

function getOrCreateNoiseBuffer(audioCtx: AudioContext): AudioBuffer {
  const existing = noiseBuffers.get(audioCtx);
  if (existing) return existing;

  const length = Math.floor(audioCtx.sampleRate * 1.0);
  const buffer = audioCtx.createBuffer(1, length, audioCtx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i += 1) {
    data[i] = Math.random() * 2 - 1;
  }
  noiseBuffers.set(audioCtx, buffer);
  return buffer;
}

// ---------------------------------------------------------------------------
// Playback voices (Web Audio synthesis + Sampled buffer voices)
// ---------------------------------------------------------------------------

function playSynthVoice(
  audioCtx: AudioContext,
  spec: SynthVoiceSpec,
  hz: number,
  startTime: number,
  destination: AudioNode,
): OscillatorNode {
  const stopTime = startTime + spec.hold + spec.release;
  const wave = getOrCreatePeriodicWave(audioCtx, spec.harmonics);

  const filter = audioCtx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.Q.value = Math.max(0.5, spec.Q);
  const startCutoff = Math.max(40, spec.filterPeakFreq);
  const settleCutoff = Math.max(40, spec.filterFreq);
  filter.frequency.setValueAtTime(startCutoff, startTime);
  filter.frequency.exponentialRampToValueAtTime(
    settleCutoff,
    startTime + Math.max(0.02, spec.decay),
  );

  const envGain = audioCtx.createGain();
  const peakLevel = spec.detuneCents && spec.detuneCents > 0 ? 0.34 : 0.44;
  const sustainLevel = clamp(spec.sustain, 0, 1) * peakLevel;
  const attackEnd = startTime + Math.max(0.002, spec.attack);
  const holdEnd = Math.max(attackEnd + 0.01, startTime + spec.hold);
  const finalStop = Math.max(holdEnd + 0.02, stopTime);
  const decayEnd = Math.min(Math.max(attackEnd + 0.01, attackEnd + spec.decay), holdEnd);

  envGain.gain.setValueAtTime(0.0001, startTime);
  envGain.gain.linearRampToValueAtTime(peakLevel, attackEnd);
  envGain.gain.linearRampToValueAtTime(Math.max(0.0001, sustainLevel), decayEnd);
  envGain.gain.setValueAtTime(Math.max(0.0001, sustainLevel), holdEnd);
  envGain.gain.linearRampToValueAtTime(0.0001, finalStop);

  filter.connect(envGain);
  envGain.connect(destination);

  const spawnOsc = (detune: number): OscillatorNode => {
    const osc = audioCtx.createOscillator();
    osc.setPeriodicWave(wave);
    osc.frequency.setValueAtTime(hz, startTime);
    if (detune !== 0) {
      osc.detune.setValueAtTime(detune, startTime);
    }
    if (spec.pitchBendCents && spec.pitchBendCents !== 0) {
      const startHz = Math.max(20, hz * Math.pow(2, spec.pitchBendCents / 1200));
      osc.frequency.setValueAtTime(startHz, startTime);
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, hz), startTime + 0.032);
    }
    osc.connect(filter);
    osc.start(startTime);
    osc.stop(stopTime + 0.02);
    return osc;
  };

  const detune = spec.detuneCents ?? 0;
  const primary = spawnOsc(detune > 0 ? detune : 0);
  if (detune > 0) {
    spawnOsc(-detune);
  } else if (spec.fmRatio && spec.fmIndex) {
    const mod = audioCtx.createOscillator();
    mod.type = 'sine';
    mod.frequency.setValueAtTime(hz * spec.fmRatio, startTime);
    const modGain = audioCtx.createGain();
    modGain.gain.setValueAtTime(hz * spec.fmIndex, startTime);
    modGain.gain.exponentialRampToValueAtTime(
      Math.max(1, hz * spec.fmIndex * 0.2),
      startTime + Math.max(0.05, spec.decay),
    );
    mod.connect(modGain);
    modGain.connect(primary.frequency);
    mod.start(startTime);
    mod.stop(stopTime + 0.02);
  }
  if (spec.vibratoCents && spec.vibratoHz) {
    attachVibrato(audioCtx, primary, spec.vibratoCents, spec.vibratoHz, startTime, stopTime);
  }

  if (spec.noiseMix && spec.noiseMix > 0) {
    playNoiseBurst(
      audioCtx,
      spec.noiseMix * 0.35,
      Math.max(300, spec.filterFreq),
      startTime,
      Math.min(0.18, spec.hold + spec.release * 0.5),
      envGain,
    );
  }
  return primary;
}

function attachVibrato(
  audioCtx: AudioContext,
  osc: OscillatorNode,
  cents: number,
  rateHz: number,
  startTime: number,
  stopTime: number,
): void {
  const lfo = audioCtx.createOscillator();
  lfo.type = 'sine';
  lfo.frequency.setValueAtTime(rateHz, startTime);
  const lfoGain = audioCtx.createGain();
  lfoGain.gain.setValueAtTime(0, startTime);
  lfoGain.gain.linearRampToValueAtTime(cents, startTime + 0.14);
  lfo.connect(lfoGain);
  lfoGain.connect(osc.detune);
  lfo.start(startTime);
  lfo.stop(stopTime + 0.02);
}

function playNoiseBurst(
  audioCtx: AudioContext,
  level: number,
  centerFreq: number,
  startTime: number,
  duration: number,
  destination: AudioNode,
): void {
  const noiseSrc = audioCtx.createBufferSource();
  noiseSrc.buffer = getOrCreateNoiseBuffer(audioCtx);

  const bandpass = audioCtx.createBiquadFilter();
  bandpass.type = 'bandpass';
  bandpass.frequency.setValueAtTime(clamp(centerFreq, 120, 12000), startTime);
  bandpass.Q.value = 1.2;

  const gain = audioCtx.createGain();
  gain.gain.setValueAtTime(clamp(level, 0.001, 0.8), startTime);
  gain.gain.exponentialRampToValueAtTime(0.0001, startTime + Math.max(0.03, duration));

  noiseSrc.connect(bandpass);
  bandpass.connect(gain);
  gain.connect(destination);
  noiseSrc.start(startTime);
  noiseSrc.stop(startTime + Math.max(0.04, duration) + 0.01);
}

function playSampleBufferVoice(
  audioCtx: AudioContext,
  buffer: AudioBuffer,
  playbackRate: number,
  gainLevel: number,
  maxDurationSec: number,
  startTime: number,
  destination: AudioNode,
): AudioBufferSourceNode {
  const source = audioCtx.createBufferSource();
  source.buffer = buffer;
  source.playbackRate.setValueAtTime(playbackRate, startTime);

  const naturalDur = buffer.duration / Math.max(0.1, playbackRate);
  const dur = Math.min(naturalDur, maxDurationSec);
  const fadeOut = Math.min(0.08, dur * 0.25);

  const env = audioCtx.createGain();
  env.gain.setValueAtTime(0.001, startTime);
  env.gain.linearRampToValueAtTime(gainLevel, startTime + 0.004);
  env.gain.setValueAtTime(gainLevel, Math.max(startTime + 0.005, startTime + dur - fadeOut));
  env.gain.linearRampToValueAtTime(0.0001, startTime + dur);

  source.connect(env);
  env.connect(destination);
  source.start(startTime);
  source.stop(startTime + dur + 0.02);
  return source;
}

function playPresetAt(
  audioCtx: AudioContext,
  preset: InstrumentPreset,
  colorIndex: ColorIndex,
  scaleId: ScaleId,
  octaveShift: number,
  startTime: number,
  destination: AudioNode,
): AudioScheduledSourceNode | null {
  if (preset.kind === 'kit' && preset.kit) {
    const slot = preset.kit[colorIndex] ?? preset.kit[0];
    const toggleKey = `${preset.id}:${colorIndex}`;
    const takeIndex = kitTakeToggle.get(toggleKey) ?? 0;
    kitTakeToggle.set(toggleKey, takeIndex ^ 1);

    const primaryPath = slot.takes[takeIndex];
    const secondaryPath = slot.takes[takeIndex ^ 1];
    const buf = getSampleBuffer(primaryPath) ?? getSampleBuffer(secondaryPath);

    if (buf) {
      return playSampleBufferVoice(audioCtx, buf, 1.0, 0.74, 1.6, startTime, destination);
    }

    // Trigger lazy download of both takes and play synthesized percussion immediately.
    void loadSampleBuffer(audioCtx, primaryPath);
    void loadSampleBuffer(audioCtx, secondaryPath);
    return playSynthVoice(
      audioCtx,
      {
        ...preset.synth,
        hold: Math.max(0.04, slot.decay * 0.4),
        decay: slot.decay,
        filterFreq: Math.max(240, slot.fallbackFreq * 2.2),
        filterPeakFreq: Math.max(400, slot.fallbackFreq * 4.5),
        noiseMix: slot.noiseMix,
      },
      slot.fallbackFreq,
      startTime,
      destination,
    );
  }

  const baseMidi = colorToNote(scaleId, colorIndex);
  if (baseMidi === null) return null;
  const targetMidi = resolveTargetMidi(baseMidi, octaveShift);

  if (preset.kind === 'sample' && preset.samples && preset.samples.length > 0) {
    const { sample, playbackRate } = selectNearestSample(preset.samples, targetMidi);
    const buf = getSampleBuffer(sample.path);
    if (buf) {
      const maxDur = preset.category === 'harmony' || preset.id === 'whisper-choir' ? 1.5 : 1.1;
      return playSampleBufferVoice(
        audioCtx,
        buf,
        playbackRate,
        0.68,
        maxDur,
        startTime,
        destination,
      );
    }
    void preloadPresetSamples(audioCtx, preset);
  }

  return playSynthVoice(audioCtx, preset.synth, midiToHz(targetMidi), startTime, destination);
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Trigger a note for a critter event using its assigned channel preset,
 * falling back cleanly to synthesized audio whenever samples are loading or synth-only.
 */
export function triggerNote(
  note: Omit<NoteEvent, 'critterId'> & Partial<Pick<NoteEvent, 'critterId'>>,
  scaleId: ScaleId,
  scheduledTime?: number,
): void {
  ensureContext();
  if (!ctx) return;

  const ch = channelSettings[note.critterType];
  const preset = getPresetOrDefault(ch.presetId, note.critterType);
  const bus = channelBuses.get(note.critterType);
  const destination = bus?.gain ?? dryBus;
  if (!destination) return;

  const t = scheduledTime ?? ctx.currentTime;
  if (note.critterId === undefined) {
    playPresetAt(ctx, preset, note.colorIndex, scaleId, ch.octave, t, destination);
    return;
  }

  // Match only repeats of this critter's current sound. Chords and other critters can ring out.
  const tuning = preset.kind === 'kit' ? '' : `${scaleId}:${ch.octave}`;
  const key = `${note.critterType}:${note.critterId}:${preset.id}:${tuning}:${note.colorIndex}`;
  const output = ctx.createGain();
  const voice = playPresetAt(ctx, preset, note.colorIndex, scaleId, ch.octave, t, output);
  if (!voice) return;
  output.connect(destination);

  // Use a separate gain so this fade can multiply an envelope that is already running.
  const previous = noteOutputs.get(key);
  if (previous) {
    const fadeAt = Math.max(t, ctx.currentTime);
    previous.gain.setValueAtTime(1, fadeAt);
    previous.gain.linearRampToValueAtTime(0, fadeAt + RETRIGGER_FADE_SEC);
  }
  noteOutputs.set(key, output);
  voice.addEventListener(
    'ended',
    () => {
      output.disconnect();
      if (noteOutputs.get(key) === output) noteOutputs.delete(key);
    },
    { once: true },
  );
}

/** Resume the AudioContext (user gesture) and preload all active channel samples. */
export async function startAudio(): Promise<void> {
  ensureContext();
  if (ctx && ctx.state === 'suspended') {
    await ctx.resume();
  }
  if (ctx) {
    await preloadActiveChannelSamples();
  }
}

/** Preload sample buffers for the 4 active critter channels. */
export async function preloadActiveChannelSamples(): Promise<void> {
  if (!ctx) return;
  const audioCtx = ctx;
  const uniquePresets = new Map<string, InstrumentPreset>();
  for (const type of CRITTER_TYPES) {
    const preset = getPresetOrDefault(channelSettings[type].presetId, type);
    uniquePresets.set(preset.id, preset);
  }
  await Promise.all(
    [...uniquePresets.values()].map((preset) => preloadPresetSamples(audioCtx, preset)),
  );
}

/** Set master volume clamped to [0.0, 1.0]. */
export function setMasterVolume(value: number): void {
  ensureContext();
  if (!masterGain) return;
  masterGain.gain.value = clamp(value, 0, 1);
}

export function getMasterVolume(): number {
  return masterGain ? masterGain.gain.value : 0.8;
}

export function getAudioContext(): AudioContext | null {
  return ctx;
}

export function getInstrumentPresets(): ReadonlyArray<InstrumentPreset> {
  return INSTRUMENT_PRESETS;
}

export function getChannelSettings(type: CritterType): ChannelSettings {
  return { ...channelSettings[type] };
}

export function getAllChannelSettings(): Readonly<Record<CritterType, ChannelSettings>> {
  return {
    ghost: { ...channelSettings.ghost },
    pumpkin: { ...channelSettings.pumpkin },
    bat: { ...channelSettings.bat },
    spider: { ...channelSettings.spider },
  };
}

export function setChannelPreset(type: CritterType, presetId: string): ChannelSettings {
  const preset = getInstrumentPreset(presetId);
  if (!preset) return getChannelSettings(type);

  channelSettings[type] = {
    ...channelSettings[type],
    presetId: preset.id,
    octave: preset.defaultOctave,
    reverbSend: preset.defaultReverbSend,
  };
  syncChannelBuses();

  if (ctx) {
    void preloadPresetSamples(ctx, preset);
  }
  return getChannelSettings(type);
}

export function setChannelVolume(type: CritterType, volume: number): ChannelSettings {
  channelSettings[type] = { ...channelSettings[type], volume: clamp(volume, 0, 1) };
  syncChannelBuses();
  return getChannelSettings(type);
}

export function setChannelMuted(type: CritterType, muted: boolean): ChannelSettings {
  channelSettings[type] = { ...channelSettings[type], muted };
  syncChannelBuses();
  return getChannelSettings(type);
}

export function setChannelSolo(type: CritterType, solo: boolean): ChannelSettings {
  channelSettings[type] = { ...channelSettings[type], solo };
  syncChannelBuses();
  return getChannelSettings(type);
}

export function setChannelOctave(type: CritterType, octave: number): ChannelSettings {
  const rounded = clamp(Math.round(octave), -2, 2);
  channelSettings[type] = { ...channelSettings[type], octave: rounded };
  return getChannelSettings(type);
}

export function setChannelPan(type: CritterType, pan: number): ChannelSettings {
  channelSettings[type] = { ...channelSettings[type], pan: clamp(pan, -1, 1) };
  syncChannelBuses();
  return getChannelSettings(type);
}

export function setChannelReverbSend(type: CritterType, reverbSend: number): ChannelSettings {
  channelSettings[type] = { ...channelSettings[type], reverbSend: clamp(reverbSend, 0, 1) };
  syncChannelBuses();
  return getChannelSettings(type);
}

/** Audition a preset directly (e.g. clicking the preview button in the DAW mixer strip). */
export async function previewInstrument(
  type: CritterType,
  scaleId: ScaleId,
  colorIndex: ColorIndex = 0,
): Promise<void> {
  await startAudio();
  if (!ctx) return;

  const ch = channelSettings[type];
  const preset = getPresetOrDefault(ch.presetId, type);
  await preloadPresetSamples(ctx, preset);

  const bus = channelBuses.get(type);
  const destination = dryBus ?? bus?.gain;
  if (!destination) return;

  // Audition through dryBus with channel panner/reverb if audible, else dry directly even when muted.
  const previewDest = bus && bus.gain.gain.value > 0 ? bus.gain : destination;
  playPresetAt(ctx, preset, colorIndex, scaleId, ch.octave, ctx.currentTime + 0.01, previewDest);
}

export function resetChannelsToDefaults(): void {
  for (const type of CRITTER_TYPES) {
    channelSettings[type] = { ...DEFAULT_CHANNEL_SETTINGS[type] };
  }
  syncChannelBuses();
}
