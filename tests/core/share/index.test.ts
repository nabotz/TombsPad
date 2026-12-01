// Locks the public API of src/core/share/index.ts (Requirement 1): its exact runtime export
// names, their identity with the source modules, the internal names it keeps out, the signatures
// and synchronous results of encodeState and decodeState, and the shape of DecodeError and
// DecodeResult. The type-level blocks are enforced by tsc in `npm run build`, because
// tsconfig.json includes tests/. In Vitest they only need to run and pass. Type exports do not
// exist at runtime, so they are checked by name only; an extra type export would go unnoticed.

import { describe, expect, expectTypeOf, it } from 'vitest';
import { createInitialState } from '../../../src/core/model/index';
import type { State } from '../../../src/core/model/index';
import * as base64urlModule from '../../../src/core/share/base64url';
import * as byteReaderModule from '../../../src/core/share/byteReader';
import * as byteWriterModule from '../../../src/core/share/byteWriter';
import * as decodeModule from '../../../src/core/share/decode';
import * as encodeModule from '../../../src/core/share/encode';
import * as failureModule from '../../../src/core/share/failure';
import * as formatModule from '../../../src/core/share/format';
import * as shareIndex from '../../../src/core/share/index';
import type { DecodeError, DecodeResult } from '../../../src/core/share/index';
import * as limitsModule from '../../../src/core/share/limits';
import type * as typesModule from '../../../src/core/share/types';
import * as varintModule from '../../../src/core/share/varint';

type DecodeSuccess = Extract<DecodeResult, { ok: true }>;
type DecodeFailureResult = Extract<DecodeResult, { ok: false }>;

type ShareExportName = keyof typeof shareIndex;

/** Runtime constants of Requirement 1.3. A name that index.ts does not export is a tsc error. */
const CONSTANT_EXPORTS: readonly (keyof typeof shareIndex)[] = [
  'SHARE_MAX_INPUT_LENGTH',
  'SHARE_MAX_DECODED_BYTES',
];

interface ExportPair {
  readonly name: string;
  readonly fromIndex: unknown;
  readonly fromSource: unknown;
}

/**
 * Pairs each named export of index.ts with the export of the same name in `source`. A name that
 * either module lacks is a tsc error, so the list can only name real public exports.
 */
function exportPairs<M extends object, K extends keyof M & ShareExportName>(
  source: M,
  names: readonly K[],
): ExportPair[] {
  return names.map((name) => ({ name, fromIndex: shareIndex[name], fromSource: source[name] }));
}

/** The functions of Requirement 1.1, each paired with the module that defines it. */
const FUNCTION_EXPORTS: readonly ExportPair[] = [
  ...exportPairs(encodeModule, ['encodeState']),
  ...exportPairs(decodeModule, ['decodeState']),
];

// CONSTANT_EXPORTS and FUNCTION_EXPORTS together are the locked runtime API of index.ts. Adding
// or removing a public export means editing them.

interface InternalExport {
  readonly name: string;
  readonly value: unknown;
}

/** The exports of `source` named in `names`. A name that `source` lacks is a tsc error. */
function internalExports<M extends object, K extends keyof M & string>(
  source: M,
  names: readonly K[],
): InternalExport[] {
  return names.map((name) => ({ name, value: source[name] }));
}

/**
 * Exports of the internal modules that index.ts must keep out: the failure carrier, the version
 * prefix and alphabet, and the byte tools behind encodeState and decodeState.
 */
const INTERNAL_EXPORTS: readonly InternalExport[] = [
  ...internalExports(failureModule, ['DecodeFailure', 'fail']),
  ...internalExports(limitsModule, [
    'VERSION_PREFIX',
    'VERSION_PREFIX_PATTERN',
    'BASE64URL_ALPHABET',
  ]),
  ...internalExports(base64urlModule, ['bytesToBase64url', 'base64urlToBytes']),
  ...internalExports(varintModule, ['encodeVarint', 'decodeVarint']),
  ...internalExports(byteWriterModule, ['ByteWriter']),
  ...internalExports(byteReaderModule, ['ByteReader']),
  ...internalExports(formatModule, ['encodePayload', 'decodePayload']),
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

  it('exports exactly the two constants and the two functions, with nothing extra', () => {
    const expected = [...CONSTANT_EXPORTS, ...FUNCTION_EXPORTS.map(({ name }) => name)].sort();
    expect(Object.keys(shareIndex).sort()).toEqual(expected);
  });

  it('re-exports encodeState and decodeState unchanged from encode.ts and decode.ts', () => {
    for (const { name, fromIndex, fromSource } of FUNCTION_EXPORTS) {
      expect(typeof fromIndex, name).toBe('function');
      expect(fromIndex, name).toBe(fromSource);
    }
  });

  it('does not export DecodeFailure, fail, the prefix, the alphabet, or the byte tools', () => {
    for (const { name, value } of INTERNAL_EXPORTS) {
      expect(value, name).toBeDefined();
      expect(Object.keys(shareIndex), name).not.toContain(name);
      expect(name in shareIndex, name).toBe(false);
    }
  });
});

describe('encodeState and decodeState types', () => {
  it('are (state: State) => string and (input: unknown) => DecodeResult, not Promises', () => {
    expectTypeOf(shareIndex.encodeState).toEqualTypeOf<(state: State) => string>();
    expectTypeOf(shareIndex.decodeState).toEqualTypeOf<(input: unknown) => DecodeResult>();
    expectTypeOf(shareIndex.encodeState).returns.not.toExtend<PromiseLike<unknown>>();
    expectTypeOf(shareIndex.decodeState).returns.not.toExtend<PromiseLike<unknown>>();
  });

  it('re-export DecodeError and DecodeResult unchanged from types.ts', () => {
    expectTypeOf<DecodeError>().toEqualTypeOf<typesModule.DecodeError>();
    expectTypeOf<DecodeResult>().toEqualTypeOf<typesModule.DecodeResult>();
  });
});

describe('encodeState and decodeState results (Requirement 1.5)', () => {
  it("decodeState('') returns a plain failure result, not a Promise", () => {
    const result = shareIndex.decodeState('');
    const then: unknown = Reflect.get(result, 'then');
    expect(result).not.toBeInstanceOf(Promise);
    expect(typeof then).not.toBe('function');
    expect(result.ok).toBe(false);
    expect(result).toStrictEqual({ ok: false, reason: 'empty' });
  });

  it('encodeState returns a string for a small State, which decodes back synchronously', () => {
    const state = createInitialState({ width: 2, height: 2 });
    const shareString: unknown = shareIndex.encodeState(state);
    expect(typeof shareString).toBe('string');
    expect(shareIndex.decodeState(shareString)).toStrictEqual({ ok: true, state });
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
