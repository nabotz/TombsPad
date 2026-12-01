// Format version and value bounds for the shared data model.

import type { ScaleId } from './types';

export const FORMAT_VERSION = 1;
export const COLOR_COUNT = 8;
export const GRID_MIN_SIZE = 1;
export const GRID_MAX_SIZE = 64;
export const DEFAULT_GRID_SIZE = 16;
export const TEMPO_MIN = 20;
export const TEMPO_MAX = 300;
export const DEFAULT_TEMPO = 120;
export const DEFAULT_SCALE_ID: ScaleId = 'pentatonic_minor';
export const SEED_MAX = 4294967295; // 2^32 - 1
export const MAX_CRITTERS = 64;
export const SCALE_IDS = [
  'pentatonic_minor',
  'harmonic_minor',
  'phrygian',
] as const satisfies ReadonlyArray<ScaleId>;
