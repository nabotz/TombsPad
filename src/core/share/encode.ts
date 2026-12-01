// Public encode API: State to share string (see "API publik" in .kiro/specs/sharing/design.md).

import { isValidState } from '../model/index';
import type { State } from '../model/index';
import { bytesToBase64url } from './base64url';
import { encodePayload } from './format';
import { VERSION_PREFIX } from './limits';

/**
 * Encodes a valid State as a share string: VERSION_PREFIX ('v1.') followed by the base64url
 * form of the v1 binary payload. Every character is in [A-Za-z0-9_-] or the prefix, so the
 * string can go in a URL hash without percent-encoding.
 *
 * Throws RangeError, without returning a string, when `state` is not a valid State. JavaScript
 * callers can pass any value; isValidState handles any input without throwing. A State whose
 * `version` is not FORMAT_VERSION is invalid per isValidState, so it takes the same path.
 *
 * Synchronous and pure: reads `state` and builds new values only, so `state` is never changed.
 */
export function encodeState(state: State): string {
  if (!isValidState(state)) {
    // Fixed message: stringifying the argument could itself throw (for example a symbol).
    throw new RangeError('encodeState: state is not a valid State');
  }
  return VERSION_PREFIX + bytesToBase64url(encodePayload(state));
}
