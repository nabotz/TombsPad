// Property test for settingsCoalesce.ts (three-hud-mixer design.md "Correctness Properties").

import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { ChannelSettings } from '../../../src/audio/presets.js';
import type { CritterType } from '../../../src/core/model/index.js';
import { coalesce, type Coalesced } from '../../../src/ui/three/settingsCoalesce.js';
import type { ChannelSettingsChange } from '../../../src/ui/three/settingsTypes.js';

/** Iterations per property; the spec asks for at least 100. */
const NUM_RUNS = 300;

const CHANNEL_ORDER: readonly CritterType[] = ['ghost', 'pumpkin', 'bat', 'spider'];

const critterTypeArb: fc.Arbitrary<CritterType> = fc.constantFrom(...CHANNEL_ORDER);

/** A valid-shaped ChannelSettings; coalesce must ignore its content. */
const settingsArb: fc.Arbitrary<ChannelSettings> = fc.record({
  presetId: fc.string({ maxLength: 12 }),
  volume: fc.double({ min: 0, max: 1, noNaN: true }),
  muted: fc.boolean(),
  solo: fc.boolean(),
  octave: fc.integer({ min: -2, max: 2 }),
  pan: fc.double({ min: -1, max: 1, noNaN: true }),
  reverbSend: fc.double({ min: 0, max: 1, noNaN: true }),
});

const changeArb: fc.Arbitrary<ChannelSettingsChange> = fc.oneof(
  {
    weight: 4,
    arbitrary: fc.record({
      kind: fc.constant('channel' as const),
      type: critterTypeArb,
      settings: settingsArb,
    }),
  },
  {
    weight: 1,
    arbitrary: fc.record({
      kind: fc.constant('master' as const),
      volume: fc.double({ min: 0, max: 1, noNaN: true }),
    }),
  },
  { weight: 1, arbitrary: fc.constant({ kind: 'all' as const }) },
);

/** Batches of any size up to a busy frame, the empty batch included. */
const batchArb: fc.Arbitrary<ChannelSettingsChange[]> = fc.array(changeArb, { maxLength: 40 });

/** A batch together with a permutation of the same changes. */
const batchAndShuffleArb = batchArb.chain((batch) =>
  fc
    .shuffledSubarray(batch, { minLength: batch.length, maxLength: batch.length })
    .map((shuffled) => ({ batch, shuffled })),
);

/** Reference fold: the expected work for one re-render, computed independently of `coalesce`. */
function expected(batch: readonly ChannelSettingsChange[]): Coalesced {
  const types = new Set<CritterType>();
  for (const c of batch) if (c.kind === 'channel') types.add(c.type);
  return {
    channels: new Set(CHANNEL_ORDER.filter((t) => types.has(t))),
    master: batch.some((c) => c.kind === 'master'),
    fullReread: batch.some((c) => c.kind === 'all'),
  };
}

describe('settingsCoalesce properties', () => {
  // Feature: three-hud-mixer, Property 8: Change coalescing and full re-read
  // **Validates: Requirements 18.14, 18.15**
  it('Feature: three-hud-mixer, Property 8: Change coalescing and full re-read', () => {
    fc.assert(
      fc.property(batchAndShuffleArb, ({ batch, shuffled }) => {
        const result = coalesce(batch);
        const want = expected(batch);

        // One re-render per frame: the whole batch folds into a single Coalesced value.
        expect(Array.isArray(result)).toBe(false);
        expect(Object.keys(result).sort()).toEqual(['channels', 'fullReread', 'master']);

        // fullReread iff a kind:'all'; master iff a kind:'master'; channels = union of channel types.
        expect(result.fullReread).toBe(want.fullReread);
        expect(result.master).toBe(want.master);
        expect(result.channels).toEqual(want.channels);
        expect([...result.channels]).toEqual([...want.channels]);

        // Idempotent: folding the batch twice equals folding it once.
        expect(coalesce([...batch, ...batch])).toEqual(result);

        // Order independent: any permutation of the batch folds to the same result.
        const reordered = coalesce(shuffled);
        expect(reordered).toEqual(result);
        expect([...reordered.channels]).toEqual([...result.channels]);
      }),
      { numRuns: NUM_RUNS },
    );
  });
});
