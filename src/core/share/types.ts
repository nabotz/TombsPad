// Public result types of the share module. Types only, no runtime code.

import type { State } from '../model/index';

/** Why decodeState rejected its input. */
export type DecodeError =
  | 'empty'
  | 'too_long'
  | 'bad_prefix'
  | 'unsupported_version'
  | 'malformed_payload'
  | 'too_large'
  | 'invalid_state'
  | 'not_a_string';

/** Result of decodeState, discriminated on `ok`. */
export type DecodeResult =
  | { readonly ok: true; readonly state: State }
  | { readonly ok: false; readonly reason: DecodeError };
