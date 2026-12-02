// Hybrid DAW instrument preset catalog for TombsPad:
// combines pure Web Audio synthesis presets with compressed procedural sample presets and
// 8-color percussion / foley kits sourced from public/audio/.

import type { ColorIndex, CritterType } from '../core/model';

export type InstrumentCategory =
  'synth' | 'bass' | 'lead' | 'arpeggio' | 'harmony' | 'percussion' | 'effects';

export type InstrumentEngineKind = 'synth' | 'sample' | 'kit';

export interface SynthVoiceSpec {
  /** Harmonic amplitudes starting at fundamental (index 0 = f1). */
  readonly harmonics: readonly number[];
  readonly attack: number;
  readonly hold: number;
  readonly decay: number;
  readonly sustain: number;
  readonly release: number;
  readonly filterFreq: number;
  readonly filterPeakFreq: number;
  readonly Q: number;
  readonly detuneCents?: number;
  readonly fmRatio?: number;
  readonly fmIndex?: number;
  readonly vibratoCents?: number;
  readonly vibratoHz?: number;
  readonly pitchBendCents?: number;
  /** True for non-tonal noise/percussion fallback presets. */
  readonly noiseMix?: number;
}

export interface SampleRootRef {
  readonly rootMidi: number;
  readonly path: string;
}

export interface KitSlotRef {
  readonly name: string;
  readonly takes: readonly [string, string];
  readonly fallbackFreq: number;
  readonly noiseMix: number;
  readonly decay: number;
}

export interface InstrumentPreset {
  readonly id: string;
  readonly name: string;
  readonly category: InstrumentCategory;
  readonly kind: InstrumentEngineKind;
  readonly defaultOctave: number;
  readonly defaultReverbSend: number;
  /** Pure Web Audio synth specification (always available as primary voice or zero-latency fallback). */
  readonly synth: SynthVoiceSpec;
  readonly samples?: readonly SampleRootRef[];
  /** Exactly 8 slots indexed by ColorIndex (0..7) for kit instruments. */
  readonly kit?: readonly [
    KitSlotRef,
    KitSlotRef,
    KitSlotRef,
    KitSlotRef,
    KitSlotRef,
    KitSlotRef,
    KitSlotRef,
    KitSlotRef,
  ];
}

export interface ChannelSettings {
  readonly presetId: string;
  readonly volume: number;
  readonly muted: boolean;
  readonly solo: boolean;
  readonly octave: number;
  readonly pan: number;
  readonly reverbSend: number;
}

function makeMelodicRoots(
  dir: string,
  roots: readonly [number, number, number],
  articulation: 'short' | 'held',
): readonly SampleRootRef[] {
  return roots.map((rootMidi) => ({
    rootMidi,
    path: `audio/${dir}/midi-${rootMidi}-${articulation}.ogg`,
  }));
}

function makeKitSlot(
  dir: string,
  name: string,
  fallbackFreq: number,
  noiseMix: number,
  decay: number,
): KitSlotRef {
  return {
    name,
    takes: [`audio/${dir}/take-1.ogg`, `audio/${dir}/take-2.ogg`],
    fallbackFreq,
    noiseMix,
    decay,
  };
}

