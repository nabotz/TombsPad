// Grid_Module: pure Altar Grid_Size rules and the session Stash.
// Pure: no DOM, no Three.js, no clock.

import {
  DEFAULT_GRID_SIZE,
  MAX_CRITTERS,
  createInitialState,
  withCell,
} from '../core/model/index.js';
import type { Cell, Critter, State } from '../core/model/index.js';

/** One painted cell that fell outside the Active_Field, kept at its original coordinates. */
export interface StashedCell {
  readonly x: number;
  readonly y: number;
  readonly cell: Cell;
}

/** In-memory overflow from shrinks. Cells and critters keyed by original coordinates. */
export interface Stash {
  readonly cells: ReadonlyArray<StashedCell>;
  readonly critters: ReadonlyArray<Critter>;
}

/**
 * Empty Stash, for a fresh tab or after a Demo/blank/link/example load (Requirement 7.7).
 * Frozen, including its arrays, so no caller can mutate the shared value.
 */
export const EMPTY_STASH: Stash = Object.freeze({
  cells: Object.freeze([] as StashedCell[]),
  critters: Object.freeze([] as Critter[]),
});

/** Smallest and largest Grid_Size per side (Requirements 7.1, 7.2). */
export const GRID_SIZE_MIN = 8;
export const GRID_SIZE_MAX = 32;

/**
 * Clamp a raw width or height to GRID_SIZE_MIN..GRID_SIZE_MAX (Requirement 7.2).
 * Finite values are rounded with `Math.round`, then clamped, so the result is always an integer.
 * Non-finite input still returns an in-range integer:
 *  - NaN returns DEFAULT_GRID_SIZE (16), the core model's default size;
 *  - +Infinity returns GRID_SIZE_MAX and -Infinity returns GRID_SIZE_MIN (nearest bound).
 */
export function clampGridSize(value: number): number {
  if (Number.isNaN(value)) return DEFAULT_GRID_SIZE;
  return Math.min(GRID_SIZE_MAX, Math.max(GRID_SIZE_MIN, Math.round(value)));
}

/** True when a cell carries anything worth keeping: a colour, a special, or a portal pair. */
function isNonEmptyCell(cell: Cell): boolean {
  return (
    cell.colorIndex !== null || Object.hasOwn(cell, 'special') || Object.hasOwn(cell, 'portalPair')
  );
}

function cellKey(x: number, y: number): string {
  return `${x},${y}`;
}

/** Row-major order (y, then x), so the Stash comes out the same for the same content. */
function compareStashedCells(a: StashedCell, b: StashedCell): number {
  return a.y - b.y || a.x - b.x;
}

/**
 * Merge two lists of critters: `kept` stays in its order, and `restored` (sorted by id) is
 * inserted before the first kept critter with a larger id. When `kept` is sorted by id, as it is
 * after placements that allocate ids in order, the result is sorted by id too, so a shrink then
 * grow gives back the original critter order.
 */
function mergeById(kept: ReadonlyArray<Critter>, restored: ReadonlyArray<Critter>): Critter[] {
  const sorted = [...restored].sort((a, b) => a.id - b.id);
  const out: Critter[] = [];
  let i = 0;
  for (const critter of kept) {
    while (i < sorted.length && sorted[i]!.id < critter.id) out.push(sorted[i++]!);
    out.push(critter);
  }
  while (i < sorted.length) out.push(sorted[i++]!);
  return out;
}

/**
 * Compute the result of resizing `state`'s Altar to `w` x `h`, merging with `stash`
 * (design.md §2, Requirements 7.2–7.5).
 *
 * `w` and `h` go through `clampGridSize`. Cells of the new grid come from, in priority order:
 *   1. the current Active_Field cell at (x, y) when it is non-empty (a colour, special or portal);
 *   2. otherwise the Stash cell at (x, y) that now fits;
 *   3. otherwise an empty cell.
 * A Stash cell shadowed by a non-empty Active_Field cell is dropped: the Active_Field is the
 * newer truth for that coordinate. A cell that `withCell` rejects for the new size (for example a
 * portal whose pair is still outside) stays in the Stash at its original coordinates.
 *
 * Critters inside the new size are kept in their order; current critters outside go to the
 * Stash. Stashed critters that now fit are restored at their original cells while the count is
 * below MAX_CRITTERS; the extras stay in the Stash. A stashed critter whose id is already used by
 * an Active_Field critter is dropped (the Active_Field wins); one whose id is not below
 * `nextCritterId` is never restored and stays in the Stash.
 *
 * Stash merge: keyed by (x, y) for cells and by id for critters. When a coordinate or id appears
 * both in the incoming Stash and in what this shrink pushes out, the pushed-out value wins.
 *
 * `version`, `scaleId`, `tempo`, `seed` and `nextCritterId` are carried over unchanged. Pure:
 * `state` and `stash` are only read, and the Stash is never cleared here.
 */
