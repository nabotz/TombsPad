// Property tests for the built-in camera framing maths (custom-grid-camera-zoom design.md
// "Correctness Properties"). The arbitraries are top-level so later properties in this file can
// reuse them.

import * as fc from 'fast-check';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { framingFov } from '../../../src/render/scene/altarViewport.js';
import {
  CORNER_HEIGHTS,
  solveFraming,
  todayFraming,
  VIEW_FRAMING,
  type CameraView,
  type FramingResult,
} from '../../../src/render/scene/cameraFraming.js';

/** Iterations per property; the spec asks for at least 100. */
const NUM_RUNS = 500;

/** The built-in camera view: 3D Tilt or 2D Top. */
const viewArb: fc.Arbitrary<CameraView> = fc.constantFrom<CameraView>('3d', '2d');

/** One grid side: 8 to 32 cells, the range the grid resize allows. */
const sideArb: fc.Arbitrary<number> = fc.integer({ min: 8, max: 32 });

/**
 * Named frame shapes: 16:9 and 4:3 landscape, 9:16, 0.6 and 0.4 portrait (0.4 is where the 3D
 * corner guard binds, for example at 11x32), and square.
 */
const NAMED_ASPECTS: readonly number[] = [16 / 9, 9 / 16, 4 / 3, 0.6, 0.4, 1];

/** Frame aspect (width / height): a dense range from narrow portrait to wide landscape. */
const aspectArb: fc.Arbitrary<number> = fc.oneof(
  { weight: 3, arbitrary: fc.double({ min: 0.2, max: 5, noNaN: true }) },
  { weight: 1, arbitrary: fc.constantFrom(...NAMED_ASPECTS) },
);

/**
 * design.md "Formal bug condition": a side longer than 16 cells, more columns than rows in a
 * landscape frame, or more rows than columns in a portrait frame. Exactly these inputs have a
 * fixed framing multiplier below today's max(columns, rows) / 16.
 */
function isBugCondition(columns: number, rows: number, aspect: number): boolean {
  return (
    Math.max(columns, rows) > 16 || (columns > rows && aspect > 1) || (rows > columns && aspect < 1)
  );
}

/** A grid size and frame shape drawn together. */
interface GridInFrame {
  readonly columns: number;
  readonly rows: number;
  readonly aspect: number;
}

/** One grid side of 16 cells or fewer. */
const smallSideArb: fc.Arbitrary<number> = fc.integer({ min: 8, max: 16 });

/**
 * design.md Property 4 / bugfix.md 3.2: both sides 16 or fewer and the longer side not along the
 * frame's longer direction. Each clause of 3.2 is drawn by construction so every one is exercised.
 */
const nonDominantSmallArb: fc.Arbitrary<GridInFrame> = fc.oneof(
  // A square grid in any frame.
  fc
    .tuple(smallSideArb, aspectArb)
    .map(([side, aspect]) => ({ columns: side, rows: side, aspect })),
  // Any grid in a square frame.
  fc.tuple(smallSideArb, smallSideArb).map(([columns, rows]) => ({ columns, rows, aspect: 1 })),
  // Rows at least columns in a landscape frame.
  fc
    .tuple(
      smallSideArb,
      smallSideArb,
      aspectArb.filter((aspect) => aspect > 1),
    )
    .map(([a, b, aspect]) => ({ columns: Math.min(a, b), rows: Math.max(a, b), aspect })),
  // Columns at least rows in a portrait frame.
  fc
    .tuple(
      smallSideArb,
      smallSideArb,
      aspectArb.filter((aspect) => aspect < 1),
    )
    .map(([a, b, aspect]) => ({ columns: Math.max(a, b), rows: Math.min(a, b), aspect })),
);

/**
 * Any grid and frame shape, plus deep, narrow grids in narrow portrait frames where the 3D corner
 * guard binds (bugfix.md 3.4: 11x32 at aspect 0.4).
 */
const gridInFrameArb: fc.Arbitrary<GridInFrame> = fc.oneof(
  { weight: 3, arbitrary: fc.record({ columns: sideArb, rows: sideArb, aspect: aspectArb }) },
  {
    weight: 1,
    arbitrary: fc.record({
      columns: fc.integer({ min: 8, max: 14 }),
      rows: fc.integer({ min: 26, max: 32 }),
      aspect: fc.oneof(fc.double({ min: 0.2, max: 0.6, noNaN: true }), fc.constant(0.4)),
    }),
  },
);

/**
 * Tolerance for floating-point comparisons the design does not require to be bitwise equal,
 * relative to max(1, |expected|).
 */
const FLOAT_TOLERANCE = 1e-12;

function expectClose(actual: number, expected: number, label: string): void {
  const bound = FLOAT_TOLERANCE * Math.max(1, Math.abs(expected));
  expect(Math.abs(actual - expected), label).toBeLessThanOrEqual(bound);
}

/** Slack on the NDC bounds for rounding in the projection; a real clip is far larger. */
const NDC_TOLERANCE = 1e-9;

