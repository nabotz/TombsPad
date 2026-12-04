// Ready-to-play example paintings (ui-onboarding Requirement 11.1). Each preset is a small
// composition built in code from createInitialState, withCell, and placeCritter.
// Pure: no DOM, no randomness, no clock. Every call builds new States.
//
// Timing (src/core/critters/move.ts): a critter moves one cell per beat and bounces at the edge,
// so on a 16-cell row or column it visits 0, 1, ..., 15, 14, ..., 1, 0 and repeats every 30
// beats. A note sounds when a step ends on a painted cell, so every preset loops every 30 beats
// and each painted cell sounds at fixed beats of that loop. A row painted only at even columns
// sounds every 2nd beat, one painted at columns 0, 3, 6, 9, 12, 15 every 3rd beat. Where a
// row critter's path crosses a column critter's path, the shared cell is left empty unless both
// parts need it.

import { placeCritter } from '../core/critters/placement.js';
import { createInitialState, withCell } from '../core/model/index.js';
import type { ColorIndex, CritterType, Direction, ScaleId, State } from '../core/model/index.js';

export interface ExamplePainting {
  /** Label for the preset picker. */
  readonly name: string;
  /** A valid 16x16 State, new for every call of getExamplePaintings. */
  readonly state: State;
}

/** Canvas.ts draws a fixed 16x16 grid, and share links only open at that size. */
const GRID_SIZE = 16;

/**
 * A painting as 16 rows of 16 characters, row 0 at the top: '0'..'7' is a colour index
 * (0 orange, 1 purple, 2 green, 3 red, 4 yellow, 5 cyan, 6 pink, 7 white in Canvas.ts) and '.'
 * an empty cell. Colour index 0 is the lowest note of the scale and 7 the highest.
 */
type PaintingRows = ReadonlyArray<string>;

interface CritterPlacement {
  readonly type: CritterType;
  readonly x: number;
  readonly y: number;
  readonly direction: Direction;
}

interface PresetSpec {
  readonly name: string;
  readonly scaleId: ScaleId;
  readonly tempo: number;
  readonly rows: PaintingRows;
  /** Placed in this order, so the first gets critter id 0. */
  readonly critters: ReadonlyArray<CritterPlacement>;
}

const COLOR_BY_CHAR: Readonly<Record<string, ColorIndex>> = {
  '0': 0,
  '1': 1,
  '2': 2,
  '3': 3,
  '4': 4,
  '5': 5,
  '6': 6,
  '7': 7,
};

const EMPTY_CHAR = '.';

/**
 * Graveyard Lullaby: A harmonic minor at 96 BPM, a calm three-against-two.
 *
 * The ghost floats along row 4, painted only at even columns, so it sings on every 2nd beat. It
 * rises C D E | E F G# | A F, bounces off the right wall (F twice), and falls back
 * A G# F | E D E. The spider climbs column 11, painted every 3rd row, so it plays a slow bass
 * on every 3rd beat: A E | B D | F C | F D | B E (Am, E7, F, Dm, E). Both start one cell from
 * the top or left edge, so their first notes land together on beat 1 and meet again every 6
 * beats. Their paths cross at (11, 4), which stays empty.
 */
const GRAVEYARD_LULLABY: PresetSpec = {
  name: 'Graveyard Lullaby',
  scaleId: 'harmonic_minor',
  tempo: 96,
  rows: [
    '...........0....',
    '................',
    '................',
    '...........4....',
    '2.4.3.4.5.6.7.5.',
    '................',
    '...........1....',
    '................',
    '................',
    '...........3....',
    '................',
    '................',
    '...........5....',
    '................',
    '................',
    '...........2....',
  ],
  critters: [
    { type: 'ghost', x: 1, y: 4, direction: 'left' },
    { type: 'spider', x: 11, y: 1, direction: 'up' },
  ],
};

/**
 * Bat Cave Echo: E phrygian at 132 BPM, in 5-beat phrases.
 *
 * Two bats share row 3. The first starts at column 13 heading left. The second starts at
 * column 12 heading right, bounces off the right wall, and follows the same path 5 beats
 * behind, so it repeats every phrase 5 beats later. Along the 30-beat loop, 5 painted beats
 * alternate with 5 empty ones, so one bat is always silent while the other calls:
 * C B . F E (echo), B D E D B against the left wall (echo), E F . B C (echo).
 * The pumpkin climbs column 5 and thumps on beats 1 and 4 of every phrase: low E, moving to F
 * (phrygian's half step) under the middle call and its echo. Row 3 and column 5 cross at an
 * empty cell.
 */
