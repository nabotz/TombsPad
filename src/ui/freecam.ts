// Freecam pose maths. Pure: no DOM, no Three.js, no `window`, no clock. The caller passes the
// frame time and the held keys; Canvas (via startApp) turns the returned pose into a camera.
//
// Conventions match Three.js so the pose maps straight onto a PerspectiveCamera:
//  - World axes: x right, y up, z toward the viewer. At yaw 0 and pitch 0 the camera looks down -z.
//  - Euler order YXZ: yaw about world +y, then pitch about the local x axis, then roll about z.
//  - Positive yaw turns left (counter-clockwise seen from above). Positive pitch looks up.
//  - View direction: (-sin(yaw) cos(pitch), sin(pitch), -cos(yaw) cos(pitch)).
//  - Horizontal right axis: (cos(yaw), 0, -sin(yaw)).

import { solveFraming, VIEW_FRAMING } from '../render/scene/cameraFraming.js';
import { clampGridSize } from './gridResize.js';

/** Plain 3D vector; world axes are x right, y up, z toward the viewer (Three.js convention). */
export interface Vec3 {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/** Plain quaternion (x, y, z, w), unit length. */
export interface Quat {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly w: number;
}

/** A camera pose. `roll` is always 0 on every value this module returns (Requirement 5.2). */
export interface FreecamPose {
  readonly position: Vec3;
  /** Rotation about world up (+y), radians. */
  readonly yaw: number;
  /** Rotation about the local right axis, radians, strictly in (-PI/2, PI/2) (Requirement 5.4). */
  readonly pitch: number;
  /** Always 0 on returned poses. */
  readonly roll: number;
}

/** One frame of input. Movement flags are held keys; look deltas come from a middle-drag. */
export interface FreecamInput {
  readonly forward: boolean; // W: along the full view direction
  readonly back: boolean; // S: opposite the view direction
  readonly strafeLeft: boolean; // A: along the local strafe (right) axis, negative
  readonly strafeRight: boolean; // D: positive strafe
  readonly up: boolean; // Q: +world up
  readonly down: boolean; // E: -world up
  readonly rollLeft: boolean; // Z
  readonly rollRight: boolean; // C
  /** Yaw change from middle-drag, radians (dx * look sensitivity), applied this frame. */
  readonly yawDelta: number;
  /** Pitch change from middle-drag, radians (dy * look sensitivity), applied this frame. */
  readonly pitchDelta: number;
}

/** Axis-aligned world box the camera position is clamped into (Requirement 5.3). */
export interface Bounds3 {
  readonly min: Vec3;
  readonly max: Vec3;
}

/**
 * The Graveyard_Bounds. The plinth is 19.5 wide around the origin and the lanterns sit at
 * x, z = +/-8.9, so +/-24 on x and z leaves room to circle the whole graveyard. The 3D view
 * camera in Canvas.ts sits near y 31 at 16 cells and y 63 at 32 cells, so y reaches 64 and z
 * reaches 40 to keep that pose inside the box at every grid size. y starts at -1, just under
 * the plinth top. startApp still scales and widens these per grid (freecamBoundsFor).
 */
export const GRAVEYARD_BOUNDS: Bounds3 = {
  min: { x: -24, y: -1, z: -24 },
  max: { x: 24, y: 64, z: 40 },
};

/** World units per second of travel for `step`. Diagonal moves travel at the same speed. */
export const FREECAM_MOVE_SPEED = 8;

/**
 * Margin that keeps pitch strictly inside (-PI/2, PI/2): `step` clamps pitch to
 * [-PI/2 + FREECAM_PITCH_EPS, PI/2 - FREECAM_PITCH_EPS] (Requirement 5.4).
 */
export const FREECAM_PITCH_EPS = 1e-4;

const PITCH_LIMIT = Math.PI / 2 - FREECAM_PITCH_EPS;

/** Non-finite (NaN or +/-Infinity) becomes 0. */
function finiteOr0(value: number): number {
  return Number.isFinite(value) ? value : 0;
}

/** Clamp a pitch into the open range; NaN becomes 0, +/-Infinity becomes the matching limit. */
export function clampPitch(pitch: number): number {
  if (Number.isNaN(pitch)) return 0;
  return Math.min(Math.max(pitch, -PITCH_LIMIT), PITCH_LIMIT);
}

/** Wrap an angle into [-PI, PI] without losing precision on large values. */
function wrapAngle(angle: number): number {
  return Math.atan2(Math.sin(angle), Math.cos(angle));
}

/**
 * Clamp one axis into [min, max]. NaN goes to `min`; +/-Infinity go to the matching bound.
 * Assumes finite `min <= max`.
 */
function clampAxis(value: number, min: number, max: number): number {
  if (Number.isNaN(value)) return min;
  return Math.min(Math.max(value, min), max);
}

function clampToBounds(p: Vec3, bounds: Bounds3): Vec3 {
  return {
    x: clampAxis(p.x, bounds.min.x, bounds.max.x),
    y: clampAxis(p.y, bounds.min.y, bounds.max.y),
    z: clampAxis(p.z, bounds.min.z, bounds.max.z),
  };
}

/**
 * Advance one frame. Returns a new pose:
 *  - forward/back translate along the full view direction (yaw + pitch), W positive.
 *  - strafeLeft/right translate along the local horizontal right axis (yaw only).
 *  - up/down translate along world +y/-y.
 *  - yawDelta adds to yaw (result wrapped into [-PI, PI]); pitchDelta adds to pitch, then pitch
 *    is clamped to [-PI/2 + FREECAM_PITCH_EPS, PI/2 - FREECAM_PITCH_EPS] (Requirement 5.4).
 *    Look is applied before movement, so this frame moves along the new view direction.
 *  - rollLeft/right are accepted but the returned pose always has roll 0, so the horizon stays
 *    level (Requirement 5.2); roll never accumulates.
 *  - the new position is clamped componentwise into `bounds` (Requirement 5.3).
 * No collision checks against scene geometry (Requirement 5.5). Reads no DOM/Three.js
 * (Requirement 5.1). Pure: `pose` and `input` are only read.
 *
 * Non-finite values never leak into the result:
 *  - `dt` that is non-finite or negative is treated as 0 (look still applies, no travel).
 *  - non-finite `yawDelta`/`pitchDelta` and a non-finite pose `yaw` are treated as 0; a NaN pose
 *    `pitch` is treated as 0 and +/-Infinity as the matching pitch limit.
 *  - a non-finite pose position component is clamped to a bound before moving: +Infinity to
 *    `max`, -Infinity to `min`, NaN to `min` on that axis.
 * `bounds` must have finite `min <= max` on every axis.
 */
export function step(
  pose: FreecamPose,
  input: FreecamInput,
  dt: number,
  bounds: Bounds3 = GRAVEYARD_BOUNDS,
): FreecamPose {
  const yaw = wrapAngle(finiteOr0(pose.yaw) + finiteOr0(input.yawDelta));
  const pitch = clampPitch(clampPitch(pose.pitch) + finiteOr0(input.pitchDelta));
  const start = clampToBounds(pose.position, bounds);

  const frameDt = Number.isFinite(dt) && dt > 0 ? dt : 0;

  const cosPitch = Math.cos(pitch);
  const sinYaw = Math.sin(yaw);
  const cosYaw = Math.cos(yaw);
  const fwd = (input.forward ? 1 : 0) - (input.back ? 1 : 0);
  const strafe = (input.strafeRight ? 1 : 0) - (input.strafeLeft ? 1 : 0);
  const lift = (input.up ? 1 : 0) - (input.down ? 1 : 0);

  const mx = fwd * -sinYaw * cosPitch + strafe * cosYaw;
  const my = fwd * Math.sin(pitch) + lift;
  const mz = fwd * -cosYaw * cosPitch + strafe * -sinYaw;
  const length = Math.hypot(mx, my, mz);

  // Normalise first, then cap the travel, so every offset is finite: a huge dt cannot overflow to
  // Infinity and turn a zero axis into 0 * Infinity = NaN.
  const travel = Math.min(FREECAM_MOVE_SPEED * frameDt, Number.MAX_VALUE);
  const offset = (axis: number): number => (length > 0 ? (axis / length) * travel : 0);

  const position = clampToBounds(
    { x: start.x + offset(mx), y: start.y + offset(my), z: start.z + offset(mz) },
    bounds,
  );
  return { position, yaw, pitch, roll: 0 };
}

/**
 * Front_View pitch: 60 degrees below the horizon, the same view as Canvas's 3D camera, which is
 * tilted TILT_DEG = 30 degrees from straight down (Requirement 6.2, agreed on PR #33). Leaving
 * Freecam restores Canvas's own pose, so the two must match. Negative pitch looks down.
 */
export const FRONT_VIEW_PITCH = -Math.PI / 3;

/** Frame aspect used when the caller does not pass one (a 4:3 landscape frame). */
export const FRONT_VIEW_DEFAULT_ASPECT = 4 / 3;

/**
 * The Front_View pose for an Altar (Requirement 6.2): the same pose as Canvas's built-in 3D Tilt
 * camera, so resetting Freecam and leaving Freecam land in the same place. Yaw 0, roll 0, pitch
 * 60 degrees below the horizon (Canvas tilts TILT_DEG = 30 degrees from straight down).
 *
 * Framing comes from solveFraming in src/render/scene/cameraFraming.ts (part A, imported, not
 * edited), the one source Canvas also uses since the custom-grid camera fix (#52): each axis is
 * framed by its own size against `frameAspect`, and the camera is never further away than the
 * older longer-side framing. The camera sits `distance` back along the view direction from the
 * aim point (0, 0, targetZ): position = (0, d * cos(30 deg), targetZ + d * sin(30 deg)).
 * For 16x16 at 16:9 that is about (0, 31.3, 18.9), Canvas's 16x16 pose.
 *
 * `gridSize` is a side length (a square grid) or a `{ width, height }` pair. Each side goes
 * through `clampGridSize`, so out-of-range values use the nearest of 8..32 and NaN uses the
 * default 16. `frameAspect` is the altar frame's width / height (Canvas's camera aspect); a value
 * that is not a finite number above 0 uses FRONT_VIEW_DEFAULT_ASPECT. The position is clamped
 * into GRAVEYARD_BOUNDS as a final guard.
 */
export function frontViewPose(
  gridSize: number | { readonly width: number; readonly height: number },
  frameAspect: number = FRONT_VIEW_DEFAULT_ASPECT,
): FreecamPose {
  const columns = clampGridSize(typeof gridSize === 'number' ? gridSize : gridSize.width);
  const rows = clampGridSize(typeof gridSize === 'number' ? gridSize : gridSize.height);
  const aspect =
    Number.isFinite(frameAspect) && frameAspect > 0 ? frameAspect : FRONT_VIEW_DEFAULT_ASPECT;
  const { distance, targetZ } = solveFraming('3d', columns, rows, aspect);
  const tilt = (VIEW_FRAMING['3d'].tiltDeg * Math.PI) / 180;
  const position = clampToBounds(
    { x: 0, y: distance * Math.cos(tilt), z: targetZ + distance * Math.sin(tilt) },
    GRAVEYARD_BOUNDS,
  );
  return { position, yaw: 0, pitch: FRONT_VIEW_PITCH, roll: 0 };
}

/** Hamilton product a * b (apply b first, then a). */
function multiplyQuat(a: Quat, b: Quat): Quat {
  return {
    x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
    y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
    z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
    w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
  };
}

/**
 * Build a unit look quaternion from a pose, Euler order YXZ: q = qY(yaw) * qX(pitch) * qZ(roll),
 * the same as Three.js `Quaternion.setFromEuler(new Euler(pitch, yaw, roll, 'YXZ'))`. With roll 0
 * the camera stays level. Non-finite angles are treated as 0 (pitch goes through `clampPitch`),
 * so the result is always a finite unit quaternion.
 */
export function poseToCameraQuaternion(pose: FreecamPose): Quat {
  const yaw = finiteOr0(pose.yaw);
  const pitch = clampPitch(pose.pitch);
  const roll = finiteOr0(pose.roll);
  const qYaw: Quat = { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) };
  const qPitch: Quat = { x: Math.sin(pitch / 2), y: 0, z: 0, w: Math.cos(pitch / 2) };
  const qRoll: Quat = { x: 0, y: 0, z: Math.sin(roll / 2), w: Math.cos(roll / 2) };
  return multiplyQuat(multiplyQuat(qYaw, qPitch), qRoll);
}

