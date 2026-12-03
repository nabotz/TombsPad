// Copy table for the TombsPad HUD (Part B, ui-polish task 1.7): every label, tooltip and toast the
// Round 1 HUD shows, written for players instead of developers. Pure: no DOM, and no import from
// src/audio/ or the owner's HUD files. Only shared model types and constants from src/core/model.
//
// Voice: short, warm, a little spooky, never cute. Labels are one or two words. Sentences appear only
// in tooltips and toasts and stay under about 90 characters. "BPM" appears only as the unit label
// beside the tempo value, never inside a sentence.
//
// COPY is a deeply frozen nested object typed `as const`, so consumers get typed access with no
// `undefined`. CopyTable is its type. copyStrings() lists every leaf string for the copy-table
// property test, and the helpers at the bottom build the strings that take a parameter.

import { COLOR_COUNT, MAX_CRITTERS, TEMPO_MAX, TEMPO_MIN } from '../core/model/index.js';
import type { ColorIndex, CritterType, Direction, ScaleId } from '../core/model/index.js';

/** A copy-table node: a string, a list of nodes, or a map of nodes. */
export type CopyNode = string | readonly CopyNode[] | { readonly [key: string]: CopyNode };

// Tables keyed by a shared model type are declared on their own so `satisfies` catches a missing or
// extra key at compile time.

const CRITTER_NAMES = {
  ghost: 'Ghost',
  pumpkin: 'Pumpkin',
  bat: 'Bat',
  spider: 'Spider',
} as const satisfies Record<CritterType, string>;

const CRITTER_TIPS = {
  ghost: 'Ghost: drifts across the altar, singing each rune it crosses.',
  pumpkin: 'Pumpkin: rolls across the altar, singing each rune it crosses.',
  bat: 'Bat: flies across the altar, singing each rune it crosses.',
  spider: 'Spider: creeps across the altar, singing each rune it crosses.',
} as const satisfies Record<CritterType, string>;

const DIRECTION_NAMES = {
  up: 'Up',
  down: 'Down',
  left: 'Left',
  right: 'Right',
} as const satisfies Record<Direction, string>;

const DIRECTION_ARROWS = {
  up: '\u2191',
  down: '\u2193',
  left: '\u2190',
  right: '\u2192',
} as const satisfies Record<Direction, string>;

const DIRECTION_TIPS = {
  up: 'Up: new critters walk up and turn back at the edge.',
  down: 'Down: new critters walk down and turn back at the edge.',
  left: 'Left: new critters walk left and turn back at the edge.',
  right: 'Right: new critters walk right and turn back at the edge.',
} as const satisfies Record<Direction, string>;

/** Labels for the critter inspector's direction buttons, which turn a critter already placed. */
const TURN_LABELS = {
  up: 'Turn up',
  down: 'Turn down',
  left: 'Turn left',
  right: 'Turn right',
} as const satisfies Record<Direction, string>;

const SCALE_NAMES = {
  pentatonic_minor: 'Minor pentatonic',
  harmonic_minor: 'Harmonic minor',
  phrygian: 'Phrygian',
} as const satisfies Record<ScaleId, string>;

/** The eight rune colours in palette order (ColorIndex 0..7, as in runePalette.ts). */
const RUNE_NAMES = [
  'Orange',
  'Purple',
  'Green',
  'Red',
  'Yellow',
  'Cyan',
  'Pink',
  'White',
] as const satisfies Readonly<Record<ColorIndex, string>>;

/**
 * Player names for the owner's instrument ids (src/audio/presets.ts on experiment/spooky-3d-ui).
 * The ids are the keys; the owner's catalog names are not shown in the HUD.
 */
const INSTRUMENT_NAMES = {
  'synth-sub': 'Spectral Rumble',
  'synth-fm-bass': 'Crypt Bass',
  'synth-ghost-lead': 'Phantom Theremin',
  'synth-pumpkin-saw': 'Lantern Brass',
  'synth-glass-bell': 'Haunted Glass Bell',
  'synth-witch-pluck': 'Witch Pluck',
  'synth-analog-pad': 'Moonlit Fog',
  'synth-retro-square': '8-Bit Tomb',
  'picked-bass': 'Gravedigger Bass',
  'hollow-wood-bass': 'Coffin Bass',
  'breathy-flute': 'Bone Flute',
  'whisper-choir': 'Whisper Choir',
  celesta: 'Attic Music Box',
  harp: 'Grave Harp',
  kalimba: 'Midnight Kalimba',
  'prepared-piano': 'Rattling Piano',
  organ: 'Cathedral Organ',
  'tremolo-strings': 'Shivering Strings',
  'kit-graveyard': 'Graveyard Drums',
  'kit-haunted-fx': 'Creaks & Whispers',
} as const;

function deepFreeze<T extends object>(value: T): T {
  for (const child of Object.values(value) as unknown[]) {
    if (typeof child === 'object' && child !== null) deepFreeze(child);
  }
  return Object.freeze(value);
}