/**
 * A bare camera at the built-in pose for `framing`, built as Canvas.ts does it: frameCamera sets
 * fov = framingFov(baseFov, aspect) and the aspect, and applyCameraPose places the camera (3D Tilt
 * at distance along a 30 degree tilt from straight down, 2D Top straight above the aim point) and
 * looks at (0, 0, targetZ). Only NDC x and y are checked, so near and far just need to bracket
 * the grid.
 */
function builtInCamera(
  view: CameraView,
  framing: FramingResult,
  aspect: number,
): THREE.PerspectiveCamera {
  const { baseFovDeg, tiltDeg } = VIEW_FRAMING[view];
  const camera = new THREE.PerspectiveCamera(framingFov(baseFovDeg, aspect), aspect, 0.1, 10000);
  const { distance, targetZ } = framing;
  if (view === '3d') {
    const tiltRad = THREE.MathUtils.degToRad(tiltDeg);
    camera.position.set(0, distance * Math.cos(tiltRad), targetZ + distance * Math.sin(tiltRad));
    camera.up.set(0, 1, 0);
  } else {
    camera.position.set(0, distance, targetZ);
    camera.up.set(0, 0, -1);
  }
  camera.lookAt(0, 0, targetZ);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
  return camera;
}

/**
 * The grid-corner points kept inside the frame: the four plan corners (+/- columns/2, +/- rows/2)
 * at the tile base and at the top face under a bounce peak.
 */
function cornerPoints(columns: number, rows: number): THREE.Vector3[] {
  const points: THREE.Vector3[] = [];
  for (const y of CORNER_HEIGHTS) {
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        points.push(new THREE.Vector3((sx * columns) / 2, y, (sz * rows) / 2));
      }
    }
  }
  return points;
}

