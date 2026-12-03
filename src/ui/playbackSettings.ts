// Validates raw tempo and scale inputs from the toolbar before startApp builds the next State.
// Pure: no DOM, no timers, no randomness. Bounds and the scale list come from the core model.

import { SCALE_IDS, TEMPO_MAX, TEMPO_MIN } from '../core/model/index.js';
import type { ScaleId } from '../core/model/index.js';

/**
 * Finite input is rounded to the nearest integer and clamped to [TEMPO_MIN, TEMPO_MAX].
 * Non-finite input returns null (caller keeps the current tempo).
 */
export function normalizeTempo(raw: number): number | null {
  if (!Number.isFinite(raw)) {
    return null;
  }
  const clamped = Math.min(TEMPO_MAX, Math.max(TEMPO_MIN, Math.round(raw)));
  // Math.round can produce -0; return +0 instead in case the bounds ever include zero.
  return clamped === 0 ? 0 : clamped;
}

/** True only when value is one of SCALE_IDS. */
export function isScaleId(value: unknown): value is ScaleId {
  return typeof value === 'string' && (SCALE_IDS as ReadonlyArray<string>).includes(value);
}
