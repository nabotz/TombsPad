import { describe, expect, it } from 'vitest';
import { resolveHudView } from '../../../src/ui/three/hudMode.js';

const beforeRollout = { desktopMerged: false, mobileMerged: false, optedOut: false };

describe('HUD startup mode', () => {
  it.each(['desktop', 'mobile'] as const)('opens the development preview on %s', (viewport) => {
    expect(resolveHudView('', viewport, beforeRollout, true)).toBe('3d');
    expect(resolveHudView('?hud=dom', viewport, beforeRollout, true)).toBe('dom');
  });

  it.each(['desktop', 'mobile'] as const)('keeps production opt-in on %s', (viewport) => {
    expect(resolveHudView('', viewport, beforeRollout)).toBe('dom');
    expect(resolveHudView('?hud=3d', viewport, beforeRollout)).toBe('3d');
    expect(resolveHudView('#hud=3d', viewport, beforeRollout)).toBe('dom');
  });
});
