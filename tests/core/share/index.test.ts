// Checks the public API of src/core/share/index.ts. The type-level blocks are enforced by tsc in
// `npm run build`, because tsconfig.json includes tests/. In Vitest they only need to run and pass.
// Task 8.1 extends the runtime block with the exact export list once encodeState and decodeState
// exist.

import { describe, expect, expectTypeOf, it } from 'vitest';
import type { State } from '../../../src/core/model/index';
import * as shareIndex from '../../../src/core/share/index';
import type { DecodeError, DecodeResult } from '../../../src/core/share/index';

type DecodeSuccess = Extract<DecodeResult, { ok: true }>;
type DecodeFailureResult = Extract<DecodeResult, { ok: false }>;

/** Runtime constants of Requirement 1.3. A name that index.ts does not export is a tsc error. */
const CONSTANT_EXPORTS: readonly (keyof typeof shareIndex)[] = [
  'SHARE_MAX_INPUT_LENGTH',
  'SHARE_MAX_DECODED_BYTES',
];

/** Never called. Checking `ok` must narrow the union to the branch that has the matching field. */
function narrowsOnOk(result: DecodeResult): void {
  if (result.ok) {
    expectTypeOf(result).toEqualTypeOf<DecodeSuccess>();
    expectTypeOf(result.state).toEqualTypeOf<State>();
  } else {
    expectTypeOf(result).toEqualTypeOf<DecodeFailureResult>();
    expectTypeOf(result.reason).toEqualTypeOf<DecodeError>();
  }
}

/**
 * Never called, so nothing is mutated at runtime. Every statement must fail to compile:
 * an unused `@ts-expect-error` directive is itself a tsc error.
 */
function readonlyViolations(
  success: DecodeSuccess,
  failure: DecodeFailureResult,
  state: State,
): void {
  // @ts-expect-error DecodeResult success branch: ok is readonly
  success.ok = true;
  // @ts-expect-error DecodeResult success branch: state is readonly
  success.state = state;
  // @ts-expect-error DecodeResult failure branch: ok is readonly
  failure.ok = false;
  // @ts-expect-error DecodeResult failure branch: reason is readonly
  failure.reason = 'empty';
}

describe('src/core/share/index.ts runtime exports', () => {
  it('exports SHARE_MAX_INPUT_LENGTH and SHARE_MAX_DECODED_BYTES as numbers', () => {
    for (const name of CONSTANT_EXPORTS) {
      expect(Object.keys(shareIndex), name).toContain(name);
      expect(typeof shareIndex[name], name).toBe('number');
    }
    expectTypeOf(shareIndex.SHARE_MAX_INPUT_LENGTH).toBeNumber();
    expectTypeOf(shareIndex.SHARE_MAX_DECODED_BYTES).toBeNumber();
  });
});

describe('DecodeError', () => {
  it('is exactly the eight reason codes', () => {
    expectTypeOf<DecodeError>().toEqualTypeOf<
      | 'empty'
      | 'too_long'
      | 'bad_prefix'
      | 'unsupported_version'
      | 'malformed_payload'
      | 'too_large'
      | 'invalid_state'
      | 'not_a_string'
    >();
  });
});

describe('DecodeResult', () => {
  it('is exactly the two readonly branches, discriminated on ok', () => {
    expectTypeOf<DecodeResult>().toEqualTypeOf<
      | { readonly ok: true; readonly state: State }
      | { readonly ok: false; readonly reason: DecodeError }
    >();
    expectTypeOf<DecodeResult['ok']>().toEqualTypeOf<boolean>();
    expectTypeOf(narrowsOnOk).toBeFunction();
  });

  it('has state and no reason on the ok: true branch', () => {
    expectTypeOf<DecodeSuccess>().toEqualTypeOf<{ readonly ok: true; readonly state: State }>();
    expectTypeOf<DecodeSuccess>().toHaveProperty('ok').toEqualTypeOf<true>();
    expectTypeOf<DecodeSuccess>().toHaveProperty('state').toEqualTypeOf<State>();
    expectTypeOf<DecodeSuccess>().not.toHaveProperty('reason');
  });

  it('has reason and no state on the ok: false branch', () => {
    expectTypeOf<DecodeFailureResult>().toEqualTypeOf<{
      readonly ok: false;
      readonly reason: DecodeError;
    }>();
    expectTypeOf<DecodeFailureResult>().toHaveProperty('ok').toEqualTypeOf<false>();
    expectTypeOf<DecodeFailureResult>().toHaveProperty('reason').toEqualTypeOf<DecodeError>();
    expectTypeOf<DecodeFailureResult>().not.toHaveProperty('state');
  });

  it('rejects writes to every readonly field (checked by tsc)', () => {
    expectTypeOf(readonlyViolations).toBeFunction();
  });
});