/** Every HUD label and message (Requirement 7.1). */
export const COPY = deepFreeze({
  brand: {
    name: 'TombsPad',
    tagline: 'An altar that plays what you paint.',
  },

  start: {
    title: 'Welcome to TombsPad',
    line: 'Critters walk the runes you paint and sing each one they cross.',
    steps: [
      'Paint a few runes. Each colour is a note.',
      'Choose Critter, then click a tile to set one loose.',
      'Press Play and let the altar sing.',
    ],
    playDemo: 'Play the demo',
    playDemoTip: 'Play the demo: load a finished tune and hear it now.',
    startEmpty: 'Start empty',
    startEmptyTip: 'Start empty: a bare altar, ready for your own runes.',
  },

  transport: {
    play: 'Play',
    playTip: 'Play: the critters walk and sing.',
    pause: 'Pause',
    pauseTip: 'Pause: the critters stop and go quiet.',
    share: 'Share',
    shareTip: 'Share: copy a link that reopens this exact altar.',
    linkField: 'Share link',
    linkFieldTip: 'Copy this link to reopen this exact altar.',
  },

  settings: {
    label: 'Settings',
    tip: 'Settings: tempo, scale, volume and 3D view.',
    title: 'Settings',
    tempo: 'Tempo',
    tempoUnit: 'BPM',
    tempoTip: `Tempo: ${TEMPO_MIN} to ${TEMPO_MAX} beats per minute. Critters step once per beat.`,
    slower: 'Slower',
    /** Visible text of the Slower button: a true minus sign (U+2212). */
    slowerGlyph: '\u2212',
    slowerTip: 'Slower: 5 fewer beats per minute.',
    faster: 'Faster',
    /** Visible text of the Faster button. */
    fasterGlyph: '+',
    fasterTip: 'Faster: 5 more beats per minute.',
    scale: 'Scale',
    scaleTip: `Scale: the ${COLOR_COUNT} notes the runes play. Any painting stays in key.`,
    scales: SCALE_NAMES,
    master: 'Volume',
    masterTip: 'Volume: how loud the whole altar plays.',
    tilt: '3D view',
    tiltTip: '3D view: tilt the altar. Turn it off to look straight down.',
  },

  tools: {
    label: 'Tools',
    paint: 'Paint',
    paintTip: 'Paint: click or drag over tiles to carve the chosen rune.',
    erase: 'Erase',
    eraseTip: 'Erase: click or drag over tiles to clear their runes.',
    critter: 'Critter',
    critterTip: 'Critter: click a tile to place one. It walks a tile per beat and sings each rune.',
    undo: 'Undo',
    undoTip: 'Undo: take back the last painted or erased tile (up to 10).',
  },

  runes: {
    label: 'Runes',
    names: RUNE_NAMES,
  },

  critters: {
    label: 'Critter type',
    names: CRITTER_NAMES,
    tips: CRITTER_TIPS,
  },

  directions: {
    label: 'Direction',
    names: DIRECTION_NAMES,
    arrows: DIRECTION_ARROWS,
    tips: DIRECTION_TIPS,
    turn: TURN_LABELS,
  },

  modes: {
    label: 'Mode',
    add: 'Add',
    addTip: 'Add: each click on the altar places the chosen critter.',
    remove: 'Remove',
    removeTip: 'Remove: click a critter to lift it off the altar.',
  },

  inspector: {
    label: 'Chosen critter',
    close: 'Close',
    remove: 'Remove',
    removeTip: 'Remove: lift this critter off the altar.',
  },

  mixer: {
    label: 'Mixer',
    tip: "Mixer: pick each critter's instrument and how loud it sings.",
    title: 'Mixer',
    close: 'Close mixer',
    level: 'Level',
    levelTip: 'Level: how loud this critter sings.',
    mute: 'Mute',
    /** Visible text of the Mute button; its accessible name stays "<critter>: Mute". */
    muteShort: 'M',
    muteTip: 'Mute: silence this critter.',
    solo: 'Solo',
    /** Visible text of the Solo button; its accessible name stays "<critter>: Solo". */
    soloShort: 'S',
    soloTip: 'Solo: hear only this critter, plus any other on solo.',
    more: 'More',
    moreTip: 'More: octave, reverb and a test note.',
    instrument: 'Instrument',
    instrumentTip: 'Instrument: the voice this critter sings with.',
    octave: 'Octave',
    octaveTip: 'Octave: shift this critter higher or lower.',
    kitOctaveTip: 'Drum kits play one sound per rune, so octave has no effect.',
    reverb: 'Reverb',
    reverbTip: 'Reverb: how much the crypt echoes this critter.',
    audition: 'Listen',
    auditionTip: "Listen: play a test note in this critter's voice.",
  },

  instruments: {
    /** Option-group labels; the kit group covers the owner's percussion and effects categories. */
    groups: {
      synth: 'Synths',
      bass: 'Bass',
      lead: 'Melody',
      arpeggio: 'Plucks & keys',
      harmony: 'Harmony',
      kit: 'Drum kits',
    },
    names: INSTRUMENT_NAMES,
  },

  toast: {
    shareCopied: 'Link copied. Whoever opens it hears this altar.',
    shareManual: "Couldn't copy the link. Select it and copy it yourself.",
    shareFailed: "Couldn't make a link for this altar.",
    linkUnreadable: "That link couldn't be read, so you're starting with an empty altar.",
    demoLoaded: 'The demo is on the altar.',
    emptyAltar: 'The altar is empty. Paint a few runes to begin.',
    padFull: `The altar holds ${MAX_CRITTERS} critters at most. Remove one first.`,
    outOfRange: 'That tile is off the altar.',
    noCritterThere: 'No critter on that tile.',
    critterGone: 'That critter is already gone.',
    critterFailed: "That didn't work. Try again.",
    audioWaiting: 'Click anywhere to wake the sound.',
    soundsMissing: 'Some sounds failed to load. Simpler voices are standing in.',
  },
} as const satisfies CopyNode);