export const INSTRUMENT_PRESETS: ReadonlyArray<InstrumentPreset> = [
  // -------------------------------------------------------------------------
  // Pure Web Audio Synth Presets (zero download, upgraded DSP voices)
  // -------------------------------------------------------------------------
  {
    id: 'synth-sub',
    name: 'Spectral Sub Bass',
    category: 'synth',
    kind: 'synth',
    defaultOctave: -1,
    defaultReverbSend: 0.08,
    synth: {
      harmonics: [1, 0.14, 0.04],
      attack: 0.012,
      hold: 0.32,
      decay: 0.22,
      sustain: 0.72,
      release: 0.12,
      filterFreq: 420,
      filterPeakFreq: 900,
      Q: 1.2,
      pitchBendCents: 180,
    },
  },
  {
    id: 'synth-fm-bass',
    name: 'Crypt FM Bass',
    category: 'synth',
    kind: 'synth',
    defaultOctave: -1,
    defaultReverbSend: 0.12,
    synth: {
      harmonics: [1, 0.24, 0.12],
      attack: 0.004,
      hold: 0.28,
      decay: 0.2,
      sustain: 0.42,
      release: 0.1,
      filterFreq: 680,
      filterPeakFreq: 2200,
      Q: 2.2,
      fmRatio: 2,
      fmIndex: 1.6,
    },
  },
  {
    id: 'synth-ghost-lead',
    name: 'Phantom Theremin',
    category: 'synth',
    kind: 'synth',
    defaultOctave: 1,
    defaultReverbSend: 0.45,
    synth: {
      harmonics: [1, 0.16, 0.08, 0.02],
      attack: 0.045,
      hold: 0.36,
      decay: 0.25,
      sustain: 0.7,
      release: 0.24,
      filterFreq: 1800,
      filterPeakFreq: 2600,
      Q: 1.4,
      vibratoCents: 18,
      vibratoHz: 5.2,
    },
  },
  {
    id: 'synth-pumpkin-saw',
    name: "Jack-o'-Lead Brass",
    category: 'synth',
    kind: 'synth',
    defaultOctave: 0,
    defaultReverbSend: 0.26,
    synth: {
      harmonics: [1, 0.52, 0.34, 0.22, 0.14, 0.09],
      attack: 0.014,
      hold: 0.32,
      decay: 0.22,
      sustain: 0.55,
      release: 0.16,
      filterFreq: 950,
      filterPeakFreq: 3000,
      Q: 2.4,
      detuneCents: 7,
    },
  },
  {
    id: 'synth-glass-bell',
    name: 'Haunted Glass Bell',
    category: 'synth',
    kind: 'synth',
    defaultOctave: 1,
    defaultReverbSend: 0.48,
    synth: {
      harmonics: [1, 0.28, 0.18, 0.12, 0.06],
      attack: 0.003,
      hold: 0.35,
      decay: 0.35,
      sustain: 0.14,
      release: 0.32,
      filterFreq: 3200,
      filterPeakFreq: 5200,
      Q: 1.1,
      fmRatio: 2.41,
      fmIndex: 1.1,
    },
  },
  {
    id: 'synth-witch-pluck',
    name: 'Witch Synth Pluck',
    category: 'synth',
    kind: 'synth',
    defaultOctave: 0,
    defaultReverbSend: 0.28,
    synth: {
      harmonics: [1, 0.45, 0.3, 0.18, 0.1],
      attack: 0.003,
      hold: 0.2,
      decay: 0.22,
      sustain: 0.12,
      release: 0.15,
      filterFreq: 750,
      filterPeakFreq: 3800,
      Q: 2.8,
      fmRatio: 2,
      fmIndex: 1.4,
    },
  },
  {
    id: 'synth-analog-pad',
    name: 'Midnight Analog Pad',
    category: 'synth',
    kind: 'synth',
    defaultOctave: 0,
    defaultReverbSend: 0.52,
    synth: {
      harmonics: [1, 0.5, 0.28, 0.2, 0.14, 0.1],
      attack: 0.09,
      hold: 0.55,
      decay: 0.35,
      sustain: 0.82,
      release: 0.4,
      filterFreq: 1100,
      filterPeakFreq: 1900,
      Q: 1.2,
      detuneCents: 11,
      vibratoCents: 5,
      vibratoHz: 3.4,
    },
  },
  {
    id: 'synth-retro-square',
    name: '8-Bit Tomb Square',
    category: 'synth',
    kind: 'synth',
    defaultOctave: 1,
    defaultReverbSend: 0.2,
    synth: {
      harmonics: [1, 0, 0.33, 0, 0.2, 0, 0.14],
      attack: 0.004,
      hold: 0.24,
      decay: 0.16,
      sustain: 0.4,
      release: 0.1,
      filterFreq: 1400,
      filterPeakFreq: 3200,
      Q: 2.5,
    },
  },

  // -------------------------------------------------------------------------
  // Sampled Bass Instruments (from public/audio/bass)
  // -------------------------------------------------------------------------
  {
    id: 'picked-bass',
    name: 'Picked Bass',
    category: 'bass',
    kind: 'sample',
    defaultOctave: -1,
    defaultReverbSend: 0.12,
    samples: makeMelodicRoots('bass/picked-bass', [33, 45, 57], 'short'),
    synth: {
      harmonics: [1, 0.43, 0.26, 0.18, 0.11, 0.06],
      attack: 0.003,
      hold: 0.28,
      decay: 0.24,
      sustain: 0.3,
      release: 0.1,
      filterFreq: 900,
      filterPeakFreq: 2400,
      Q: 1.8,
    },
  },
  {
    id: 'hollow-wood-bass',
    name: 'Hollow Wood Bass',
    category: 'bass',
    kind: 'sample',
    defaultOctave: -1,
    defaultReverbSend: 0.18,
    samples: makeMelodicRoots('bass/hollow-wood-bass', [33, 45, 57], 'short'),
    synth: {
      harmonics: [1, 0.08, 0.36, 0.06, 0.13],
      attack: 0.004,
      hold: 0.3,
      decay: 0.26,
      sustain: 0.41,
      release: 0.12,
      filterFreq: 750,
      filterPeakFreq: 1700,
      Q: 2.0,
    },
  },

  // -------------------------------------------------------------------------
  // Sampled Lead Instruments (from public/audio/lead)
  // -------------------------------------------------------------------------
  {
    id: 'breathy-flute',
    name: 'Breathy Flute',
    category: 'lead',
    kind: 'sample',
    defaultOctave: 1,
    defaultReverbSend: 0.34,
    samples: makeMelodicRoots('lead/breathy-flute', [57, 69, 81], 'short'),
    synth: {
      harmonics: [1, 0.19, 0.11, 0.03],
      attack: 0.036,
      hold: 0.34,
      decay: 0.24,
      sustain: 0.67,
      release: 0.2,
      filterFreq: 2200,
      filterPeakFreq: 3100,
      Q: 1.0,
      vibratoCents: 14,
      vibratoHz: 4.8,
    },
  },
  {
    id: 'whisper-choir',
    name: 'Whisper Choir',
    category: 'lead',
    kind: 'sample',
    defaultOctave: 1,
    defaultReverbSend: 0.42,
    samples: makeMelodicRoots('lead/whisper-choir', [57, 69, 81], 'held'),
    synth: {
      harmonics: [1, 0.42, 0.31, 0.27, 0.22, 0.2],
      attack: 0.08,
      hold: 0.48,
      decay: 0.3,
      sustain: 0.75,
      release: 0.3,
      filterFreq: 1400,
      filterPeakFreq: 2100,
      Q: 1.8,
      detuneCents: 8,
      vibratoCents: 11,
      vibratoHz: 4.5,
    },
  },
  {
    id: 'celesta',
    name: 'Celesta Music Box',
    category: 'lead',
    kind: 'sample',
    defaultOctave: 1,
    defaultReverbSend: 0.42,
    samples: makeMelodicRoots('lead/celesta', [57, 69, 81], 'short'),
    synth: {
      harmonics: [1, 0.3, 0.16, 0.08],
      attack: 0.004,
      hold: 0.3,
      decay: 0.32,
      sustain: 0.12,
      release: 0.25,
      filterFreq: 3600,
      filterPeakFreq: 5500,
      Q: 1.0,
    },
  },

  // -------------------------------------------------------------------------
  // Sampled Arpeggio Instruments (from public/audio/arpeggio)
  // -------------------------------------------------------------------------
  {
    id: 'harp',
    name: 'Grave Harp',
    category: 'arpeggio',
    kind: 'sample',
    defaultOctave: 0,
    defaultReverbSend: 0.36,
    samples: makeMelodicRoots('arpeggio/harp', [48, 60, 72], 'short'),
    synth: {
      harmonics: [1, 0.56, 0.22, 0.18, 0.09, 0.06],
      attack: 0.005,
      hold: 0.28,
      decay: 0.3,
      sustain: 0.1,
      release: 0.22,
      filterFreq: 1800,
      filterPeakFreq: 4200,
      Q: 1.3,
    },
  },
  {
    id: 'kalimba',
    name: 'Midnight Kalimba',
    category: 'arpeggio',
    kind: 'sample',
    defaultOctave: 1,
    defaultReverbSend: 0.32,
    samples: makeMelodicRoots('arpeggio/kalimba', [48, 60, 72], 'short'),
    synth: {
      harmonics: [1, 0.22, 0.19, 0.09],
      attack: 0.003,
      hold: 0.26,
      decay: 0.28,
      sustain: 0.08,
      release: 0.2,
      filterFreq: 2100,
      filterPeakFreq: 4000,
      Q: 1.5,
    },
  },
  {
    id: 'prepared-piano',
    name: 'Prepared Piano',
    category: 'arpeggio',
    kind: 'sample',
    defaultOctave: 0,
    defaultReverbSend: 0.34,
    samples: makeMelodicRoots('arpeggio/prepared-piano', [48, 60, 72], 'short'),
    synth: {
      harmonics: [1, 0.53, 0.25, 0.19, 0.11],
      attack: 0.004,
      hold: 0.28,
      decay: 0.28,
      sustain: 0.16,
      release: 0.2,
      filterFreq: 1600,
      filterPeakFreq: 3400,
      Q: 1.4,
    },
  },

  // -------------------------------------------------------------------------
  // Sampled Harmony Instruments (from public/audio/harmony)
  // -------------------------------------------------------------------------
  {
    id: 'organ',
    name: 'Cathedral Organ',
    category: 'harmony',
    kind: 'sample',
    defaultOctave: 0,
    defaultReverbSend: 0.46,
    samples: makeMelodicRoots('harmony/organ', [48, 60, 72], 'short'),
    synth: {
      harmonics: [1, 0.38, 0.31, 0.16, 0.11, 0.09],
      attack: 0.03,
      hold: 0.4,
      decay: 0.24,
      sustain: 0.88,
      release: 0.24,
      filterFreq: 2200,
      filterPeakFreq: 2800,
      Q: 1.0,
    },
  },
  {
    id: 'tremolo-strings',
    name: 'Tremolo Strings',
    category: 'harmony',
    kind: 'sample',
    defaultOctave: 0,
    defaultReverbSend: 0.48,
    samples: makeMelodicRoots('harmony/tremolo-strings', [48, 60, 72], 'held'),
    synth: {
      harmonics: [1, 0.44, 0.34, 0.29, 0.22, 0.14, 0.11],
      attack: 0.09,
      hold: 0.55,
      decay: 0.32,
      sustain: 0.84,
      release: 0.36,
      filterFreq: 1900,
      filterPeakFreq: 2900,
      Q: 1.3,
      detuneCents: 9,
      vibratoCents: 10,
      vibratoHz: 6.2,
    },
  },

  // -------------------------------------------------------------------------
  // Sampled 8-Color Kits (ColorIndex 0..7 triggers distinct sounds!)
  // -------------------------------------------------------------------------
  {
    id: 'kit-graveyard',
    name: 'Graveyard Drum Kit (8 Colors)',
    category: 'percussion',
    kind: 'kit',
    defaultOctave: 0,
    defaultReverbSend: 0.18,
    synth: {
      harmonics: [1, 0.2],
      attack: 0.002,
      hold: 0.08,
      decay: 0.14,
      sustain: 0,
      release: 0.06,
      filterFreq: 900,
      filterPeakFreq: 2400,
      Q: 1.5,
      pitchBendCents: 600,
      noiseMix: 0.4,
    },
    kit: [
      makeKitSlot('percussion/kick', 'Kick', 62, 0.05, 0.22),
      makeKitSlot('percussion/brush-snare', 'Brush Snare', 185, 0.78, 0.18),
      makeKitSlot('percussion/shaker', 'Shaker', 3600, 0.96, 0.11),
      makeKitSlot('percussion/rimshot', 'Rimshot', 620, 0.45, 0.1),
      makeKitSlot('percussion/bone-tap', 'Bone Tap', 940, 0.25, 0.12),
      makeKitSlot('percussion/low-tom', 'Low Tom', 110, 0.08, 0.26),
      makeKitSlot('percussion/insect-click', 'Insect Click', 1800, 0.6, 0.07),
      makeKitSlot('percussion/chain', 'Chain', 1350, 0.85, 0.24),
    ],
  },
  {
    id: 'kit-haunted-fx',
    name: 'Haunted Foley Kit (8 Colors)',
    category: 'effects',
    kind: 'kit',
    defaultOctave: 0,
    defaultReverbSend: 0.35,
    synth: {
      harmonics: [1, 0.4, 0.2],
      attack: 0.004,
      hold: 0.14,
      decay: 0.22,
      sustain: 0,
      release: 0.12,
      filterFreq: 1400,
      filterPeakFreq: 2800,
      Q: 2.0,
      noiseMix: 0.75,
    },
    kit: [
      makeKitSlot('effects/tombstone-hit', 'Tombstone Hit', 140, 0.65, 0.28),
      makeKitSlot('effects/door-creak', 'Door Creak', 310, 0.55, 0.32),
      makeKitSlot('effects/dry-leaves', 'Dry Leaves', 2400, 0.95, 0.22),
      makeKitSlot('effects/portal-breath', 'Portal Breath', 460, 0.88, 0.38),
      makeKitSlot('effects/candle-hiss', 'Candle Hiss', 3200, 0.98, 0.18),
      makeKitSlot('effects/stone-step', 'Stone Step', 210, 0.72, 0.16),
      makeKitSlot('effects/wing-flap', 'Wing Flap', 280, 0.82, 0.2),
      makeKitSlot('effects/reverse-whisper', 'Reverse Whisper', 780, 0.9, 0.36),
    ],
  },
];

