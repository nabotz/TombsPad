/**
 * AudioEngine.ts
 * Web Audio API synthesis engine for TombsPad.
 *
 * All audio is synthesized in-browser — no audio files are loaded.
 * The AudioContext is initialized lazily on the first call to ensureContext()
 * to comply with browser autoplay policy.
 *
 * Signal chain per note:
 *   OscillatorNode (per-critter preset)
 *     → BiquadFilterNode (lowpass, per-critter freq/Q)
 *       → GainNode (ADSR envelope)
 *         → ConvolverNode (programmatic reverb)
 *           → masterGain
 *             → AudioContext.destination
 */

import { generateImpulseResponse } from './impulseResponse';
import { colorToNote, midiToHz } from '../core/scale';
import type { CritterType, ScaleId, ColorIndex } from '../core/model';

// ---------------------------------------------------------------------------
// Module-level state
// ---------------------------------------------------------------------------

let ctx: AudioContext | null = null;
let masterGain: GainNode | null = null;
let convolver: ConvolverNode | null = null;

// ---------------------------------------------------------------------------
// Private helpers
// ---------------------------------------------------------------------------

/**
 * Lazily initialize the AudioContext and shared audio graph nodes.
 * No-op if the context is already created.
 * Must be called from within a user gesture for browser autoplay compliance.
 */
function ensureContext(): void {
  if (ctx !== null) return;

  ctx = new AudioContext();

  masterGain = ctx.createGain();
  masterGain.gain.value = 0.8;

  convolver = ctx.createConvolver();
  convolver.buffer = generateImpulseResponse(ctx, 2.0, 2.0, false);

  // Wire shared nodes: convolver → masterGain → destination
  convolver.connect(masterGain);
  masterGain.connect(ctx.destination);
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Synthesize a note for the given cell, scheduled at an optional future time.
 *
 * Derives the pitch via the scale system, then builds and schedules an oscillator +
 * filter + ADSR envelope chain through the shared ConvolverNode.
 *
 * Returns immediately (no sound) if the cell has no color (colorIndex is null).
 *
 * @param note            - Cell coordinates, colorIndex, and critterType
 * @param scaleId         - Which scale to use for pitch mapping
 * @param scheduledTime   - AudioContext time (seconds) to start the note; defaults to now
 */
export function triggerNote(
  note: { x: number; y: number; colorIndex: ColorIndex; critterType: CritterType },
  scaleId: ScaleId,
  scheduledTime?: number,
): void {
  ensureContext();
  if (!ctx || !convolver) return;
  const midiNote = colorToNote(scaleId, note.colorIndex);
  if (midiNote === null) return;
  const hz = midiToHz(midiNote);

  // Per-critter oscillator presets
  type OscType = 'sine' | 'sawtooth' | 'square' | 'triangle';
  const presets: Record<CritterType, { type: OscType; filterFreq: number; Q: number }> = {
    ghost: { type: 'sine', filterFreq: 600, Q: 1 },
    pumpkin: { type: 'sawtooth', filterFreq: 800, Q: 2 },
    bat: { type: 'square', filterFreq: 1200, Q: 3 },
    spider: { type: 'triangle', filterFreq: 400, Q: 1.5 },
  };
  const preset = presets[note.critterType];

  const osc = ctx.createOscillator();
  osc.type = preset.type;
  osc.frequency.value = hz;

  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = preset.filterFreq;
  filter.Q.value = preset.Q;

  const envGain = ctx.createGain();
  osc.connect(filter);
  filter.connect(envGain);
  envGain.connect(convolver);

  const t = scheduledTime ?? ctx.currentTime;
  envGain.gain.setValueAtTime(0, t);
  envGain.gain.linearRampToValueAtTime(1.0, t + 0.01);
  envGain.gain.linearRampToValueAtTime(0.4, t + 0.08);
  envGain.gain.linearRampToValueAtTime(0, t + 0.5);
  osc.start(t);
  osc.stop(t + 0.5);
}

/**
 * Resume the AudioContext if it was suspended (browser autoplay policy).
 * Call this once from within a user gesture before expecting any sound.
 */
export async function startAudio(): Promise<void> {
  ensureContext();
  if (ctx && ctx.state === 'suspended') {
    await ctx.resume();
  }
}

/**
 * Set the master output volume.
 * Values outside [0.0, 1.0] are silently clamped.
 */
export function setMasterVolume(value: number): void {
  ensureContext();
  if (!masterGain) return;
  masterGain.gain.value = Math.min(1.0, Math.max(0.0, value));
}

/**
 * Return the current AudioContext instance.
 * Returns null before the first user gesture triggers lazy initialization.
 *
 * Used by the Scheduler to access AudioContext.currentTime without coupling
 * it directly to AudioEngine internals.
 */
export function getAudioContext(): AudioContext | null {
  return ctx;
}
