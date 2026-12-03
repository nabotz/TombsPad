// buttonPress.ts — press motion for HUD_3D button seats (Tombstone model, "Button seats" row).
// Pure functions only: no DOM, no Three.js, no module-level state (Requirement 22.1).
//
// Offsets are in world units along -z, into the stone, so every value is <= 0 and 0 is rest.
//
// - Latched seats (Mute, Solo, active tool) sit at -SEAT_DEPTH while active and at 0 otherwise
//   (Requirements 9.6, 9.7, 13.3). `seatOffset` is a position, not an animation, so it is the
//   same with or without reduced motion.
// - Momentary presses (Audition, Play/Pause) dip to -PRESS_DEPTH and return to rest over
//   PRESS_MS (Requirements 9.8, 9.9). The curve is a half sine: 0 at elapsed 0, deepest at
//   PRESS_MS / 2, and exactly 0 at and after PRESS_MS.
// - Reduced motion (Requirements 9.10, 20.7): the control jumps to its end state with no
//   intermediate values. The end state of a momentary press is rest, so `pressOffset` returns
//   0 for every elapsed time when `reducedMotion` is true.
//
// Degenerate input never throws: a non-finite or negative `elapsedMs` (no press, or a press
// that has not started) returns 0. Results are never -0.

/** Momentary press duration in ms, inside the required 80–200 ms. */
export const PRESS_MS = 140;

/** Deepest dip of a momentary press, in world units into the stone. Inside the 0.06 bevel. */
export const PRESS_DEPTH = 0.03;

/** Depth of a latched (active) seat, in world units into the stone. Deeper than rest. */
export const SEAT_DEPTH = 0.04;

/** Offset along z of a momentary press `elapsedMs` after it started; 0 is rest. */
export function pressOffset(elapsedMs: number, reducedMotion: boolean): number {
  if (reducedMotion) return 0;
  if (!Number.isFinite(elapsedMs) || elapsedMs <= 0 || elapsedMs >= PRESS_MS) return 0;
  const offset = -PRESS_DEPTH * Math.sin((Math.PI * elapsedMs) / PRESS_MS);
  return offset || 0;
}

/** Offset along z of a latched seat: pressed in while `latched`, at rest otherwise. */
export function seatOffset(latched: boolean): number {
  return latched ? -SEAT_DEPTH : 0;
}