const BAT_CAVE_ECHO: PresetSpec = {
  name: 'Bat Cave Echo',
  scaleId: 'phrygian',
  tempo: 132,
  rows: [
    '................',
    '.....1..........',
    '................',
    '764.....01.45...',
    '.....1..........',
    '................',
    '.....0..........',
    '................',
    '................',
    '.....0..........',
    '................',
    '.....0..........',
    '................',
    '................',
    '.....0..........',
    '................',
  ],
  critters: [
    { type: 'bat', x: 13, y: 3, direction: 'left' },
    { type: 'bat', x: 12, y: 3, direction: 'right' },
    { type: 'pumpkin', x: 5, y: 15, direction: 'up' },
  ],
};

/**
 * Pumpkin Patch Stomp: A minor pentatonic at 116 BPM, a "stomp, stomp, clap" groove.
 *
 * Seen from above it is a jack-o'-lantern: orange ribs split by dark grooves on every 3rd
 * column, a green stem, yellow eyes, nose and grin, stitches down both sides of the nose, and
 * four stars in the sky.
 * - The pumpkin walks the nose row. Each groove is a rest, so it stomps twice and rests: low A,
 *   low A, rest, with G at the nose.
 * - The spider (red stitches, E) and the bat (white stitches, high E) walk the two stitched
 *   grooves from opposite ends and clap together on every rest. Their columns are empty at the
 *   top and bottom rows, so the clap drops out twice per loop as a break.
 * - The ghost drifts along the star row and touches a star on beat 1 of some bars.
 * The other painted cells are decoration until a critter walks over them.
 */
const PUMPKIN_PATCH_STOMP: PresetSpec = {
  name: 'Pumpkin Patch Stomp',
  scaleId: 'pentatonic_minor',
  tempo: 116,
  rows: [
    '7..6........5..4',
    '.......22.......',
    '....00.00.00....',
    '..0.00300700.0..',
    '.00.04.00.40.00.',
    '.00.44.00.44.00.',
    '.00.00300700.00.',
    '.00.00.44.00.00.',
    '.00.00.00.00.00.',
    '.00.00300700.00.',
    '.04.00.00.00.40.',
    '.00.44.44.44.00.',
    '.00.00300700.00.',
    '..0.00.00.00.0..',
    '....00.00.00....',
    '................',
  ],
  critters: [
    { type: 'pumpkin', x: 0, y: 7, direction: 'right' },
    { type: 'spider', x: 6, y: 0, direction: 'down' },
    { type: 'bat', x: 9, y: 15, direction: 'up' },
    { type: 'ghost', x: 1, y: 0, direction: 'left' },
  ],
};

const PRESETS: ReadonlyArray<PresetSpec> = [GRAVEYARD_LULLABY, BAT_CAVE_ECHO, PUMPKIN_PATCH_STOMP];

/** Paints every non-empty character of `rows` onto the grid of `state` with withCell. */
function paintRows(state: State, rows: PaintingRows, name: string): State {
  if (rows.length !== GRID_SIZE) {
    throw new RangeError(`${name}: expected ${GRID_SIZE} rows, got ${rows.length}`);
  }
  let grid = state.grid;
  rows.forEach((row, y) => {
    if (row.length !== GRID_SIZE) {
      throw new RangeError(`${name}: row ${y} has ${row.length} cells, expected ${GRID_SIZE}`);
    }
    for (let x = 0; x < GRID_SIZE; x++) {
      const char = row.charAt(x);
      if (char === EMPTY_CHAR) {
        continue;
      }
      if (!Object.hasOwn(COLOR_BY_CHAR, char)) {
        throw new RangeError(`${name}: unknown cell "${char}" at (${x}, ${y})`);
      }
      grid = withCell(grid, x, y, { colorIndex: COLOR_BY_CHAR[char] });
    }
  });
  return { ...state, grid };
}

/** Builds a new State for one preset. Throws if the preset data is broken. */
function buildPreset(spec: PresetSpec): State {
  const initial = createInitialState({
    width: GRID_SIZE,
    height: GRID_SIZE,
    scaleId: spec.scaleId,
    tempo: spec.tempo,
  });
  let state = paintRows(initial, spec.rows, spec.name);
  for (const critter of spec.critters) {
    const result = placeCritter(
      state,
      { x: critter.x, y: critter.y },
      critter.type,
      critter.direction,
    );
    if (!result.success) {
      throw new RangeError(`${spec.name}: ${result.error ?? 'could not place a critter'}`);
    }
    state = result.state;
  }
  return state;
}

/**
 * Returns the example paintings, in picker order, as a frozen list of frozen entries. Each call
 * builds new States, so changing one returned State cannot affect a later call.
 */
export function getExamplePaintings(): ReadonlyArray<ExamplePainting> {
  return Object.freeze(
    getExamplePaintingTemplates().map((template): ExamplePainting =>
      Object.freeze({ name: template.name, state: template.build() }),
    ),
  );
}

export function getExamplePaintingTemplates(): ReadonlyArray<{ name: string; build(): State }> {
  return PRESETS.map((spec) => ({ name: spec.name, build: () => buildPreset(spec) }));
}
