// railGesture.ts — pure gesture rules for the mobile Rail of the HUD_3D mixer.
// Pure functions only: no DOM, no Three.js, no module-level state (Requirement 22.1).
//
// Covers the "Mobile gestures" row of the design's DOM overlay layout table:
// - a vertical drag that starts on a fader changes Level and never scrolls the Rail (15.7);
// - a horizontal swipe that starts in the gap between tombstones moves to the neighbour (15.8);
// - a vertical drag anywhere else scrolls the page (15.9);
// - after a channel change, focus stays on the same control position (15.5, 15.6).
//
// Control id format: `${channel}.${slot}`, built from a MeshAnchor's `channel` and
// `control` fields (design.md, Data Models), e.g. `pumpkin.volume`. Anchors with
// `channel: null` (transport, tool picker) use the bare `control` string and are not
// per-channel, so `focusSlotAfterSwitch` returns null for them.

import type { CritterType } from '../../core/model/index.js';

/** Where the pointer went down. */
export type GestureStart = 'fader' | 'gap' | 'control' | 'other';

export type GestureKind = 'fader-level' | 'rail-swipe' | 'page-scroll' | 'none';

export type RailDirection = 'prev' | 'next';

/** Movement (CSS px) on the dominant axis below which no gesture is recognised. */
export const GESTURE_SLOP_PX = 8;

/** Rail order, left to right. */
export const RAIL_CHANNELS: readonly CritterType[] = ['ghost', 'pumpkin', 'bat', 'spider'];

/**
 * Classify a pointer gesture from where it started and its movement so far (CSS px).
 * The dominant axis decides the direction; a tie counts as vertical, so the fader and
 * the page keep ambiguous drags. Non-finite movement or movement under the slop is 'none'.
 */
export function classifyGesture(start: GestureStart, dx: number, dy: number): GestureKind {
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) return 'none';
  const ax = Math.abs(dx);
  const ay = Math.abs(dy);
  if (Math.max(ax, ay) < GESTURE_SLOP_PX) return 'none';
  const vertical = ay >= ax;

  switch (start) {
    case 'fader':
      // The fader owns every gesture that starts on it; horizontal does nothing.
      return vertical ? 'fader-level' : 'none';
    case 'gap':
      return vertical ? 'page-scroll' : 'rail-swipe';
    case 'control':
    case 'other':
      return vertical ? 'page-scroll' : 'none';
    default:
      return 'none';
  }
}

/** Direction a horizontal Rail swipe moves: swiping left (dx < 0) shows the next channel. */
export function swipeDirection(dx: number): RailDirection {
  return dx < 0 ? 'next' : 'prev';
}

/** Neighbour channel in Rail order; stops at the ends (Ghost has no prev, Spider no next). */
export function neighbourChannel(current: CritterType, direction: RailDirection): CritterType {
  const index = RAIL_CHANNELS.indexOf(current);
  if (index < 0) return current;
  const next = direction === 'next' ? index + 1 : index - 1;
  return RAIL_CHANNELS[next] ?? current;
}

/**
 * Slot of a per-channel control id, so the caller can focus `${newChannel}.${slot}`
 * after a channel change: `pumpkin.volume` -> `volume`. Returns null when the id has no
 * known channel prefix or an empty slot (a channel-less control keeps its focus as is).
 */
export function focusSlotAfterSwitch(controlId: string): string | null {
  const dot = controlId.indexOf('.');
  if (dot < 0) return null;
  const channel = controlId.slice(0, dot);
  const slot = controlId.slice(dot + 1);
  if (slot === '' || !(RAIL_CHANNELS as readonly string[]).includes(channel)) return null;
  return slot;
}
