import { describe, expect, it } from 'vitest';
import {
  COLOR_COUNT,
  DEFAULT_GRID_SIZE,
  DEFAULT_SCALE_ID,
  DEFAULT_TEMPO,
  FORMAT_VERSION,
  GRID_MAX_SIZE,
  GRID_MIN_SIZE,
  MAX_CRITTERS,
  SCALE_IDS,
  SEED_MAX,
  TEMPO_MAX,
  TEMPO_MIN,
} from '../../../src/core/model/index';

describe('core-model constants', () => {
  it('have the exact values from the spec', () => {
    expect(FORMAT_VERSION).toBe(1);
    expect(COLOR_COUNT).toBe(8);
    expect(GRID_MIN_SIZE).toBe(1);
    expect(GRID_MAX_SIZE).toBe(64);
    expect(DEFAULT_GRID_SIZE).toBe(16);
    expect(TEMPO_MIN).toBe(20);
    expect(TEMPO_MAX).toBe(300);
    expect(DEFAULT_TEMPO).toBe(120);
    expect(DEFAULT_SCALE_ID).toBe('pentatonic_minor');
    expect(SEED_MAX).toBe(4294967295);
    expect(MAX_CRITTERS).toBe(64);
  });

  it('SEED_MAX is 2^32 - 1', () => {
    expect(SEED_MAX).toBe(2 ** 32 - 1);
  });
});

describe('SCALE_IDS', () => {
  it('lists exactly the three scales in order', () => {
    expect(SCALE_IDS).toStrictEqual(['pentatonic_minor', 'harmonic_minor', 'phrygian']);
  });

  it('has no duplicates', () => {
    expect(new Set(SCALE_IDS).size).toBe(SCALE_IDS.length);
  });

  it('contains DEFAULT_SCALE_ID', () => {
    expect(SCALE_IDS).toContain(DEFAULT_SCALE_ID);
  });
});
