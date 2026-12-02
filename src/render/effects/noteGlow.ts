// Note glow colour and fade (Part B). Pure: no DOM, timers, Math.random, or scene objects.
// One source of colour for the cell flash (noteFlash.ts), the critter pulse (CreatureRenderer)
// and the note particles (particles.ts), so all three glow in the same hue.
//
// The bloom pass (bloom.ts) only blooms pixels whose Rec.709 linear luminance is above its
// threshold of 1.0. Every palette colour sits at or below 1.0, so a glow colour is the palette
// colour's linear RGB scaled to a target luminance above 1.0. Scaling keeps the channel ratios,
// so the hue stays.
//
// Checkpoint 2 retune: the first version added a luminance-1.5 glow on top of its own cell (up to
// 2.5 on screen), at full brightness on the first frame, and read as a camera flash. Now the flash
// tops its cell up to FLASH_TARGET (cellFlashColor), so every colour peaks at the same on-screen
// brightness, the targets are lower, and glowEnvelope fades in over GLOW_ATTACK before it decays.

import * as THREE from 'three';
import { COLOR_COUNT } from '../../core/model/index.js';

/**
 * Linear luminance of the centre of a flashed cell at the envelope peak: the cell's own colour
 * plus the additive flash from cellFlashColor. 0.25 over the bloom threshold (1.0), so the flash
 * blooms softly, and with the radial falloff in noteFlash.ts only near the cell centre. The first
 * version added a 1.5 glow on top of the cell, which glared.
 */
export const FLASH_TARGET = 1.25;

/**
 * Emissive linear luminance of a pulsing critter at the envelope peak. Lower than FLASH_TARGET
 * because the scene lights add the model's diffuse colour on top of its emissive.
 */
export const PULSE_TARGET = 1.15;

/**
 * Linear luminance of a fresh note particle. Particles are small additive points that land on top
 * of a cell or critter and fade on their own, so a little over the threshold gives a short sparkle
 * without a hard white core.
 */
export const PARTICLE_TARGET = 1.2;

/**
 * Fade-in time of the flash and pulse envelope, in seconds (about 4 frames at 60 fps). The glow
 * swells in instead of starting at full brightness on its first frame, which read as a camera
 * flash.
 */
export const GLOW_ATTACK = 0.06;

/**
 * Lifetime of a cell flash in seconds: GLOW_ATTACK of fade-in, then a soft decay to 0. Longer than
 * the first version's 0.3 s, so the lower peak still reads and the tail fades out gently.
 */
export const FLASH_LIFETIME = 0.45;

/**
 * sRGB palette, index 0..COLOR_COUNT-1.
 * Mirrors COLOR_PALETTE in src/render/scene/Canvas.ts (sendori, Part A), which keeps it private.
 * Replace this with a shared export if A ever exposes one.
 */
export const NOTE_PALETTE: readonly number[] = Object.freeze([
  0xff6b00, // orange
  0x8b00ff, // purple
  0x00ff41, // green
  0xff0040, // red
  0xffff00, // yellow
  0x00cfff, // cyan
  0xff69b4, // pink
  0xffffff, // white
]);

// Module-load guard: a palette that drifts from the core's colour count fails on import.
if (NOTE_PALETTE.length !== COLOR_COUNT) {
  throw new Error(
    `noteGlow: NOTE_PALETTE has ${NOTE_PALETTE.length} colours, COLOR_COUNT is ${COLOR_COUNT}`,
  );
}

/** Rec.709 linear luminance, the same weights UnrealBloomPass's high-pass uses. */
export function linearLuminance(c: THREE.Color): number {
  return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
}

/**
 * Linear RGB of a palette colour after the argument checks shared by noteGlowColor and
 * cellFlashColor. Throws RangeError naming the caller.
 */
