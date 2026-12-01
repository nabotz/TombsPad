// scale.ts — color → MIDI note mapping for TombsPad
// Pure functions only — no module-level state.

export type ScaleId = 'pentatonic_minor' | 'harmonic_minor' | 'phrygian';

export const SCALE_IDS: readonly ScaleId[] = [
  'pentatonic_minor',
  'harmonic_minor',
  'phrygian',
] as const;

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

export function colorToNote(scaleId: ScaleId, colorIndex: number): number | null {
  if (!Number.isInteger(colorIndex) || colorIndex < 0 || colorIndex > 7) return null;
  return SCALES[scaleId].notes[colorIndex] ?? null;
}

export function midiToHz(midiNote: number): number {
  return 440 * Math.pow(2, (midiNote - 69) / 12);
}
