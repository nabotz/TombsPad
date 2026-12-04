// Pure framing maths for the built-in camera (3D Tilt and 2D Top): the framing multiplier, the
// camera distance, the aim-point depth and the visible half-extents for a grid in a frame of a
// given aspect. Canvas.ts places the camera from it. No Three.js and no DOM, so it runs in Node.

import { framingFov } from './altarViewport';
import { gridFramingScale, REFERENCE_GRID_SIZE } from './gridLayout';

const DEG2RAD = Math.PI / 180;

/** The built-in camera view: '3d' is 3D Tilt, '2d' is 2D Top. */
export type CameraView = '3d' | '2d';

/** Fixed per-view framing numbers for the built-in camera (values in VIEW_FRAMING). */
export interface ViewFraming {
  /** B: the visible half-height of the 16x16 framing in a square or landscape frame. */
  readonly baseHalfExtent: number;
  /** Vertical field of view in degrees at aspect 1 or wider. */
  readonly baseFovDeg: number;
  /** Tilt in degrees from straight down (0 looks straight down). */
  readonly tiltDeg: number;
  /** z0: aim-point depth toward the near edge per unit of framing multiplier. */
  readonly aimDepthPerSigma: number;
}

/**
 * Framing numbers per view, the single source of truth for the built-in framing. Canvas.ts reads
 * them through solveFraming and takes its lens and tilt (BASE_FOV_3D/2D, TILT_DEG) from here.
 */
export const VIEW_FRAMING: Readonly<Record<CameraView, ViewFraming>> = {
  '3d': { baseHalfExtent: 11.05, baseFovDeg: 34, tiltDeg: 30, aimDepthPerSigma: 0.8 },
  '2d': { baseHalfExtent: 11.4, baseFovDeg: 14, tiltDeg: 0, aimDepthPerSigma: 0 },
};

/** Height of a tile's centre at rest, matching TILE_BASE_Y in Canvas.ts. */
export const TILE_BASE_Y = -0.14;
/** Tile thickness, matching TILE_HEIGHT in Canvas.ts. */
export const TILE_HEIGHT = 0.28;
/** Peak lift of a tile's beat bounce, matching the bounce in Canvas.ts's update loop. */
export const TILE_BOUNCE_LIFT = 0.14;

/**
 * Heights of the grid-corner points kept inside the frame: the tile base (-0.28) and the top face
 * at the bounce peak (0.14).
 */
export const CORNER_HEIGHTS: readonly number[] = [
  TILE_BASE_Y - TILE_HEIGHT / 2,
  TILE_BASE_Y + TILE_HEIGHT / 2 + TILE_BOUNCE_LIFT,
];

/** The framing Canvas needs. All world units; one unit is one cell. */
export interface FramingResult {
  /** The framing multiplier used: the camera half-extent is B * sigma. */
  readonly sigma: number;
  /** Camera distance to the aim point along the view direction. */
  readonly distance: number;
  /** Aim-point depth (z0 * sigma); the camera looks at (0, 0, targetZ). */
  readonly targetZ: number;
  /** Vertical field of view in degrees for the frame: framingFov(baseFovDeg, frameAspect). */
  readonly fovDeg: number;
  /** Half the world width the frame shows at the aim point. */
  readonly visibleHalfWidth: number;
  /** Half the world height the frame shows at the aim point. */
  readonly visibleHalfHeight: number;
}

/**
 * rho(n) = r(n) / B for a side of `cells` cells in `view`, where the axis target r(n) is
 * B * n / 16 for n <= 16 and B + (n - 16) / 2 above 16 (half the side plus the 16x16 margin B - 8).
 * So rho(n) is n / 16 up to 16 and 1 + (n - 16) / (2 * B) above. rho(16) = 1.
 */