const PRESET_MAP: ReadonlyMap<string, InstrumentPreset> = new Map(
  INSTRUMENT_PRESETS.map((p) => [p.id, p]),
);

export const DEFAULT_CRITTER_PRESETS: Readonly<Record<CritterType, string>> = {
  ghost: 'whisper-choir',
  pumpkin: 'synth-fm-bass',
  bat: 'kalimba',
  spider: 'kit-graveyard',
};

export const DEFAULT_CHANNEL_SETTINGS: Readonly<Record<CritterType, ChannelSettings>> = {
  ghost: {
    presetId: 'whisper-choir',
    volume: 0.82,
    muted: false,
    solo: false,
    octave: 1,
    pan: -0.2,
    reverbSend: 0.45,
  },
  pumpkin: {
    presetId: 'synth-fm-bass',
    volume: 0.88,
    muted: false,
    solo: false,
    octave: -1,
    pan: 0,
    reverbSend: 0.12,
  },
  bat: {
    presetId: 'kalimba',
    volume: 0.84,
    muted: false,
    solo: false,
    octave: 1,
    pan: 0.25,
    reverbSend: 0.32,
  },
  spider: {
    presetId: 'kit-graveyard',
    volume: 0.9,
    muted: false,
    solo: false,
    octave: 0,
    pan: 0,
    reverbSend: 0.18,
  },
};

