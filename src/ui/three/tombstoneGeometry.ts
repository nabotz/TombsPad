import * as THREE from 'three';

/**
 * Shared headstone geometry for the HUD_3D Tombstone_Views (Requirements 7.1, 7.2, 7.3).
 *
 * The body follows the grave profile in `src/render/scene/spookyStage.ts` (flat base, straight
 * sides, a quadratic shoulder on each side and a cubic arch over the head), scaled up and made
 * taller so a fader and a button row fit on the face. The plinth is a low, wider block under it.
 *
 * Local frame of both geometries (world units):
 * - origin at the bottom-centre of the front face;
 * - the base lies on y = 0 and the shape grows to +y;
 * - the front face lies on z = 0 and the stone extends into -z (towards the back);
 * - the outer silhouette equals the profile exactly (`bevelOffset = -bevelSize`), so widths and
 *   heights below are the outer size including the bevel.
 *
 * Each geometry is built on first request and the same instance is returned afterwards, so all
 * four tombstones share one body and one plinth. Nothing THREE is created at import time.
 */

/** Outer width of the body at its straight sides. */
export const TOMBSTONE_BODY_WIDTH = 2.18;
/** Height of the top of the straight sides, where each shoulder curve starts. */
export const TOMBSTONE_SIDE_HEIGHT = 2.5;
/** Height of the shoulder points, where the head arch starts. */
export const TOMBSTONE_SHOULDER_HEIGHT = 2.68;
/** Horizontal distance from each outer side in to its shoulder point. */
export const TOMBSTONE_SHOULDER_INSET = 0.28;
/** Rise of the head arch's crown above the shoulder points. */
export const TOMBSTONE_HEAD_ARCH = 0.26;
/** Outer height of the body, base to crown. */
export const TOMBSTONE_BODY_HEIGHT = TOMBSTONE_SHOULDER_HEIGHT + TOMBSTONE_HEAD_ARCH;
/** Bevel on the body edges (Requirement 7.2: at most 0.06). Matches the graves. */
export const TOMBSTONE_BEVEL_SIZE = 0.06;
export const TOMBSTONE_BEVEL_THICKNESS = 0.055;
/** Extrusion depth of the body, not counting the bevel on the front and back. */
export const TOMBSTONE_BODY_DEPTH = 0.28;
/** Front-to-back thickness of the body including both bevels; the back face is at -this. */
export const TOMBSTONE_BODY_TOTAL_DEPTH = TOMBSTONE_BODY_DEPTH + 2 * TOMBSTONE_BEVEL_THICKNESS;

/** Outer width and height of the plinth. */
export const PLINTH_WIDTH = TOMBSTONE_BODY_WIDTH + 0.26;
export const PLINTH_HEIGHT = 0.24;
/** How far the plinth sticks out in front of (and behind) the body. */
export const PLINTH_OVERHANG = 0.14;
/** Bevel on the plinth edges (Requirement 7.2: at most 0.06). */
export const PLINTH_BEVEL_SIZE = 0.045;
export const PLINTH_BEVEL_THICKNESS = 0.04;
/** Front-to-back thickness of the plinth including both bevels; the back face is at -this. */
export const PLINTH_TOTAL_DEPTH = TOMBSTONE_BODY_TOTAL_DEPTH + 2 * PLINTH_OVERHANG;
/** Extrusion depth of the plinth, not counting the bevel on the front and back. */
export const PLINTH_DEPTH = PLINTH_TOTAL_DEPTH - 2 * PLINTH_BEVEL_THICKNESS;

/**
 * Where the body's origin sits in the plinth's local frame: on the plinth top, set back by the
 * overhang so the body is centred front to back on the plinth.
 */
export const TOMBSTONE_BODY_ON_PLINTH = { x: 0, y: PLINTH_HEIGHT, z: -PLINTH_OVERHANG } as const;

/** Modest tessellation for phone performance; the graves use 9 curve and 2 bevel segments. */
export const TOMBSTONE_CURVE_SEGMENTS = 8;
export const TOMBSTONE_BEVEL_SEGMENTS = 2;

let bodyGeometry: THREE.ExtrudeGeometry | null = null;
let plinthGeometry: THREE.ExtrudeGeometry | null = null;

/** The headstone profile: flat base, straight sides, shoulders and a curved head. */
export function createTombstoneProfile(): THREE.Shape {
  const half = TOMBSTONE_BODY_WIDTH / 2;
  const shoulderX = half - TOMBSTONE_SHOULDER_INSET;
  const shoulderRise = TOMBSTONE_SHOULDER_HEIGHT - TOMBSTONE_SIDE_HEIGHT;
  // Same control placement as the grave profile: the shoulder control sits 78% up the rise on
  // the outer side; the arch controls sit at 75% of the shoulder x, and a cubic with both control
  // points at height c peaks at 0.75 * c, so c = arch / 0.75 puts the crown at the arch height.
  const shoulderCtrlY = TOMBSTONE_SIDE_HEIGHT + shoulderRise * 0.78;
  const archCtrlX = shoulderX * 0.75;
  const archCtrlY = TOMBSTONE_SHOULDER_HEIGHT + TOMBSTONE_HEAD_ARCH / 0.75;

  const profile = new THREE.Shape();
  profile.moveTo(-half, 0);
  profile.lineTo(-half, TOMBSTONE_SIDE_HEIGHT);
  profile.quadraticCurveTo(-half, shoulderCtrlY, -shoulderX, TOMBSTONE_SHOULDER_HEIGHT);
  profile.bezierCurveTo(
    -archCtrlX,
    archCtrlY,
    archCtrlX,
    archCtrlY,
    shoulderX,
    TOMBSTONE_SHOULDER_HEIGHT,
  );
  profile.quadraticCurveTo(half, shoulderCtrlY, half, TOMBSTONE_SIDE_HEIGHT);
  profile.lineTo(half, 0);
  profile.closePath();
  return profile;
}