describe('cameraFraming properties', () => {
  // Feature: custom-grid-camera-zoom, Property 1: Rectangular and large grids are framed closer
  // than the old square-scaled framing
  // **Validates: Requirements 1.1, 1.2, 1.3, 2.1, 2.2, 2.3, 2.4**
  it('Feature: custom-grid-camera-zoom, Property 1: Rectangular and large grids are framed closer than the old square-scaled framing', () => {
    fc.assert(
      fc.property(viewArb, sideArb, sideArb, aspectArb, (view, columns, rows, aspect) => {
        const fixed = solveFraming(view, columns, rows, aspect).distance;
        const today = todayFraming(view, columns, rows, aspect).distance;
        const label = `${view} ${columns}x${rows} @ aspect ${aspect}: fixed ${fixed}, today ${today}`;
        if (isBugCondition(columns, rows, aspect)) {
          expect(fixed, label).toBeLessThan(today);
        } else {
          expect(fixed, label).toBe(today);
        }
      }),
      { numRuns: NUM_RUNS },
    );
  });

  // Feature: custom-grid-camera-zoom, Property 2: The camera is never further than today
  // **Validates: Requirements 2.4**
  // Exact comparison: sigma = min(todayScale, ...) and the distance is monotone in sigma.
  it('Feature: custom-grid-camera-zoom, Property 2: The camera is never further than today', () => {
    fc.assert(
      fc.property(viewArb, sideArb, sideArb, aspectArb, (view, columns, rows, aspect) => {
        const fixed = solveFraming(view, columns, rows, aspect);
        const today = todayFraming(view, columns, rows, aspect);
        const label = `${view} ${columns}x${rows} @ aspect ${aspect}`;
        expect(fixed.sigma, label).toBeLessThanOrEqual(Math.max(columns, rows) / 16);
        expect(fixed.distance, label).toBeLessThanOrEqual(today.distance);
      }),
      { numRuns: NUM_RUNS },
    );
  });

  // Feature: custom-grid-camera-zoom, Property 3: 16x16 is unchanged
  // **Validates: Requirements 3.1**
  // Exact equality: bugfix.md 3.1 asks for exactly today's framing.
  it('Feature: custom-grid-camera-zoom, Property 3: 16x16 is unchanged', () => {
    fc.assert(
      fc.property(viewArb, aspectArb, (view, aspect) => {
        const fixed = solveFraming(view, 16, 16, aspect);
        const today = todayFraming(view, 16, 16, aspect);
        const label = `${view} 16x16 @ aspect ${aspect}`;
        expect(fixed.distance, label).toBe(today.distance);
        expect(fixed.targetZ, label).toBe(today.targetZ);
        expect(fixed.fovDeg, label).toBe(today.fovDeg);
        expect(fixed.visibleHalfWidth, label).toBe(today.visibleHalfWidth);
        expect(fixed.visibleHalfHeight, label).toBe(today.visibleHalfHeight);
      }),
      { numRuns: NUM_RUNS },
    );
  });

  // Feature: custom-grid-camera-zoom, Property 4: Non-dominant small grids are unchanged
  // **Validates: Requirements 3.2**
  // Exact equality: bugfix.md 3.2 asks for exactly today's framing.
  it('Feature: custom-grid-camera-zoom, Property 4: Non-dominant small grids are unchanged', () => {
    fc.assert(
      fc.property(viewArb, nonDominantSmallArb, (view, { columns, rows, aspect }) => {
        const label = `${view} ${columns}x${rows} @ aspect ${aspect}`;
        expect(isBugCondition(columns, rows, aspect), label).toBe(false);
        expect(solveFraming(view, columns, rows, aspect), label).toEqual(
          todayFraming(view, columns, rows, aspect),
        );
      }),
      { numRuns: NUM_RUNS },
    );
  });

  // Feature: custom-grid-camera-zoom, Property 5: Only the camera distance changes
  // **Validates: Requirements 3.3**
  // The field of view is compared exactly (it must be framingFov itself); the aim ratio and the
  // projected centre use FLOAT_TOLERANCE, since sigma cancels only up to rounding.
  it('Feature: custom-grid-camera-zoom, Property 5: Only the camera distance changes', () => {
    fc.assert(
      fc.property(viewArb, sideArb, sideArb, aspectArb, (view, columns, rows, aspect) => {
        const { baseHalfExtent, baseFovDeg, aimDepthPerSigma } = VIEW_FRAMING[view];
        const framing = solveFraming(view, columns, rows, aspect);
        const label = `${view} ${columns}x${rows} @ aspect ${aspect}`;

        // Today's lens, independent of grid size.
        expect(framing.fovDeg, label).toBe(framingFov(baseFovDeg, aspect));
        expect(framing.fovDeg, label).toBe(solveFraming(view, 16, 16, aspect).fovDeg);

        // Centred left to right: the camera sits at x = 0 and the grid centre lands mid-frame.
        const camera = builtInCamera(view, framing, aspect);
        expect(camera.position.x, label).toBe(0);
        expectClose(new THREE.Vector3(0, 0, 0).project(camera).x, 0, label);

        // Aim offset in the 16x16 ratio: z0 / D16, with D16 = B / tan(baseFov / 2) (0 in 2D).
        const distance16 = baseHalfExtent / Math.tan(THREE.MathUtils.degToRad(baseFovDeg / 2));
        expectClose(framing.targetZ / framing.distance, aimDepthPerSigma / distance16, label);
      }),
      { numRuns: NUM_RUNS },
    );
  });

  // Feature: custom-grid-camera-zoom, Property 6: Every tile stays inside the frame
  // **Validates: Requirements 3.4**
  it('Feature: custom-grid-camera-zoom, Property 6: Every tile stays inside the frame', () => {
    fc.assert(
      fc.property(viewArb, gridInFrameArb, (view, { columns, rows, aspect }) => {
        const framing = solveFraming(view, columns, rows, aspect);
        const camera = builtInCamera(view, framing, aspect);
        for (const corner of cornerPoints(columns, rows)) {
          const label = `${view} ${columns}x${rows} @ aspect ${aspect}, corner (${corner.x}, ${corner.y}, ${corner.z})`;
          // In front of the camera, so the projected NDC is not mirrored.
          expect(corner.clone().applyMatrix4(camera.matrixWorldInverse).z, label).toBeLessThan(0);
          const ndc = corner.clone().project(camera);
          expect(Math.abs(ndc.x), `${label}: ndc x ${ndc.x}`).toBeLessThanOrEqual(
            1 + NDC_TOLERANCE,
          );
          expect(Math.abs(ndc.y), `${label}: ndc y ${ndc.y}`).toBeLessThanOrEqual(
            1 + NDC_TOLERANCE,
          );
        }
      }),
      {
        numRuns: NUM_RUNS,
        examples: [
          ['3d', { columns: 11, rows: 32, aspect: 0.4 }],
          ['3d', { columns: 8, rows: 32, aspect: 0.2 }],
          ['3d', { columns: 32, rows: 8, aspect: 5 }],
        ],
      },
    );
  });

  // Feature: custom-grid-camera-zoom, Property 7: The reported viewport world height matches the
  // framing
  // **Validates: Requirements 3.10**
  // Compared with FLOAT_TOLERANCE: the design asks for the same value, not the same rounding.
  it('Feature: custom-grid-camera-zoom, Property 7: The reported viewport world height matches the framing', () => {
    fc.assert(
      fc.property(viewArb, sideArb, sideArb, aspectArb, (view, columns, rows, aspect) => {
        const framing = solveFraming(view, columns, rows, aspect);
        // Canvas's getViewportWorldHeight: 2 * distance * tan(camera.fov / 2), with camera.fov
        // from frameCamera.
        const fov = framingFov(VIEW_FRAMING[view].baseFovDeg, aspect);
        const reported = 2 * framing.distance * Math.tan(THREE.MathUtils.degToRad(fov / 2));
        expectClose(
          2 * framing.visibleHalfHeight,
          reported,
          `${view} ${columns}x${rows} @ aspect ${aspect}`,
        );
      }),
      { numRuns: NUM_RUNS },
    );
  });
});
