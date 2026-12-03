// faderMap.ts — Level <-> fader handle offset for the HUD_3D Tombstone_View slot.
// Pure functions only: no DOM, no Three.js, no module-level state (Requirement 22.1).
//
// The slot axis runs from offset 0 (bottom, Level 0) to offset `travel` (top, Level 1)
// (Requirement 9.2). The mapping is linear and unrounded, so
// `handleToLevel(levelToHandle(p / 100, t), t)` equals `p / 100` within float error
// (a few ulps) and `Math.round(level * 100)` returns the original integer percent
// for every p in 0..100 and every finite t > 0 (Requirements 9.4, 9.5).
//
// Degenerate input is handled deterministically and never throws:
// - a non-finite `level` or `offset` (NaN, ±Infinity) is treated as the bottom (0),
//   so a bad value can never push a channel to full volume;
// - a non-finite `travel` or `travel <= 0` means the slot has no length:
//   `levelToHandle` returns 0 and `handleToLevel` returns 0.

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return value < 0 ? 0 : value > 1 ? 1 : value;
}

function hasLength(travel: number): boolean {
  return Number.isFinite(travel) && travel > 0;
}

/** Level in [0,1] -> handle offset along a slot of length `travel`; 0 at bottom, travel at top. */
export function levelToHandle(level: number, travel: number): number {
  if (!hasLength(travel)) return 0;
  return clamp01(level) * travel;
}

/** Inverse: handle offset -> Level in [0,1]. (Requirement 9.4) */
export function handleToLevel(offset: number, travel: number): number {
  if (!hasLength(travel)) return 0;
  if (!Number.isFinite(offset)) return 0;
  return clamp01(offset / travel);
}