function createPlinthProfile(): THREE.Shape {
  const half = PLINTH_WIDTH / 2;
  const profile = new THREE.Shape();
  profile.moveTo(-half, 0);
  profile.lineTo(-half, PLINTH_HEIGHT);
  profile.lineTo(half, PLINTH_HEIGHT);
  profile.lineTo(half, 0);
  profile.closePath();
  return profile;
}

function extrude(
  shape: THREE.Shape,
  depth: number,
  bevelSize: number,
  bevelThickness: number,
): THREE.ExtrudeGeometry {
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelSize,
    bevelThickness,
    // Pull the bevel inwards so the outer silhouette is the profile itself and the base stays on y = 0.
    bevelOffset: -bevelSize,
    bevelSegments: TOMBSTONE_BEVEL_SEGMENTS,
    curveSegments: TOMBSTONE_CURVE_SEGMENTS,
  });
  // ExtrudeGeometry spans z = -bevelThickness .. depth + bevelThickness; move the front face to z = 0.
  geometry.translate(0, 0, -(depth + bevelThickness));
  geometry.computeBoundingBox();
  return geometry;
}

/** The shared tombstone body geometry, built once and cached. */
export function getTombstoneBodyGeometry(): THREE.ExtrudeGeometry {
  bodyGeometry ??= extrude(
    createTombstoneProfile(),
    TOMBSTONE_BODY_DEPTH,
    TOMBSTONE_BEVEL_SIZE,
    TOMBSTONE_BEVEL_THICKNESS,
  );
  return bodyGeometry;
}

/** Front slab with openings through the mesh for the recessed controls. */
export function createTombstoneFaceGeometry(
  openings: readonly { x: number; y: number; w: number; h: number }[],
): THREE.ExtrudeGeometry {
  const shape = createTombstoneProfile();
  for (const { x, y, w, h } of openings) {
    const left = x - w / 2;
    const right = x + w / 2;
    const bottom = y - h / 2;
    const top = y + h / 2;
    const corner = Math.min(0.048, h / 3, w / 3);
    const hole = new THREE.Path();
    hole.moveTo(left + corner, bottom);
    hole.lineTo(right - corner, bottom);
    hole.quadraticCurveTo(right, bottom, right, bottom + corner);
    hole.lineTo(right, top - corner);
    hole.quadraticCurveTo(right, top, right - corner, top);
    hole.lineTo(left + corner, top);
    hole.quadraticCurveTo(left, top, left, top - corner);
    hole.lineTo(left, bottom + corner);
    hole.quadraticCurveTo(left, bottom, left + corner, bottom);
    hole.closePath();
    shape.holes.push(hole);
  }
  const geometry = extrude(shape, 0.11, 0.035, 0.042);
  const positions = geometry.attributes.position;
  const uv = geometry.attributes.uv;
  // The flat lids use the carved texture. Leave the extruded bevel and recess wall UVs intact.
  for (const { start, count, materialIndex } of geometry.groups) {
    if (materialIndex !== 0) continue;
    for (let i = start; i < start + count; i++) {
      uv.setXY(
        i,
        0.5 + positions.getX(i) / TOMBSTONE_BODY_WIDTH,
        positions.getY(i) / TOMBSTONE_BODY_HEIGHT,
      );
    }
  }
  const colors = new Float32Array(positions.count * 3);
  const tint = new THREE.Color();
  const wornCrown = new THREE.Color().setRGB(1.18, 1.13, 1.07);
  const moss = new THREE.Color().setRGB(0.69, 0.83, 0.59);
  for (let i = 0; i < positions.count; i++) {
    const x = positions.getX(i);
    const y = positions.getY(i);
    const crown = THREE.MathUtils.smoothstep(y, 1.7, 2.8);
    const foot = 1 - THREE.MathUtils.smoothstep(y, 0.05, 0.65);
    const edge = THREE.MathUtils.smoothstep(Math.abs(x), 0.42, 1.05);
    tint
      .setRGB(1, 1, 1)
      .lerp(wornCrown, crown)
      .lerp(moss, foot * edge);
    tint.toArray(colors, i * 3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geometry;
}

/** The shared plinth geometry, built once and cached. */
export function getPlinthGeometry(): THREE.ExtrudeGeometry {
  plinthGeometry ??= extrude(
    createPlinthProfile(),
    PLINTH_DEPTH,
    PLINTH_BEVEL_SIZE,
    PLINTH_BEVEL_THICKNESS,
  );
  return plinthGeometry;
}

/** Dispose the cached geometries and reset the cache; the next getter call builds new ones. */
export function disposeTombstoneGeometry(): void {
  bodyGeometry?.dispose();
  plinthGeometry?.dispose();
  bodyGeometry = null;
  plinthGeometry = null;
}