/**
 * Recover a pose (yaw, pitch, roll 0) and position from a plain camera snapshot, so entering
 * Freecam from the current camera does not jump. `quaternion` is normalised and decomposed with
 * the YXZ order used by `poseToCameraQuaternion` (same maths as Three.js
 * `Euler.setFromRotationMatrix(m, 'YXZ')`); any roll in the snapshot is dropped.
 *
 * The recovered pitch is clamped into the open pitch range (Requirement 5.4). Near straight up or
 * down (gimbal lock) yaw is read from the other matrix terms, as Three.js does. A non-finite or
 * zero-length quaternion is treated as identity (yaw 0, pitch 0), and a non-finite position
 * component becomes 0, so the returned pose is always finite.
 */
export function poseFromCamera(snapshot: {
  readonly position: Vec3;
  readonly quaternion: Quat;
}): FreecamPose {
  const position: Vec3 = {
    x: finiteOr0(snapshot.position.x),
    y: finiteOr0(snapshot.position.y),
    z: finiteOr0(snapshot.position.z),
  };

  const q = snapshot.quaternion;
  const length = Math.hypot(q.x, q.y, q.z, q.w);
  if (!Number.isFinite(length) || length === 0) {
    return { position, yaw: 0, pitch: 0, roll: 0 };
  }
  const x = q.x / length;
  const y = q.y / length;
  const z = q.z / length;
  const w = q.w / length;

  // Rotation-matrix terms used by the YXZ decomposition (row, column).
  const m11 = 1 - 2 * (y * y + z * z);
  const m13 = 2 * (x * z + w * y);
  const m23 = 2 * (y * z - w * x);
  const m31 = 2 * (x * z - w * y);
  const m33 = 1 - 2 * (x * x + y * y);

  const pitch = Math.asin(Math.min(Math.max(-m23, -1), 1));
  const yaw = Math.abs(m23) < 0.9999999 ? Math.atan2(m13, m33) : Math.atan2(-m31, m11);
  return { position, yaw: finiteOr0(yaw), pitch: clampPitch(pitch), roll: 0 };
}
