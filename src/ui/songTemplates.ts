import { DEFAULT_CHANNEL_SETTINGS } from '../audio/presets.js';
import type { ChannelSettings } from '../audio/presets.js';
import { placeCritter } from '../core/critters/placement.js';
import { createInitialState, withCell } from '../core/model/index.js';
import type { ColorIndex, CritterType, ScaleId, State } from '../core/model/index.js';

export type TemplateMix = Readonly<Record<CritterType, ChannelSettings>>;

interface Lane {
  readonly type: CritterType;
  readonly row: number;
  /** Empty columns are rests. */
  readonly notes: ReadonlyArray<readonly [column: number, note: ColorIndex]>;
}

interface SongTemplate {
  readonly name: string;
  readonly composer: string;
  readonly scoreUrl: string;
  readonly scaleId: ScaleId;
  readonly tempo: number;
  readonly lanes: ReadonlyArray<Lane>;
  readonly mix: TemplateMix;
}

const celesta = {
  presetId: 'celesta',
  volume: 0.78,
  pan: 0,
  reverbSend: 0.28,
};
const bass = {
  presetId: 'hollow-wood-bass',
  volume: 0.36,
  octave: -2,
  reverbSend: 0.08,
};
const triplet: ReadonlyArray<ColorIndex> = [3, 5, 6];

/**
 * The 25-column lanes give the critters 48 steps per round trip. Both songs
 * use the outward walk for the theme and the return walk as an answering phrase.
 */
export const SONG_TEMPLATES: ReadonlyArray<SongTemplate> = [
  {
    name: 'Dance of the Sugar Plum Fairy',
    composer: 'Pyotr Ilyich Tchaikovsky',
    scoreUrl:
      'https://imslp.org/wiki/The_Nutcracker_%28suite%29%2C_Op.71a_%28Tchaikovsky%2C_Pyotr_Ilyich%29',
    scaleId: 'harmonic_minor',
    tempo: 220,
    // The opening celesta motif moves from E minor to A minor. Split its
    // octaves across two celesta lanes and simplify the chromatic tail.
    lanes: [
      {
        type: 'ghost',
        row: 5,
        notes: [
          [1, 2],
          [2, 0],
          [3, 2],
          [5, 1],
          [20, 0],
          [22, 2],
        ],
      },
      {
        type: 'bat',
        row: 7,
        notes: [
          [7, 6],
          [8, 7],
          [10, 5],
          [11, 5],
          [12, 5],
          [14, 4],
          [15, 4],
          [16, 4],
          [18, 5],
          [19, 4],
        ],
      },
      {
        type: 'pumpkin',
        row: 10,
        notes: [
          [1, 0],
          [6, 4],
          [10, 0],
          [14, 4],
          [18, 0],
          [22, 4],
        ],
      },
    ],
    mix: {
      ...DEFAULT_CHANNEL_SETTINGS,
      ghost: { ...DEFAULT_CHANNEL_SETTINGS.ghost, ...celesta, octave: 1 },
      bat: { ...DEFAULT_CHANNEL_SETTINGS.bat, ...celesta, octave: 0 },
      pumpkin: { ...DEFAULT_CHANNEL_SETTINGS.pumpkin, ...bass },
    },
  },
  {
    name: 'Moonlight Sonata',
    composer: 'Ludwig van Beethoven',
    scoreUrl:
      'https://imslp.org/wiki/Piano_Sonata_No.14%2C_Op.27_No.2_%28Beethoven%2C_Ludwig_van%29',
    scaleId: 'pentatonic_minor',
    tempo: 150,
    // Adagio sostenuto, transposed from C-sharp minor to A minor. One step
    // per triplet note yields 50 quarter notes/min. The far edge stays in time.
    lanes: [
      {
        type: 'ghost',
        row: 6,
        notes: [[0, 6], ...Array.from({ length: 24 }, (_, i) => [i + 1, triplet[i % 3]] as const)],
      },
      {
        type: 'pumpkin',
        row: 9,
        notes: [
          [1, 5],
          [13, 4],
        ],
      },
    ],
    mix: {
      ...DEFAULT_CHANNEL_SETTINGS,
      ghost: {
        ...DEFAULT_CHANNEL_SETTINGS.ghost,
        presetId: 'prepared-piano',
        volume: 0.76,
        octave: 1,
        pan: 0,
        reverbSend: 0.42,
      },
      pumpkin: { ...DEFAULT_CHANNEL_SETTINGS.pumpkin, ...bass },
    },
  },
];

export function buildSongTemplate(song: SongTemplate): State {
  let state = createInitialState({
    width: 25,
    height: 16,
    scaleId: song.scaleId,
    tempo: song.tempo,
  });
  let grid = state.grid;
  for (const lane of song.lanes) {
    for (const [x, colorIndex] of lane.notes) {
      grid = withCell(grid, x, lane.row, { colorIndex });
    }
    const result = placeCritter(state, { x: 0, y: lane.row }, lane.type, 'right');
    if (!result.success) throw new RangeError(`${song.name}: ${result.error}`);
    state = result.state;
  }
  return { ...state, grid };
}
