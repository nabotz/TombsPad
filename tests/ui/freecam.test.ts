// The Front_View pose matches Canvas's built-in 3D Tilt camera, so resetting Freecam and leaving
// Freecam land in the same place (follow-up to the custom-grid camera fix, #52).

import { describe, expect, it } from 'vitest';
import { solveFraming } from '../../src/render/scene/cameraFraming.js';
import {
  FRONT_VIEW_DEFAULT_ASPECT,
  FRONT_VIEW_PITCH,
  GRAVEYARD_BOUNDS,
  frontViewPose,
} from '../../src/ui/freecam.js';

/** Canvas's applyCameraPose('3d') position for a grid in a frame of `aspect`. */
function canvasPose(columns: number, rows: number, aspect: number) {
  const { distance, targetZ } = solveFraming('3d', columns, rows, aspect);
  const tilt = (30 * Math.PI) / 180;
  return { x: 0, y: distance * Math.cos(tilt), z: targetZ + distance * Math.sin(tilt), targetZ };
}

const SIZES: ReadonlyArray<readonly [number, number]> = [
  [8, 8],
  [16, 16],
  [32, 32],
  [32, 8],
  [8, 32],
  [11, 32],
  [24, 16],
];
const ASPECTS = [16 / 9, 4 / 3, 1, 0.6, 0.4];

describe('frontViewPose', () => {
  it('matches the 16x16 Canvas pose reported on #52 at 16:9', () => {
    const pose = frontViewPose({ width: 16, height: 16 }, 16 / 9);
    expect(pose.position.x).toBe(0);
    expect(pose.position.y).toBeCloseTo(31.300688, 5);
    expect(pose.position.z).toBeCloseTo(18.871461, 5);
  });

  it('matches Canvas built-in framing for every grid shape and frame aspect', () => {
    for (const [w, h] of SIZES) {
      for (const aspect of ASPECTS) {
        const pose = frontViewPose({ width: w, height: h }, aspect);
        const want = canvasPose(w, h, aspect);
        expect(pose.position.x).toBe(0);
        expect(pose.position.y).toBeCloseTo(want.y, 9);
        expect(pose.position.z).toBeCloseTo(want.z, 9);
      }
    }
  });

  it('looks 60 degrees below the horizon at the aim point Canvas uses', () => {
    for (const [w, h] of SIZES) {
      const pose = frontViewPose({ width: w, height: h }, 16 / 9);
      const { targetZ } = canvasPose(w, h, 16 / 9);
      expect(pose.pitch).toBeCloseTo(-Math.PI / 3, 12);
      expect(pose.pitch).toBe(FRONT_VIEW_PITCH);
      expect(pose.yaw).toBe(0);
      expect(pose.roll).toBe(0);
      // The ray from the camera along the view direction reaches y = 0 at (0, 0, targetZ).
      const run = pose.position.y / Math.tan(-pose.pitch);
      expect(pose.position.z - run).toBeCloseTo(targetZ, 9);
    }
  });

  it('never needs the GRAVEYARD_BOUNDS clamp for sizes 8 to 32 at any aspect', () => {
    // The pose is clamped into the bounds, so check the unclamped Canvas pose instead: if a size
    // ever lands outside, the clamp would bind and the reset would no longer match Canvas.
    const { min, max } = GRAVEYARD_BOUNDS;
    for (let w = 8; w <= 32; w += 4) {
      for (let h = 8; h <= 32; h += 4) {
        for (const aspect of ASPECTS) {
          const want = canvasPose(w, h, aspect);
          expect(want.y >= min.y && want.y <= max.y && want.z >= min.z && want.z <= max.z).toBe(
            true,
          );
          const { position } = frontViewPose({ width: w, height: h }, aspect);
          expect(position.y).toBeCloseTo(want.y, 9);
          expect(position.z).toBeCloseTo(want.z, 9);
        }
      }
    }
  });

  it('treats a side length as a square grid and a bad aspect as the default', () => {
    expect(frontViewPose(20, 1.5)).toEqual(frontViewPose({ width: 20, height: 20 }, 1.5));
    const fallback = frontViewPose(16, FRONT_VIEW_DEFAULT_ASPECT);
    expect(frontViewPose(16, Number.NaN)).toEqual(fallback);
    expect(frontViewPose(16, 0)).toEqual(fallback);
    expect(frontViewPose(16)).toEqual(fallback);
  });

  it('clamps out-of-range sides like the grid inputs', () => {
    expect(frontViewPose({ width: 4, height: 99 }, 1)).toEqual(
      frontViewPose({ width: 8, height: 32 }, 1),
    );
  });
});
