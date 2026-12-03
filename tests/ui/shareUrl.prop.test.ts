// Property test for the share round trip (design.md "Correctness Properties", Property 5): the
// hash of a link from buildShareUrl reopens, through resolveInitialState, to the same State.

import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { encodeState } from '../../src/core/share/index.js';
import { resolveInitialState } from '../../src/ui/initialState.js';
import { buildShareUrl } from '../../src/ui/shareUrl.js';
import { stateArb } from '../core/model/arbitraries.js';

/** Canvas.ts draws a 16x16 grid, so only 16x16 share links open as 'link'. */
const GRID_SIZE = 16;

/** Where the app is served from: GitHub Pages, the Vite dev server, and `vite preview`. */
const ORIGINS = [
  'https://nabotz.github.io',
  'http://localhost:5173',
  'http://127.0.0.1:4173',
] as const;

/** Paths as they appear in `location.href`, which always has at least '/'. */
const PATHS = ['/', '/TombsPad/', '/TombsPad/index.html'] as const;

/** Characters of a query key or value. None of them is '#', so a query never starts a hash. */
const QUERY_CHARS = [...'abcdefghijklmnopqrstuvwxyz0123456789-_.'];

/** A base URL for buildShareUrl and the parts the property checks against. */
interface BaseUrl {
  /** The whole URL passed to buildShareUrl, old hash included. */
  readonly href: string;
  /** `href` without its hash: the share link must start with exactly this. */
  readonly withoutHash: string;
  readonly hasQuery: boolean;
  readonly hasOldHash: boolean;
}

/** '?' and one to three `key=value` pairs joined with '&'. */
function queryArb(): fc.Arbitrary<string> {
  const word = fc.string({ unit: fc.constantFrom(...QUERY_CHARS), minLength: 1, maxLength: 8 });
  return fc
    .array(fc.tuple(word, word), { minLength: 1, maxLength: 3 })
    .map((pairs) => `?${pairs.map(([key, value]) => `${key}=${value}`).join('&')}`);
}

/**
 * A hash already in the address bar: a lone '#', '#garbage', any string after '#' (it may hold
 * more '#'), or an older share link, as after opening a link and pressing Share again.
 */
function oldHashArb(): fc.Arbitrary<string> {
  return fc.oneof(
    fc.constantFrom('#', '#garbage'),
    fc.string().map((text) => `#${text}`),
    stateArb({ width: GRID_SIZE, height: GRID_SIZE }).map((s) => `#${encodeState(s)}`),
  );
}

/**
 * Origin, path, an optional query, and an optional old hash, the last two each in about half
 * of the draws. The part before the first '#' is built only from origin, path, and query, so it
 * never contains '#' and the hash of the share link starts at its first '#'.
 */
function baseUrlArb(): fc.Arbitrary<BaseUrl> {
  return fc
    .tuple(
      fc.constantFrom(...ORIGINS),
      fc.constantFrom(...PATHS),
      fc.option(queryArb(), { nil: null, freq: 2 }),
      fc.option(oldHashArb(), { nil: null, freq: 2 }),
    )
    .map(([origin, path, query, oldHash]): BaseUrl => {
      const withoutHash = `${origin}${path}${query ?? ''}`;
      return {
        href: `${withoutHash}${oldHash ?? ''}`,
        withoutHash,
        hasQuery: query !== null,
        hasOldHash: oldHash !== null,
      };
    });
}

describe('buildShareUrl properties', () => {
  // Feature: ui-onboarding, Property 5: Share link round-trips to an equal state
  // **Validates: Requirements 8.1, 5.2**
  it('Feature: ui-onboarding, Property 5: Share link round-trips to an equal state', () => {
    let runsWithQuery = 0;
    let runsWithOldHash = 0;

    fc.assert(
      fc.property(
        baseUrlArb(),
        stateArb({ width: GRID_SIZE, height: GRID_SIZE }),
        (base, state) => {
          const url = buildShareUrl(base.href, state);
          const hashIndex = url.indexOf('#');

          // Requirement 5.2: the page URL without its old hash comes first, query kept.
          expect(url.slice(0, hashIndex)).toBe(base.withoutHash);

          // Requirement 8.1: the hash, as the share button writes it, reopens the same State.
          const result = resolveInitialState(url.slice(hashIndex));
          expect(result.source).toBe('link');
          expect(result.state).toEqual(state);

          if (base.hasQuery) {
            runsWithQuery += 1;
          }
          if (base.hasOldHash) {
            runsWithOldHash += 1;
          }
        },
      ),
      { numRuns: 200 },
    );

    // The query-string and old-hash cases both came up, so stripping the hash was checked.
    expect(runsWithQuery).toBeGreaterThan(0);
    expect(runsWithOldHash).toBeGreaterThan(0);
  });
});
