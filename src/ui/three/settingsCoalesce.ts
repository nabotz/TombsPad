/**
 * Folds a batch of channel-settings changes into the work for one HUD_3D re-render.
 * Pure: no DOM, no Three.js.
 *
 * Many notifications in one frame become a single re-render in the next animation frame
 * (Requirement 18.14). A `kind: 'all'` change forces a full re-read of every channel through
 * `getAllChannelSettings()` before that re-render (Requirement 18.15).
 */

import type { CritterType } from '../../core/model/index.js';
import type { ChannelSettingsChange } from './settingsTypes.js';

/** The work one re-render has to do. */
export interface Coalesced {
  /** Union of the `kind: 'channel'` types in the batch, in the fixed channel order. */
  readonly channels: ReadonlySet<CritterType>;
  /** True when the batch holds a `kind: 'master'` change. */
  readonly master: boolean;
  /** True when the batch holds a `kind: 'all'` change; the caller then re-reads every channel. */
  readonly fullReread: boolean;
}

/** Fixed channel order, so the result is the same whatever order the changes arrived in. */
const CHANNEL_ORDER: readonly CritterType[] = ['ghost', 'pumpkin', 'bat', 'spider'];

/** Fold a batch of changes. An empty batch gives no channels, no master and no full re-read. */
export function coalesce(changes: readonly ChannelSettingsChange[]): Coalesced {
  const seen = new Set<CritterType>();
  let master = false;
  let fullReread = false;
  for (const change of changes) {
    switch (change.kind) {
      case 'channel':
        seen.add(change.type);
        break;
      case 'master':
        master = true;
        break;
      case 'all':
        fullReread = true;
        break;
    }
  }
  const channels = new Set<CritterType>(CHANNEL_ORDER.filter((type) => seen.has(type)));
  return { channels, master, fullReread };
}
