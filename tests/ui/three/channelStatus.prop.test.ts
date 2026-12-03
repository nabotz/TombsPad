// Property test for the HUD_3D channel status text (three-hud-mixer design.md, Property 5).
//
// The oracle is a copy of the status mapping in `syncChannelUI` and `refresh()` of
// `src/ui/dawMixer.ts` (state at line 180, text table at lines 183-188, anySolo at line 200).
// It is copied rather than imported because dawMixer.ts builds DOM and pulls in the AudioEngine;
// if that mapping changes, update this copy so the two HUDs stay in step.

import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { CritterType } from '../../../src/core/model/index.js';
import { statusText, type ChannelStatus } from '../../../src/ui/three/channelStatus.js';

/** Iterations per property; the spec asks for at least 100. */
const NUM_RUNS = 200;

/** Copied from `syncChannelUI` in src/ui/dawMixer.ts (lines 180, 183-188). */
function referenceStatus(muted: boolean, solo: boolean, anySolo: boolean): ChannelStatus {
  const state = muted ? 'muted' : solo ? 'solo' : anySolo ? 'suppressed' : 'ready';
  return {
    muted: 'Muted',
    solo: 'Solo',
    suppressed: 'Other channel soloed',
    ready: '',
  }[state] as ChannelStatus;
}

/** Channel order of `CHANNELS` in src/ui/dawMixer.ts. */
const CHANNEL_TYPES: readonly CritterType[] = ['ghost', 'pumpkin', 'bat', 'spider'];

/** A whole mixer snapshot: random muted/solo for each of the four channels. */
const mixerArb = fc.tuple(
  ...CHANNEL_TYPES.map((type) =>
    fc.record({ type: fc.constant(type), muted: fc.boolean(), solo: fc.boolean() }),
  ),
);

describe('channelStatus properties', () => {
  // Feature: three-hud-mixer, Property 5: Status text matches the DOM mixer mapping
  // **Validates: Requirements 22.2, 22.3, 22.4, 12.6, 12.7, 12.8, 12.9, 18.4**
  it('Feature: three-hud-mixer, Property 5: Status text matches the DOM mixer mapping', () => {
    fc.assert(
      fc.property(fc.boolean(), fc.boolean(), fc.boolean(), (muted, solo, anySolo) => {
        const text = statusText(muted, solo, anySolo);
        expect(text).toBe(referenceStatus(muted, solo, anySolo));
        if (muted) expect(text).toBe('Muted');
      }),
      { numRuns: NUM_RUNS },
    );
  });

  // Feature: three-hud-mixer, Property 5: Status text matches the DOM mixer mapping (mixer snapshot)
  // **Validates: Requirements 22.2, 22.3, 22.4, 12.6, 12.7, 12.8, 12.9, 18.4**
  it('Feature: three-hud-mixer, Property 5: Status text matches the DOM mixer mapping (whole mixer)', () => {
    fc.assert(
      fc.property(mixerArb, (channels) => {
        // Same rule as `refresh()` in dawMixer.ts (line 200): any channel soloed.
        const anySolo = channels.some((ch) => ch.solo);
        for (const ch of channels) {
          const text = statusText(ch.muted, ch.solo, anySolo);
          expect(text).toBe(referenceStatus(ch.muted, ch.solo, anySolo));
          if (ch.muted) expect(text).toBe('Muted');
        }
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it('every muted/solo/anySolo combination matches, and Mute+Solo shows Muted', () => {
    for (const muted of [false, true]) {
      for (const solo of [false, true]) {
        for (const anySolo of [false, true]) {
          expect(statusText(muted, solo, anySolo)).toBe(referenceStatus(muted, solo, anySolo));
        }
      }
    }
    expect(statusText(true, true, true)).toBe('Muted');
  });
});