/** The type of COPY; components take it as their `labels` parameter. */
export type CopyTable = typeof COPY;

/**
 * Developer strings from the experiment branch that the HUD must never show (Requirement 7.3).
 * They live here only so the copy-table property test can check COPY against them; they are not copy.
 */
export const BANNED_PHRASES = Object.freeze([
  'Synth (Pure Web Audio)',
  'Drum & Foley Kits (8 Colors)',
  'Updated URL hash with share link.',
  'Load ready-to-play 4-channel Halloween groove',
] as const);

/** Developer jargon no copy string may contain, as lower-case substrings (match case-insensitively). */
export const BANNED_JARGON = Object.freeze([
  'url hash',
  'web audio',
  'preset',
  'channel bus',
  '4-channel',
] as const);

/** Every leaf string under `node` (default: all of COPY), in declaration order. */
export function copyStrings(node: CopyNode = COPY): string[] {
  if (typeof node === 'string') return [node];
  return Object.values(node).flatMap((child: CopyNode) => copyStrings(child));
}

// Parameterised strings.

/** Toast after an example or the demo is loaded, e.g. "Graveyard Lullaby is on the altar." */
export function exampleLoaded(name: string): string {
  return `${name} is on the altar.`;
}

/** Accessible name of a rune swatch, e.g. "Orange rune". */
export function runeLabel(index: ColorIndex): string {
  return `${COPY.runes.names[index]} rune`;
}

/**
 * Tooltip of a rune swatch: its note, e.g. "Orange rune: note 1 of 8 (lowest).". When the chosen
 * critter plays a drum kit, pass the kit's sound for that rune instead.
 */
export function runeTip(index: ColorIndex, kitSound?: string): string {
  const name = COPY.runes.names[index];
  if (kitSound !== undefined) return `${name} rune: plays ${kitSound} on a drum kit.`;
  const note = index + 1;
  const where = note === 1 ? ' (lowest)' : note === COLOR_COUNT ? ' (highest)' : '';
  return `${name} rune: note ${note} of ${COLOR_COUNT}${where}.`;
}

/** Accessible name of a per-critter mixer control, e.g. "Ghost: Mute". */
export function critterControlLabel(critterName: string, control: string): string {
  return `${critterName}: ${control}`;
}

/** Title of the critter inspector, e.g. "Ghost #3". */
export function inspectorTitle(critterName: string, id: number): string {
  return `${critterName} #${id}`;
}

/** Octave shift as shown in the mixer: "+1", "0", or "−1" with a true minus sign (U+2212). */
export function octaveLabel(shift: number): string {
  if (shift > 0) return `+${shift}`;
  if (shift < 0) return `\u2212${-shift}`;
  return '0';
}

/** Spoken value of the tempo readout, e.g. "120 beats per minute". */
export function tempoValueText(tempo: number): string {
  return `${tempo} beats per minute`;
}

/** The settings button's live summary: tempo and scale name, e.g. "116 · Harmonic minor". */
export function settingsSummary(tempo: number, scaleId: ScaleId): string {
  return `${tempo} \u00b7 ${COPY.settings.scales[scaleId]}`;
}

/**
 * A whole percent as shown and spoken, e.g. "75%". Used for the Volume readout and the mixer's
 * level and reverb readouts, so every locale shows the same text.
 */
export function percentValueText(percent: number): string {
  return `${percent}%`;
}

/** Toast while instrument sounds download, e.g. "Gathering sounds… 3 of 12". */
export function soundsLoading(loaded: number, total: number): string {
  return `Gathering sounds\u2026 ${loaded} of ${total}`;
}

/**
 * The player name for an owner instrument id, or `fallback` (the catalog's own name) for an id
 * this table does not know yet.
 */
export function instrumentLabel(id: string, fallback: string): string {
  const names: Readonly<Record<string, string>> = COPY.instruments.names;
  return Object.hasOwn(names, id) ? names[id] : fallback;
}