export function getInstrumentPreset(id: string): InstrumentPreset | undefined {
  return PRESET_MAP.get(id);
}

export function getPresetOrDefault(id: string, critterType: CritterType): InstrumentPreset {
  return (
    PRESET_MAP.get(id) ??
    PRESET_MAP.get(DEFAULT_CRITTER_PRESETS[critterType]) ??
    INSTRUMENT_PRESETS[0]
  );
}

/**
 * Compute target MIDI note with octave shift, clamped to standard piano range [21, 108].
 */
export function resolveTargetMidi(baseMidi: number, octaveShift: number): number {
  const shifted = Math.round(baseMidi + octaveShift * 12);
  return Math.min(108, Math.max(21, shifted));
}

/**
 * Pick the nearest root sample and compute Web Audio playbackRate for a target MIDI note.
 */
export function selectNearestSample(
  samples: readonly SampleRootRef[],
  targetMidi: number,
): { readonly sample: SampleRootRef; readonly playbackRate: number } {
  let best = samples[0];
  let bestDist = Math.abs(targetMidi - best.rootMidi);
  for (let i = 1; i < samples.length; i += 1) {
    const dist = Math.abs(targetMidi - samples[i].rootMidi);
    if (dist < bestDist) {
      best = samples[i];
      bestDist = dist;
    }
  }
  const playbackRate = Math.pow(2, (targetMidi - best.rootMidi) / 12);
  return { sample: best, playbackRate };
}

/**
 * Return the human-readable slot label for a kit preset at ColorIndex 0..7, or null if not a kit.
 */
export function getKitColorLabel(presetId: string, colorIndex: ColorIndex): string | null {
  const preset = PRESET_MAP.get(presetId);
  if (!preset?.kit) return null;
  return preset.kit[colorIndex]?.name ?? null;
}

/**
 * Return all relative audio paths referenced by a preset.
 */
export function getPresetAudioPaths(preset: InstrumentPreset): ReadonlyArray<string> {
  if (preset.kind === 'sample' && preset.samples) {
    return preset.samples.map((s) => s.path);
  }
  if (preset.kind === 'kit' && preset.kit) {
    return preset.kit.flatMap((slot) => slot.takes);
  }
  return [];
}
