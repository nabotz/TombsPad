// Builds the share link for the current creation from the page URL and the State.
// Pure: no DOM, no location access. The caller passes `location.href`.

import type { State } from '../core/model/index.js';
import { encodeState } from '../core/share/index.js';

/**
 * Returns `baseUrl` without its hash (everything from the first '#' on), followed by '#' and
 * `encodeState(state)`. Any query string in `baseUrl` is kept as is. The hash part of the result
 * round-trips through `resolveInitialState`, which strips the leading '#'.
 *
 * @throws {RangeError} When `state` is not a valid State. The error comes from `encodeState` and
 *   is not caught here.
 */
export function buildShareUrl(baseUrl: string, state: State): string {
  const hashIndex = baseUrl.indexOf('#');
  const base = hashIndex === -1 ? baseUrl : baseUrl.slice(0, hashIndex);
  return base + '#' + encodeState(state);
}
