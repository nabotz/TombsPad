// Picks the starting State of the app from the URL hash (a share link) or a new creation.
// Pure: no DOM, no location access. The caller passes `location.hash`.

import { createInitialState } from '../core/model/index.js';
import type { State } from '../core/model/index.js';
import { decodeState } from '../core/share/index.js';
import { GRID_SIZE_MAX, GRID_SIZE_MIN } from './gridResize.js';

export interface InitialState {
  readonly state: State;
  /** 'link' when the state was decoded from the hash, 'new' for a fresh creation. */
  readonly source: 'link' | 'new';
  /** Why the hash was not used. Set only when source is 'new'. */
  readonly reason?: string;
}

/** True when `side` is a Grid_Size the Altar can draw (GRID_SIZE_MIN..GRID_SIZE_MAX). */
function isSupportedSide(side: number): boolean {
  return side >= GRID_SIZE_MIN && side <= GRID_SIZE_MAX;
}

/**
 * Decode `hash` (with or without the leading '#') into the starting State.
 * A decoded grid whose width and height are both in GRID_SIZE_MIN..GRID_SIZE_MAX (8-32) is used
 * as is, with source 'link' (Requirement 9.2). Falls back to `createInitialState()` (16x16) with
 * a reason when decoding fails (including an empty hash, reason 'empty') or when either side is
 * outside that range; the reason names the size and the range (Requirement 9.3).
 */
export function resolveInitialState(hash: string): InitialState {
  const decoded = decodeState(hash);
  if (!decoded.ok) {
    return { state: createInitialState(), source: 'new', reason: decoded.reason };
  }
  const { width, height } = decoded.state.grid;
  if (!isSupportedSide(width) || !isSupportedSide(height)) {
    return {
      state: createInitialState(),
      source: 'new',
      reason: `grid is ${width}x${height}, outside the supported ${GRID_SIZE_MIN}-${GRID_SIZE_MAX} range`,
    };
  }
  return { state: decoded.state, source: 'link' };
}
