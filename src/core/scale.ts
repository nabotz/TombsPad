// scale.ts — color → MIDI note mapping for TombsPad
// Pure functions only — no module-level state.

import type { ScaleId, ColorIndex } from './model/types';
import { SCALE_IDS } from './model/constants';

export type { ScaleId };
export { SCALE_IDS };

export interface ScaleDef {
  id: ScaleId;
  name: string;
  notes: readonly number[];
}

export const SCALES: Record<ScaleId, ScaleDef> = {
  pentatonic_minor: {
    id: 'pentatonic_minor',
    name: 'Minor Pentatonic',
    notes: [45, 48, 50, 52, 55, 57, 60, 64],
  },
  harmonic_minor: {
    id: 'harmonic_minor',
    name: 'Harmonic Minor',
    notes: [57, 59, 60, 62, 64, 65, 68, 69],
  },
  phrygian: {
    id: 'phrygian',
    name: 'Phrygian',
    notes: [52, 53, 55, 57, 59, 60, 62, 64],
  },
};

export function colorToNote(scaleId: ScaleId, colorIndex: ColorIndex): number | null {
  // Runtime guard: ColorIndex is a branded union but callers may cast arbitrary numbers
  if (!Number.isInteger(colorIndex) || (colorIndex as number) < 0 || (colorIndex as number) > 7) {
    return null;
  }
  return SCALES[scaleId].notes[colorIndex] ?? null;
}

export function midiToHz(midiNote: number): number {
  return 440 * Math.pow(2, (midiNote - 69) / 12);
}
