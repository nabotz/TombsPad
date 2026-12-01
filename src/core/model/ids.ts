// Critter id allocation from the counter stored in State.

import type { CritterId, State } from './types';

/** Result of allocateCritterId: the new id and the State with the counter moved past it. */
export interface AllocateCritterIdResult {
  readonly id: CritterId;
  readonly state: State;
}

/**
 * Returns `state.nextCritterId` as the new id, plus a new State object whose nextCritterId is one
 * higher. Every other field is carried over as is, and the input State is never changed.
 *
 * Throws a RangeError naming nextCritterId when it is not an integer from 0 to
 * Number.MAX_SAFE_INTEGER - 1, so the counter never moves past the safe integer range.
 */
export function allocateCritterId(state: State): AllocateCritterIdResult {
  const id = state.nextCritterId;
  if (!Number.isInteger(id) || id < 0 || id > Number.MAX_SAFE_INTEGER - 1) {
    throw new RangeError(
      'allocateCritterId: nextCritterId must be an integer from 0 to Number.MAX_SAFE_INTEGER - 1',
    );
  }
  return { id, state: { ...state, nextCritterId: id + 1 } };
}
