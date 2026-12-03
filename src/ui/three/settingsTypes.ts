/**
 * Channel-settings change types for HUD_3D. Pure: types only, no DOM, no Three.js.
 *
 * Mirrors the `onChannelSettingsChange` contract agreed with sendori (PR #33). Temporary: once
 * the subscription lands in `src/audio/` (H2), task 13.1 replaces this file with a type-only
 * import from there.
 */

import type { ChannelSettings } from '../../audio/presets.js';
import type { CritterType } from '../../core/model/index.js';

/** One notification from `onChannelSettingsChange`. */
export type ChannelSettingsChange =
  | { readonly kind: 'channel'; readonly type: CritterType; readonly settings: ChannelSettings }
  | { readonly kind: 'master'; readonly volume: number }
  | { readonly kind: 'all' };

/** Stops a subscription. */
export type Unsubscribe = () => void;
