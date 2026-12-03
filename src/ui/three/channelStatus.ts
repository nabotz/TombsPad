/**
 * Channel status text for HUD_3D. Pure: no DOM, no Three.js.
 *
 * Mirrors the `state` mapping in `syncChannelUI` of `src/ui/dawMixer.ts` so the 3D HUD and the
 * DOM mixer always show the same text: muted wins over solo, solo wins over another channel's
 * solo, and a channel with none of these shows nothing.
 */

/** Status text shown on a channel's tombstone. */
export type ChannelStatus = 'Muted' | 'Solo' | 'Other channel soloed' | '';

/**
 * Status text from a channel's muted/solo flags and whether any channel is soloed.
 * muted -> 'Muted', else solo -> 'Solo', else anySolo -> 'Other channel soloed', else ''.
 */
export function statusText(muted: boolean, solo: boolean, anySolo: boolean): ChannelStatus {
  if (muted) return 'Muted';
  if (solo) return 'Solo';
  if (anySolo) return 'Other channel soloed';
  return '';
}