export function resizeGrid(
  state: State,
  stash: Stash,
  w: number,
  h: number,
): { readonly state: State; readonly stash: Stash } {
  const width = clampGridSize(w);
  const height = clampGridSize(h);
  const inside = (x: number, y: number): boolean =>
    Number.isInteger(x) && Number.isInteger(y) && x >= 0 && x < width && y >= 0 && y < height;

  // ---- Cells ----
  const { grid: oldGrid } = state;
  const activeCells = new Map<string, StashedCell>();
  const pushedOutCells = new Map<string, StashedCell>();
  for (let y = 0; y < oldGrid.height; y++) {
    for (let x = 0; x < oldGrid.width; x++) {
      const cell = oldGrid.cells[y * oldGrid.width + x]!;
      if (!isNonEmptyCell(cell)) continue;
      const entry: StashedCell = { x, y, cell };
      (inside(x, y) ? activeCells : pushedOutCells).set(cellKey(x, y), entry);
    }
  }

  // Candidates per coordinate: Active_Field first, then the Stash where nothing active is there.
  const candidates = new Map<string, StashedCell>(activeCells);
  const nextStashCells = new Map<string, StashedCell>();
  for (const entry of stash.cells) {
    const key = cellKey(entry.x, entry.y);
    if (pushedOutCells.has(key)) continue; // the just-pushed-out value wins
    if (activeCells.has(key)) continue; // shadowed by a non-empty Active_Field cell
    if (inside(entry.x, entry.y) && !candidates.has(key)) {
      candidates.set(key, entry);
    } else if (!inside(entry.x, entry.y)) {
      nextStashCells.set(key, entry);
    }
  }
  for (const [key, entry] of pushedOutCells) nextStashCells.set(key, entry);

  let grid = createInitialState({ width, height }).grid;
  for (const [key, entry] of candidates) {
    try {
      grid = withCell(grid, entry.x, entry.y, entry.cell);
    } catch {
      // Not valid at this size (e.g. a portal pair still outside): keep it for a later grow.
      nextStashCells.set(key, entry);
    }
  }

  // ---- Critters ----
  const kept: Critter[] = [];
  const pushedOutCritters = new Map<number, Critter>();
  for (const critter of state.critters) {
    if (inside(critter.position.x, critter.position.y)) kept.push(critter);
    else pushedOutCritters.set(critter.id, critter);
  }

  const usedIds = new Set(kept.map((c) => c.id));
  const restored: Critter[] = [];
  const nextStashCritters = new Map<number, Critter>();
  for (const critter of stash.critters) {
    if (pushedOutCritters.has(critter.id) || usedIds.has(critter.id)) continue;
    const fits = inside(critter.position.x, critter.position.y) && critter.id < state.nextCritterId;
    if (fits && kept.length + restored.length < MAX_CRITTERS) {
      restored.push(critter);
      usedIds.add(critter.id);
    } else {
      nextStashCritters.set(critter.id, critter);
    }
  }
  for (const [id, critter] of pushedOutCritters) nextStashCritters.set(id, critter);

  const nextState: State = {
    version: state.version,
    grid,
    critters: mergeById(kept, restored),
    scaleId: state.scaleId,
    tempo: state.tempo,
    seed: state.seed,
    nextCritterId: state.nextCritterId,
  };
  const nextStash: Stash =
    nextStashCells.size === 0 && nextStashCritters.size === 0
      ? EMPTY_STASH
      : {
          cells: [...nextStashCells.values()].sort(compareStashedCells),
          critters: [...nextStashCritters.values()].sort((a, b) => a.id - b.id),
        };
  return { state: nextState, stash: nextStash };
}