function checkedPaletteColor(caller: string, colorIndex: number, target: number): THREE.Color {
  if (!Number.isInteger(colorIndex) || colorIndex < 0 || colorIndex >= COLOR_COUNT) {
    throw new RangeError(
      `${caller}: colorIndex must be 0..${COLOR_COUNT - 1}, got ${String(colorIndex)}`,
    );
  }
  if (!Number.isFinite(target) || target <= 0) {
    throw new RangeError(
      `${caller}: targetLuminance must be finite and > 0, got ${String(target)}`,
    );
  }
  // THREE.Color converts the sRGB hex to linear, the same conversion the renderer uses for the
  // cells' MeshBasicMaterial colour.
  return new THREE.Color(NOTE_PALETTE[colorIndex]);
}

/**
 * Linear-RGB glow colour for a note: the palette colour scaled so its linear luminance equals
 * targetLuminance. Scaling preserves the channel ratios (the hue). Used for things drawn on their
 * own, not over the cell: the critter pulse (PULSE_TARGET) and the particles (PARTICLE_TARGET).
 * Throws RangeError on a colorIndex outside 0..COLOR_COUNT-1 or a non-finite / non-positive
 * targetLuminance. Returns a new THREE.Color on every call, so callers may mutate it.
 */
export function noteGlowColor(colorIndex: number, targetLuminance: number): THREE.Color {
  const base = checkedPaletteColor('noteGlowColor', colorIndex, targetLuminance);
  // Every palette luminance is in (0, 1], so the gain is finite and positive.
  const gain = targetLuminance / linearLuminance(base);
  return base.multiplyScalar(gain);
}

/**
 * Additive linear-RGB flash colour for a cell painted with colorIndex: the part that, added on top
 * of the cell's own colour, brings the pixel to targetLuminance. It equals
 * noteGlowColor(colorIndex, target) minus the palette colour, which is the palette colour times
 * (target / luminance - 1), so the hue is kept and cell + flash has linear luminance targetLuminance
 * for every colour. Returns black when targetLuminance is at or below the cell's luminance (the
 * cell is already that bright; a negative colour would darken it). Throws RangeError on the same
 * bad input as noteGlowColor. Returns a new THREE.Color on every call.
 */
export function cellFlashColor(colorIndex: number, targetLuminance: number): THREE.Color {
  const cell = checkedPaletteColor('cellFlashColor', colorIndex, targetLuminance);
  const cellLuminance = linearLuminance(cell);
  if (targetLuminance <= cellLuminance) return new THREE.Color(0, 0, 0);
  return cell.multiplyScalar(targetLuminance / cellLuminance - 1);
}

/**
 * Attack-decay fade weight in [0, 1] for an effect of the given age and lifetime (seconds).
 * - Fade-in: for 0 < age < attack, smoothstep(0, attack, age), rising from 0 to 1.
 * - Decay: for attack <= age < lifetime, (1 - u)^2 with u = (age - attack) / (lifetime - attack).
 * - 0 at or past the lifetime.
 * attack is clamped to [0, lifetime]. An age at or below 0 gives 0 when attack > 0, and 1 when
 * attack is 0, so attack 0 is exactly the original ease-out (1 - age/lifetime)^2.
 * Returns 0 for a non-finite age, lifetime or attack, or a lifetime <= 0.
 */
export function glowEnvelope(age: number, lifetime: number, attack: number = GLOW_ATTACK): number {
  if (!Number.isFinite(age) || !Number.isFinite(lifetime) || !Number.isFinite(attack)) return 0;
  if (lifetime <= 0 || age >= lifetime) return 0;
  const rise = Math.min(Math.max(attack, 0), lifetime);
  if (age <= 0) return rise > 0 ? 0 : 1;
  if (age < rise) {
    const s = age / rise;
    return s * s * (3 - 2 * s);
  }
  // age < lifetime here, so rise < lifetime and the divisor is > 0.
  const k = 1 - (age - rise) / (lifetime - rise);
  return k * k;
}