export function axisRatio(view: CameraView, cells: number): number {
  if (cells <= REFERENCE_GRID_SIZE) return cells / REFERENCE_GRID_SIZE;
  return 1 + (cells - REFERENCE_GRID_SIZE) / (2 * VIEW_FRAMING[view].baseHalfExtent);
}

/** Distance, aim depth, field of view and visible half-extents for multiplier `sigma`. */
function framingForSigma(view: CameraView, sigma: number, frameAspect: number): FramingResult {
  const { baseHalfExtent, baseFovDeg, aimDepthPerSigma } = VIEW_FRAMING[view];
  const distance = (baseHalfExtent * sigma) / Math.tan((baseFovDeg / 2) * DEG2RAD);
  const targetZ = aimDepthPerSigma * sigma;
  const fovDeg = framingFov(baseFovDeg, frameAspect);
  const visibleHalfHeight = distance * Math.tan((fovDeg / 2) * DEG2RAD);
  return {
    sigma,
    distance,
    targetZ,
    fovDeg,
    visibleHalfWidth: visibleHalfHeight * frameAspect,
    visibleHalfHeight,
  };
}

/**
 * Today's framing (origin/main at dcb4ad8): sigma = max(columns, rows) / 16, the same multiplier
 * Canvas's getBaseParams uses, so the distance depends on the longer side alone. Kept for tests
 * that compare the fixed framing against it.
 */
export function todayFraming(
  view: CameraView,
  columns: number,
  rows: number,
  frameAspect: number,
): FramingResult {
  return framingForSigma(view, gridFramingScale(columns, rows), frameAspect);
}

/**
 * Grid sides the fixed framing is defined for: 8 to 32 cells, the range the grid resize offers
 * (GRID_SIZE_MIN and GRID_SIZE_MAX in src/ui/gridResize.ts) and the range bugfix.md covers.
 */
const FRAMING_MIN_SIDE = 8;
const FRAMING_MAX_SIDE = 32;

function isFramingSide(cells: number): boolean {
  return Number.isInteger(cells) && cells >= FRAMING_MIN_SIDE && cells <= FRAMING_MAX_SIDE;
}

function isFramingAspect(frameAspect: number): boolean {
  return Number.isFinite(frameAspect) && frameAspect > 0;
}

/**
 * sigmaGuard (design.md "Guard multiplier", clause 3.4): the smallest multiplier that keeps every
 * grid-corner point inside the frame, clamped to >= 0.
 *
 * The built-in pose is sigma times a unit pose whose view basis does not depend on sigma: forward
 * f = (0, -cos(tilt), -sin(tilt)), up u = (0, sin(tilt), -cos(tilt)), right (1, 0, 0). In camera
 * space a point p is p.x to the right, p.u + sigma * zc up and p.f + sigma * m16 deep, with
 * m16 = D16 + z0 * sin(tilt), zc = z0 * cos(tilt) and D16 = B / tan(baseFov / 2). Each frame edge
 * is then a linear lower bound on sigma:
 *
 *   left / right: (|p.x| / th - p.f) / m16
 *   top:          (p.u - tv * p.f) / (tv * m16 - zc)
 *   bottom:       (-p.u - tv * p.f) / (tv * m16 + zc)
 *
 * where tv = tan(fov / 2) for fov = framingFov(baseFov, a) and th = tv * a, as the camera's
 * projection uses them. Both denominators are positive: tv * m16 >= B > z0 >= zc in both views.
 * Meeting the left/right bound puts a corner at depth >= |p.x| / th > 0, in front of the camera,
 * so its projection is not mirrored. The corners are (+/- columns / 2, y, +/- rows / 2) at y in CORNER_HEIGHTS; p.f and p.u do
 * not depend on x, so the two x signs give the same bounds and one pass per z sign covers both.
 * Every tile lies in the box these corners span, so keeping the corners inside keeps every tile
 * inside. In 2D Top (tilt 0, z0 0) the same formula runs and stays below sigmaAxis.
 */
