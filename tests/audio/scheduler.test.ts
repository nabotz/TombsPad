import { describe, expect, it, beforeEach } from 'vitest';
import {
  getBeatPhase,
  isCellMuted,
  isPlaying,
  muteCell,
  nextBeatTime,
  pause,
  play,
  setPlaying,
  unmuteCell,
} from '../../src/audio/scheduler.js';

describe('Scheduler DAW transport & mute controls', () => {
  beforeEach(() => {
    play();
  });

  it('toggles play/pause state and keeps beat phase in [0, 1)', () => {
    expect(isPlaying()).toBe(true);
    pause();
    expect(isPlaying()).toBe(false);
    expect(getBeatPhase()).toBeGreaterThanOrEqual(0);
    expect(getBeatPhase()).toBeLessThan(1);

    expect(setPlaying(true)).toBe(true);
    expect(isPlaying()).toBe(true);
    expect(setPlaying(false)).toBe(false);
    expect(isPlaying()).toBe(false);
  });

  it('computes nextBeatTime and tracks per-cell mutes', () => {
    expect(nextBeatTime(1.2, 120, 0)).toBeCloseTo(1.5, 6);

    muteCell('3,4');
    expect(isCellMuted('3,4')).toBe(true);
    unmuteCell('3,4');
    expect(isCellMuted('3,4')).toBe(false);
  });
});
