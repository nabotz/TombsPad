// Public decode API: share string to State (see "Aliran encode dan decode" and "Error Handling"
// in .kiro/specs/sharing/design.md). The input comes from a URL, so it is untrusted.

import { FORMAT_VERSION, isValidState } from '../model/index';
import { base64urlToBytes } from './base64url';
import { DecodeFailure } from './failure';
import { decodePayload } from './format';
import { SHARE_MAX_DECODED_BYTES, SHARE_MAX_INPUT_LENGTH, VERSION_PREFIX_PATTERN } from './limits';
import type { DecodeError, DecodeResult } from './types';

// Version digits accepted in the prefix. VERSION_PREFIX_PATTERN rejects leading zeros, so a
// string comparison is exact and never parses an arbitrarily long digit run as a number.
const SUPPORTED_VERSION = String(FORMAT_VERSION);

const HASH = 0x23; // '#'
const SPACE = 0x20;
const TAB = 0x09;
const CARRIAGE_RETURN = 0x0d;

/**
 * Decodes a share string into a valid State. Accepts the raw `location.hash`: at most one
 * leading '#' and ASCII whitespace at either end are ignored.
 *
 * Checks run in this order, and the first failing check gives the reason: 'not_a_string',
 * 'too_long' (raw length, before any scan), 'empty', 'bad_prefix', 'unsupported_version',
 * 'too_large' (byte length implied by the payload, before allocation), 'malformed_payload',
 * then 'invalid_state'. A State is returned only after isValidState accepts it.
 *
 * Synchronous, pure, and total: never throws, reads nothing but its argument and module
 * constants, and returns a new result object on every call.
 */
export function decodeState(input: unknown): DecodeResult {
  try {
    if (typeof input !== 'string') {
      return rejected('not_a_string');
    }
    if (input.length > SHARE_MAX_INPUT_LENGTH) {
      return rejected('too_long');
    }
    const text = normalize(input);
    if (text.length === 0) {
      return rejected('empty');
    }
    const prefix = VERSION_PREFIX_PATTERN.exec(text);
    if (prefix === null) {
      return rejected('bad_prefix');
    }
    if (prefix[1] !== SUPPORTED_VERSION) {
      return rejected('unsupported_version');
    }
    // base64urlToBytes fails with 'too_large' or 'malformed_payload'; decodePayload fails with
    // 'malformed_payload', including for an empty payload (zero bytes).
    const bytes = base64urlToBytes(text.slice(prefix[0].length), SHARE_MAX_DECODED_BYTES);
    const candidate = decodePayload(bytes);
    if (!isValidState(candidate)) {
      return rejected('invalid_state');
    }
    return { ok: true, state: candidate };
  } catch (error: unknown) {
    // DecodeFailure carries the reason. Anything else is unexpected and is reported as
    // 'malformed_payload' so that no error reaches the caller.
    return rejected(error instanceof DecodeFailure ? error.reason : 'malformed_payload');
  }
}

/** A new failure result with exactly the keys `ok` and `reason`. */
function rejected(reason: DecodeError): DecodeResult {
  return { ok: false, reason };
}

/**
 * Removes ASCII whitespace (space, \t, \n, \v, \f, \r) from both ends, then at most one
 * leading '#'. Unlike String.prototype.trim, non-ASCII whitespace such as U+00A0 is kept, so
 * it later fails as 'bad_prefix' or 'malformed_payload'. Plain index loops, no regex.
 */
function normalize(input: string): string {
  let start = 0;
  let end = input.length;
  while (start < end && isAsciiWhitespace(input.charCodeAt(start))) {
    start++;
  }
  while (end > start && isAsciiWhitespace(input.charCodeAt(end - 1))) {
    end--;
  }
  if (start < end && input.charCodeAt(start) === HASH) {
    start++;
  }
  return input.slice(start, end);
}

/** True for space and the control characters \t, \n, \v, \f, \r (0x09..0x0d). */
function isAsciiWhitespace(code: number): boolean {
  return code === SPACE || (code >= TAB && code <= CARRIAGE_RETURN);
}
