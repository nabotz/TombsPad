import { describe, expect, it } from 'vitest';
import { moveCritter } from '../../src/core/critters/move.js';
import { createStep, isValidState, MAX_CRITTERS } from '../../src/core/model/index.js';
import type { CritterType, NoteEvent, ScaleId, State } from '../../src/core/model/index.js';
import { encodeState } from '../../src/core/share/index.js';
import { getExamplePaintings } from '../../src/ui/examplePaintings.js';
import type { ExamplePainting } from '../../src/ui/examplePaintings.js';
import { resolveInitialState } from '../../src/ui/initialState.js';

/** Two full 30-beat loops of a critter on a 16-cell row or column. */
const BEATS = 60;

/** No preset may be close to silent: fewer notes than this over BEATS means a broken painting. */
const MIN_NOTES = 40;

interface Expected {
  readonly scaleId: ScaleId;
  readonly tempo: number;
  readonly critters: Partial<Record<CritterType, number>>;
  readonly paintedCells: number;
}

/** What each preset promises, in picker order. */
const EXPECTED: Readonly<Record<string, Expected>> = {
  'Graveyard Lullaby': {
    scaleId: 'harmonic_minor',
    tempo: 96,
    critters: { ghost: 1, spider: 1 },
    paintedCells: 14,
  },
  'Bat Cave Echo': {
    scaleId: 'phrygian',
    tempo: 132,
    critters: { bat: 2, pumpkin: 1 },
    paintedCells: 13,
  },
  'Pumpkin Patch Stomp': {
    scaleId: 'pentatonic_minor',
    tempo: 116,
    critters: { pumpkin: 1, spider: 1, bat: 1, ghost: 1 },
    paintedCells: 132,
  },
};

function expectedFor(name: string): Expected {
  const expected = EXPECTED[name];
  if (expected === undefined) {
    throw new Error(`no expectations for preset ${name}`);
  }
  return expected;
}

function preset(name: string): ExamplePainting {
  const found = getExamplePaintings().find((p) => p.name === name);
  if (found === undefined) {
    throw new Error(`no preset named ${name}`);
  }
  return found;
}

/** Runs the real step with B's movement rule. Element i holds the notes of beat i + 1. */
function play(state: State, beats: number): NoteEvent[][] {
  const step = createStep(moveCritter);
  const perBeat: NoteEvent[][] = [];
  let current = state;
  for (let i = 0; i < beats; i++) {
    const result = step(current);
    current = result.state;
    perBeat.push([...result.notes]);
  }
  return perBeat;
}

/** The 1-based beats on which critter `id` plays, and the colour it plays on each. */
function beatsOf(perBeat: NoteEvent[][], id: number): Map<number, number> {
  const beats = new Map<number, number>();
  perBeat.forEach((notes, i) => {
    for (const note of notes) {
      if (note.critterId === id) {
        beats.set(i + 1, note.colorIndex);
      }
    }
  });
  return beats;
}

function countTypes(state: State): Partial<Record<CritterType, number>> {
  const counts: Partial<Record<CritterType, number>> = {};
  for (const critter of state.critters) {
    counts[critter.type] = (counts[critter.type] ?? 0) + 1;
  }
  return counts;
}

/** 1, 1 + every, 1 + 2 * every, ... up to BEATS. */
function everyNth(every: number): number[] {
  return Array.from({ length: Math.ceil(BEATS / every) }, (_, i) => 1 + i * every);
}

describe('getExamplePaintings', () => {
  it('offers the three presets in picker order', () => {
    expect(getExamplePaintings().map((p) => p.name)).toEqual(Object.keys(EXPECTED));
  });

  it.each(getExamplePaintings())('$name is a valid 16x16 State', ({ state }) => {
    expect(isValidState(state)).toBe(true);
    expect(state.grid.width).toBe(16);
    expect(state.grid.height).toBe(16);
    expect(state.critters.length).toBeLessThanOrEqual(MAX_CRITTERS);
    expect(state.nextCritterId).toBe(state.critters.length);
    for (const { position } of state.critters) {
      expect(position.x).toBeGreaterThanOrEqual(0);
      expect(position.x).toBeLessThan(16);
      expect(position.y).toBeGreaterThanOrEqual(0);
      expect(position.y).toBeLessThan(16);
    }
  });

  it.each(getExamplePaintings())('$name has its scale, tempo, critters and cells', (p) => {
    const expected = expectedFor(p.name);
    expect(p.state.scaleId).toBe(expected.scaleId);
    expect(p.state.tempo).toBe(expected.tempo);
    expect(countTypes(p.state)).toEqual(expected.critters);
    const painted = p.state.grid.cells.filter((cell) => cell.colorIndex !== null).length;
    expect(painted).toBeGreaterThan(0);
    expect(painted).toBe(expected.paintedCells);
  });

  it('builds new, equal States on every call and freezes the list', () => {
    const first = getExamplePaintings();
    const second = getExamplePaintings();
    expect(Object.isFrozen(first)).toBe(true);
    expect(first).not.toBe(second);
    first.forEach((p, i) => {
      expect(Object.isFrozen(p)).toBe(true);
      expect(p.state).toEqual(second[i]?.state);
      expect(p.state).not.toBe(second[i]?.state);
      expect(p.state.grid).not.toBe(second[i]?.state.grid);
    });
  });

  it.each(getExamplePaintings())('$name plays every critter within 60 beats', ({ state }) => {
    const perBeat = play(state, BEATS);
    expect(perBeat.flat().length).toBeGreaterThanOrEqual(MIN_NOTES);
    for (const critter of state.critters) {
      expect(beatsOf(perBeat, critter.id).size).toBeGreaterThan(0);
    }
  });

  it.each(getExamplePaintings())('$name opens unchanged through a share link', ({ state }) => {
    const result = resolveInitialState(`#${encodeState(state)}`);
    expect(result.source).toBe('link');
    expect(result.state).toEqual(state);
  });
});

describe('example painting rhythms', () => {
  it('Graveyard Lullaby: the ghost sings every 2nd beat, the spider every 3rd', () => {
    const { state } = preset('Graveyard Lullaby');
    const perBeat = play(state, BEATS);
    expect([...beatsOf(perBeat, 0).keys()]).toEqual(everyNth(2));
    expect([...beatsOf(perBeat, 1).keys()]).toEqual(everyNth(3));
  });

  it('Bat Cave Echo: the bats never overlap and the second repeats the first 5 beats later', () => {
    const { state } = preset('Bat Cave Echo');
    const perBeat = play(state, BEATS);
    const caller = beatsOf(perBeat, 0);
    const echo = beatsOf(perBeat, 1);
    for (const beat of caller.keys()) {
      expect(echo.has(beat)).toBe(false);
    }
    for (const [beat, color] of caller) {
      if (beat + 5 <= BEATS) {
        expect(echo.get(beat + 5)).toBe(color);
      }
    }
    expect(echo.size).toBe(caller.size);
  });

  it('Pumpkin Patch Stomp: stomp, stomp, clap, with the claps only on the rests', () => {
    const { state } = preset('Pumpkin Patch Stomp');
    const perBeat = play(state, BEATS);
    const stomps = beatsOf(perBeat, 0);
    const claps = [...beatsOf(perBeat, 1).keys()];
    for (let beat = 1; beat <= BEATS; beat++) {
      expect(stomps.has(beat)).toBe(beat % 3 !== 0);
    }
    expect(claps.length).toBeGreaterThan(0);
    for (const beat of claps) {
      expect(beat % 3).toBe(0);
    }
    expect([...beatsOf(perBeat, 2).keys()]).toEqual(claps);
  });
});