function cornerGuardScale(
  view: CameraView,
  columns: number,
  rows: number,
  frameAspect: number,
): number {
  const { baseHalfExtent, baseFovDeg, tiltDeg, aimDepthPerSigma } = VIEW_FRAMING[view];
  const tiltRad = tiltDeg * DEG2RAD;
  const cosTilt = Math.cos(tiltRad);
  const sinTilt = Math.sin(tiltRad);
  const distance16 = baseHalfExtent / Math.tan((baseFovDeg / 2) * DEG2RAD);
  const reachPerSigma = distance16 + aimDepthPerSigma * sinTilt; // m16
  const liftPerSigma = aimDepthPerSigma * cosTilt; // zc
  const halfTanV = Math.tan((framingFov(baseFovDeg, frameAspect) / 2) * DEG2RAD); // tv
  const halfTanH = halfTanV * frameAspect; // th
  const halfX = columns / 2;
  let guard = 0;
  for (const y of CORNER_HEIGHTS) {
    for (const z of [-rows / 2, rows / 2]) {
      const pf = -y * cosTilt - z * sinTilt;
      const pu = y * sinTilt - z * cosTilt;
      guard = Math.max(
        guard,
        (halfX / halfTanH - pf) / reachPerSigma,
        (pu - halfTanV * pf) / (halfTanV * reachPerSigma - liftPerSigma),
        (-pu - halfTanV * pf) / (halfTanV * reachPerSigma + liftPerSigma),
      );
    }
  }
  return guard;
}

/**
 * Built-in camera framing for a `columns` x `rows` grid in a frame of aspect `a = frameAspect`
 * (width / height), with rho = axisRatio:
 *
 *   sigma      = min(todayScale, max(sigmaAxis, sigmaGuard))
 *   todayScale = max(columns, rows) / 16, today's multiplier, as a ceiling (clause 2.4)
 *   sigmaAxis  = max(rho(columns) / max(a, 1), rho(rows) * min(a, 1)), the closest framing whose
 *                visible half-width reaches r(columns) and half-height reaches r(rows)
 *                (clauses 2.1, 2.2, 2.3, 2.4)
 *   sigmaGuard = cornerGuardScale, which keeps every tile inside the frame (clause 3.4)
 *
 * The result comes from the same code as todayFraming: distance = B * sigma / tan(baseFov / 2),
 * targetZ = z0 * sigma, fov = framingFov(baseFov, a). So only the distance and the proportional
 * aim depth change (clause 3.3), and wherever sigma equals todayScale (16x16, clause 3.1, and the
 * small grids whose longer side does not run along the frame's, clause 3.2) the result is exactly
 * todayFraming's.
 *
 * Degenerate input falls back to today's framing. An aspect that is not a finite number above 0
 * gives todayFraming at aspect 1 (a square frame), so the distance, fov and half-extents stay
 * finite. Sides that are not integers from 8 to 32 give todayFraming unchanged: the fix is defined
 * for the grid resize range, and the other sizes Canvas accepts (1 to 64 per side) keep the framing
 * they have today.
 */
export function solveFraming(
  view: CameraView,
  columns: number,
  rows: number,
  frameAspect: number,
): FramingResult {
  if (!isFramingAspect(frameAspect)) return todayFraming(view, columns, rows, 1);
  if (!isFramingSide(columns) || !isFramingSide(rows)) {
    return todayFraming(view, columns, rows, frameAspect);
  }
  const todayScale = gridFramingScale(columns, rows);
  const sigmaAxis = Math.max(
    axisRatio(view, columns) / Math.max(frameAspect, 1),
    axisRatio(view, rows) * Math.min(frameAspect, 1),
  );
  const sigmaGuard = cornerGuardScale(view, columns, rows, frameAspect);
  const sigma = Math.min(todayScale, Math.max(sigmaAxis, sigmaGuard));
  return framingForSigma(view, sigma, frameAspect);
}
