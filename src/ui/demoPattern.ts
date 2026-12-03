// Pure ready-to-play 4-channel Halloween demo creation for TombsPad.
// Uses all 4 critter tracks (Ghost Lead, Bat Arpeggio, Pumpkin Bass, Spider Drum Kit).

import { createInitialState, withCell } from '../core/model/index.js';
import type { ColorIndex, Critter, State } from '../core/model/index.js';

interface PaintedStep {
  readonly x: number;
  readonly y: number;
  readonly colorIndex: ColorIndex;
}

const DEMO_CELLS: ReadonlyArray<PaintedStep> = [
  // Row 2: Ghost haunting choir melody (harmonic minor)
  { x: 1, y: 2, colorIndex: 0 },
  { x: 4, y: 2, colorIndex: 4 },
  { x: 7, y: 2, colorIndex: 6 },
  { x: 10, y: 2, colorIndex: 7 },
  { x: 13, y: 2, colorIndex: 6 },
  { x: 15, y: 2, colorIndex: 4 },

  // Row 5: Bat kalimba arpeggio sparkles
  { x: 2, y: 5, colorIndex: 2 },
  { x: 4, y: 5, colorIndex: 4 },
  { x: 6, y: 5, colorIndex: 7 },
  { x: 8, y: 5, colorIndex: 4 },
  { x: 10, y: 5, colorIndex: 6 },
  { x: 12, y: 5, colorIndex: 4 },
  { x: 14, y: 5, colorIndex: 2 },

  // Row 10: Pumpkin FM bassline anchor notes
  { x: 0, y: 10, colorIndex: 0 },
  { x: 2, y: 10, colorIndex: 0 },
  { x: 4, y: 10, colorIndex: 3 },
  { x: 6, y: 10, colorIndex: 3 },
  { x: 8, y: 10, colorIndex: 4 },
  { x: 10, y: 10, colorIndex: 6 },
  { x: 12, y: 10, colorIndex: 3 },
  { x: 14, y: 10, colorIndex: 0 },

  // Row 13: Spider 8-color Graveyard Drum Kit groove (0=Kick, 1=Snare, 2=Shaker, 4=Bone Tap)
  { x: 0, y: 13, colorIndex: 0 },
  { x: 2, y: 13, colorIndex: 2 },
  { x: 4, y: 13, colorIndex: 1 },
  { x: 6, y: 13, colorIndex: 4 },
  { x: 8, y: 13, colorIndex: 0 },
  { x: 10, y: 13, colorIndex: 2 },
  { x: 12, y: 13, colorIndex: 1 },
  { x: 14, y: 13, colorIndex: 2 },
  { x: 15, y: 13, colorIndex: 4 },
];

const DEMO_CRITTERS: ReadonlyArray<Critter> = [
  { id: 0, type: 'ghost', position: { x: 0, y: 2 }, direction: 'right' },
  { id: 1, type: 'bat', position: { x: 15, y: 5 }, direction: 'left' },
  { id: 2, type: 'pumpkin', position: { x: 1, y: 10 }, direction: 'left' },
  { id: 3, type: 'spider', position: { x: 1, y: 13 }, direction: 'left' },
];

/** Build a ready-to-hear 16x16 State arranged across all 4 DAW critter channels. */
export function createDemoState(): State {
  const base = createInitialState({
    width: 16,
    height: 16,
    scaleId: 'harmonic_minor',
    tempo: 116,
  });

  let grid = base.grid;
  for (const cell of DEMO_CELLS) {
    grid = withCell(grid, cell.x, cell.y, { colorIndex: cell.colorIndex });
  }

  return {
    ...base,
    grid,
    critters: DEMO_CRITTERS.map((c) => ({ ...c, position: { ...c.position } })),
    nextCritterId: DEMO_CRITTERS.length,
  };
}
