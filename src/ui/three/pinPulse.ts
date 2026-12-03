/**
 * Pin pulse timing for the HUD_3D tombstones (pure, no DOM or Three.js).
 *
 * A note lights the channel Pin for a lit duration and then the Pin returns to rest.
 * Requirements 12.1, 12.5, 12.12, 20.7.
 */

/** Default lit duration in ms (Requirement 12.12). */
export const PIN_PULSE_MS = 220;

/** Allowed lit duration range in ms (Requirement 12.1). */
export const PIN_PULSE_MIN_MS = 150;
export const PIN_PULSE_MAX_MS = 400;

/** Resting level of an unlit Pin. */
const REST = 0;

/** Clamp a lit duration into 150..400 ms; non-finite falls back to PIN_PULSE_MS. */
export function clampPulseDuration(durationMs: number): number {
  if (!Number.isFinite(durationMs)) return PIN_PULSE_MS;
  return Math.min(PIN_PULSE_MAX_MS, Math.max(PIN_PULSE_MIN_MS, durationMs));
}

/**
 * Lit intensity in [0, 1] at `elapsedMs` since the note triggered (1 = fully lit, 0 = rest).
 *
 * - For 0 <= elapsed < duration the Pin is lit (level > 0); from `duration` on it is at rest.
 * - Without reduced motion the level fades linearly from 1 at trigger toward 0 at the duration.
 * - With reduced motion the level is a step: exactly 1 inside the duration, exactly 0 after.
 * - Negative or non-finite elapsed returns the resting level.
 */
export function pinLevel(
  elapsedMs: number,
  reducedMotion: boolean,
  durationMs: number = PIN_PULSE_MS,
): number {
  if (!Number.isFinite(elapsedMs) || elapsedMs < 0) return REST;
  const duration = clampPulseDuration(durationMs);
  if (elapsedMs >= duration) return REST;
  if (reducedMotion) return 1;
  return 1 - elapsedMs / duration;
}
