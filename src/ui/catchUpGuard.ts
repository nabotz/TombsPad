// Drops catch-up beats. When the main thread was blocked (window.confirm, a background tab coming
// back), the scheduler (src/audio/scheduler.ts) runs every missed beat in one tick, which plays a
// burst of notes and jumps critters several cells. A step that comes sooner than minGapMs() after
// the last allowed step is one of those catch-up beats; startApp skips it.
// Pure: no DOM, no timers, no randomness. The caller passes the clock reading.

export interface CatchUpGuard {
  /**
   * True when a step at `nowMs` should run, and only then records `nowMs` as the last step time.
   * False (last step time unchanged) when `nowMs` is less than `minGapMs()` after the last step.
   */
  shouldStep(nowMs: number): boolean;
}

/**
 * Build a guard whose gap is read through `minGapMs` on every call, so a tempo change takes
 * effect on the next step. The first finite reading always runs. A non-finite `nowMs` runs (the
 * behavior without a guard) and is not recorded, so one bad reading cannot block later steps.
 */
export function createCatchUpGuard(minGapMs: () => number): CatchUpGuard {
  let lastStepMs: number | null = null;
  return {
    shouldStep: (nowMs: number): boolean => {
      if (!Number.isFinite(nowMs)) return true;
      // `<` rather than `!(>=)`: a NaN gap compares false here, so it lets the step run.
      if (lastStepMs !== null && nowMs - lastStepMs < minGapMs()) return false;
      lastStepMs = nowMs;
      return true;
    },
  };
}
