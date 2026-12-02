// Picks the starting State of the app from the URL hash (a share link) or a new creation.
// Pure: no DOM, no location access. The caller passes `location.hash`.

import { createInitialState } from '../core/model/index.js';
import type { State } from '../core/model/index.js';
import { decodeState } from '../core/share/index.js';

/** Canvas.ts draws a fixed 16x16 grid, so a share link with any other size cannot be shown. */
const CANVAS_GRID_SIZE = 16;

export interface InitialState {
  readonly state: State;
  /** 'link' when the state was decoded from the hash, 'new' for a fresh creation. */
  readonly source: 'link' | 'new';
  /** Why the hash was not used. Set only when source is 'new'. */
  readonly reason?: string;
}

/**
 * Decode `hash` (with or without the leading '#') into the starting State.
 * Falls back to `createInitialState()` with a reason when decoding fails (including an empty
 * hash, reason 'empty') or when the decoded grid is not 16x16.
 */
export function resolveInitialState(hash: string): InitialState {
  const decoded = decodeState(hash);
  if (!decoded.ok) {
    return { state: createInitialState(), source: 'new', reason: decoded.reason };
  }
  const { width, height } = decoded.state.grid;
  if (width !== CANVAS_GRID_SIZE || height !== CANVAS_GRID_SIZE) {
    return {
      state: createInitialState(),
      source: 'new',
      reason: `grid is ${width}x${height}, expected ${CANVAS_GRID_SIZE}x${CANVAS_GRID_SIZE}`,
    };
  }
  return { state: decoded.state, source: 'link' };
}
