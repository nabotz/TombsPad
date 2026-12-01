// Internal failure carrier for decoding. Not exported from index.ts.
// decodeState catches DecodeFailure and turns it into { ok: false, reason }.

import type { DecodeError } from './types';

/** Thrown inside the decoder to stop processing. Deliberately not an Error subclass. */
export class DecodeFailure {
  constructor(readonly reason: DecodeError) {}
}

/** Throws a DecodeFailure with `reason`. */
export function fail(reason: DecodeError): never {
  throw new DecodeFailure(reason);
}
