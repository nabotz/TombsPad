// Spider 3D model - procedural geometry, drawn for the top-down camera.
// The camera looks straight down from (0, 10, 0) with screen up = world -z, so the spider is drawn
// to be read from above: a round abdomen at the back (-z) with a faint hourglass on top and a
// lighter rim around its edge, a smaller cephalothorax at the front (+z) carrying a cluster of
// green eyes (two big, six tiny), and eight jointed legs fanning out from the cephalothorax, the
// front pairs reaching forward and the back pairs backward. Each leg is near-black with a lighter
// highlight along its top, so the eight spokes read against the dark board. Forward is +z, so the
// heading CreatureRenderer sets turns the eyes the way the critter walks.

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const DEG = Math.PI / 180;
const UP = new THREE.Vector3(0, 1, 0);

// ----- Colours -----
// Measured with luminance.ts under DEFAULT_LIGHTING (lit colour at n = +y, upper bound over all
// normals, WCAG contrast against the background 0x0d0d1a). Every upper bound stays far below
// IDLE_LIMIT 0.9, so nothing blooms while idle:
// - body and legs: lit 0x0e0914, contrast 1.02, bound 0.0035 (near-black, as before)
// - rim: emissive alone contrast 5.43; lit 0x9389be, contrast 6.01, bound 0.279
// - hourglass: lit 0x4d416c, contrast 2.11, bound 0.066 (faint on purpose)
// - eyes: lit 0x31db5b, contrast 10.44, bound 0.519

/** Near-black chitin for the cephalothorax, abdomen and legs. */
const BODY_COLOR = 0x15121c;
/** Lighter violet-grey rim along the leg tops and the abdomen edge. */
const RIM_COLOR = 0x4a4460;
/** The rim's own emissive contrasts at least 3:1 against the background (Requirement 10.6). */
const RIM_EMISSIVE = 0x8a82b2;
const RIM_EMISSIVE_INTENSITY = 1;
/** Faint hourglass on top of the abdomen: lighter than the body, dimmer than the rim. */
const MARKING_COLOR = 0x2a2538;
const MARKING_EMISSIVE = 0x463c64;
const MARKING_EMISSIVE_INTENSITY = 1;
/** Green eye glow, bright enough to read from above, under the idle limit. */
const EYE_COLOR = 0x0b1f10;
const EYE_EMISSIVE = 0x39ff6a;
const EYE_EMISSIVE_INTENSITY = 0.7;

// ----- Body -----

/** Cephalothorax: the smaller front body, an ellipsoid slightly longer than wide. */
const HEAD_RADII = { x: 0.1, y: 0.07, z: 0.11 } as const;
const HEAD_Y = 0.16;
const HEAD_Z = 0.03;
/** Abdomen: round from above (one radius on x and z), flattened on y. */
const ABDOMEN_RADIUS = 0.155;
const ABDOMEN_HALF_HEIGHT = 0.115;
const ABDOMEN_Y = 0.18;
/** Overlaps the back of the cephalothorax a little, so the two meet in a narrow waist. */
const ABDOMEN_Z = -0.21;

/**
 * The abdomen rim: a flat ring a little above the equator, from just inside the abdomen surface
 * at that height to just outside the equator. From above it reads as a light band on the
 * abdomen's outline.
 */
const RIM_RING_LIFT = 0.05;
const RIM_RING_OVERHANG = 0.018;
const RIM_RING_SEGMENTS = 32;

// ----- Eyes (positions on the cephalothorax, relative to its centre; mirrored on x) -----

interface EyeSpec {
  readonly x: number;
  readonly z: number;
  readonly radius: number;
  readonly big: boolean;
}

const EYES: readonly EyeSpec[] = [
  { x: 0.034, z: 0.072, radius: 0.032, big: true }, // front pair, the big ones
  { x: 0.075, z: 0.04, radius: 0.018, big: false }, // front corners
  { x: 0.026, z: 0.02, radius: 0.016, big: false }, // back row, inner
  { x: 0.066, z: -0.012, radius: 0.016, big: false }, // back row, outer
];
/** Eyes are domes: their height along the surface normal, as a fraction of their radius. */
const EYE_FLATTEN = 0.55;

// ----- Hourglass marking (on the abdomen top, relative to its centre, +z toward the head) -----

/** Two triangles tip to tip along the body axis, the back one larger. */
const MARKING_FRONT = { baseZ: 0.07, apexZ: 0.008, halfWidth: 0.04 } as const;
const MARKING_BACK = { baseZ: -0.085, apexZ: -0.008, halfWidth: 0.05 } as const;
/** Height of the marking above the analytic abdomen surface (the mesh's chords sit below it). */
const MARKING_LIFT = 0.006;
/** Times each marking triangle is split into four so it follows the abdomen's curve. */
const MARKING_SUBDIVISIONS = 2;

// ----- Legs -----

interface LegPair {
  /**
   * Azimuth of the hip on the cephalothorax and of the upper segment, in degrees from forward
   * (+z) toward the leg's own side.
   */
  readonly angle: number;
  /** Front pairs bend their lower segment forward, back pairs backward. */
  readonly bendForward: boolean;
}

/** Pairs 1 to 4, front to back. */
const LEG_PAIRS: readonly LegPair[] = [
  { angle: 38, bendForward: true },
  { angle: 72, bendForward: true },
  { angle: 108, bendForward: false },
  { angle: 142, bendForward: false },
];

/** Hips sit inside the cephalothorax, at this fraction of its radius, so no joint shows. */
const HIP_INSET = 0.75;
const HIP_Y = 0.15;
/** The knee stands this far above the hip: the upper segment angles out and up. */
const KNEE_RISE = 0.14;
/** Leg tips rest this high, above y = 0 by more than the tip's radius. */
const TIP_Y = 0.022;
/** Lengths on the XZ plane. Every leg has the same shape; only its azimuth differs. */
const UPPER_REACH = 0.14;
const LOWER_REACH = 0.18;
/** How far the lower segment turns, toward the front for pairs 1 and 2 and the back for 3 and 4. */
const LOWER_BEND = 18 * DEG;
/** Leg radii at the hip, knee and tip: thicker near the body, tapering to the tip. */
const HIP_RADIUS = 0.021;
const KNEE_RADIUS = 0.017;
const TIP_RADIUS = 0.011;
const LEG_SIDES = 5;
/** The rim strip floats just above the top of each segment, this many radii above its axis. */
const RIM_RAISE = 1.05;
/** Half the rim strip's width, in segment radii. */
const RIM_HALF_WIDTH = 0.8;
/** The strips run this many knee radii past the knee, so the highlight bends without a gap. */
const RIM_KNEE_OVERLAP = 1.2;

// ----- Animation -----
// Only the children move; the group transform belongs to CreatureRenderer.

/** Alternating tetrapod gait: L1, R2, L3, R4 swing against R1, L2, R3, L4. */
const GAIT_SPEED = 8; // rad/s
/** Fore-aft swing of each leg about its hip, in radians. */
const GAIT_SWING = 0.12;
/** Tip lift while a leg swings forward; upward only, so the tips never go below their rest. */
const GAIT_LIFT = 0.025;
/** A faster, smaller per-leg jitter on top of the gait: the nervous twitch. */
const TWITCH = 0.03;
const TWITCH_SPEED = 21; // rad/s
/** Body bob above the legs, peaking mid-beat; upward only. */
const BOB_HEIGHT = 0.015;

// Footprint (models.test.ts budget 0.85 on X and Z, measured with Box3.setFromObject):
// - x is set by the middle pairs' tips, up to 0.392 either side of the centre line mid-swing.
// - z runs from the front pair's tips (+0.392 at rest, +0.409 at the forward swing) to the back
//   of the abdomen rim (-0.383).
// - Over 20,000 animate frames the box stays within 0.772 on X and 0.792 on Z. The lowest point
//   is a leg tip's box, 0.017 above the grid, and the lift and bob only ever raise things.

/** One leg's upper and lower segment end points, in the leg's own frame (hip at the origin). */
interface LegPoints {
  readonly hip: THREE.Vector3;
  readonly knee: THREE.Vector3;
  readonly tip: THREE.Vector3;
}

/**
 * The shared leg shape in its own frame: outward along +x, the lower segment turned toward +z
 * (bend 1) or -z (bend -1). The leg root's rotation.y turns +x onto the leg's azimuth.
 */
function legPoints(bend: 1 | -1): LegPoints {
  const knee = new THREE.Vector3(UPPER_REACH, KNEE_RISE, 0);
  const tip = new THREE.Vector3(
    UPPER_REACH + LOWER_REACH * Math.cos(LOWER_BEND),
    TIP_Y - HIP_Y,
    bend * LOWER_REACH * Math.sin(LOWER_BEND),
  );
  return { hip: new THREE.Vector3(0, 0, 0), knee, tip };
}

/** A segment's frame: axis from p to q, normal across it toward +y, side = axis x normal. */
function segmentFrame(p: THREE.Vector3, q: THREE.Vector3) {
  const axis = q.clone().sub(p).normalize();
  const normal = UP.clone().addScaledVector(axis, -UP.dot(axis)).normalize();
  const side = new THREE.Vector3().crossVectors(axis, normal);
  return { axis, normal, side, length: p.distanceTo(q) };
}

/** A tapered, open-ended cylinder from p (radius rp) to q (radius rq). */
function createSegmentGeometry(
  p: THREE.Vector3,
  q: THREE.Vector3,
  rp: number,
  rq: number,
): THREE.BufferGeometry {
  const { axis, normal, side, length } = segmentFrame(p, q);
  const geometry = new THREE.CylinderGeometry(rq, rp, length, LEG_SIDES, 1, true);
  geometry.translate(0, length / 2, 0);
  geometry.applyMatrix4(new THREE.Matrix4().makeBasis(side, axis, normal).setPosition(p));
  return geometry;
}

/**
 * The rim highlight along the top of a segment: a flat strip that follows the taper, facing up
 * (its normal is the segment's normal), extended past p and q by the given lengths.
 */
function createStripGeometry(
  p: THREE.Vector3,
  q: THREE.Vector3,
  rp: number,
  rq: number,
  extendP: number,
  extendQ: number,
): THREE.BufferGeometry {
  const { axis, normal, side } = segmentFrame(p, q);
  const corner = (point: THREE.Vector3, radius: number, along: number, across: number) =>
    point
      .clone()
      .addScaledVector(axis, along)
      .addScaledVector(normal, radius * RIM_RAISE)
      .addScaledVector(side, across * radius * RIM_HALF_WIDTH);
  const a = corner(p, rp, -extendP, -1);
  const b = corner(p, rp, -extendP, 1);
  const c = corner(q, rq, extendQ, 1);
  const d = corner(q, rq, extendQ, -1);
  // (b - a) x (c - a) points along side x axis = normal, so both triangles face up.
  const positions = [a, b, c, a, c, d].flatMap((v) => [v.x, v.y, v.z]);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  return geometry;
}

/** The leg's two dark segments, merged: one geometry shared by every leg with this bend. */
function createLegGeometry(bend: 1 | -1): THREE.BufferGeometry {
  const { hip, knee, tip } = legPoints(bend);
  const upper = createSegmentGeometry(hip, knee, HIP_RADIUS, KNEE_RADIUS);
  const lower = createSegmentGeometry(knee, tip, KNEE_RADIUS, TIP_RADIUS);
  const merged = mergeGeometries([upper, lower]);
  upper.dispose();
  lower.dispose();
  return merged;
}

/** The leg's two rim strips, merged: one geometry shared by every leg with this bend. */
function createLegRimGeometry(bend: 1 | -1): THREE.BufferGeometry {
  const { hip, knee, tip } = legPoints(bend);
  const overlap = RIM_KNEE_OVERLAP * KNEE_RADIUS;
  const upper = createStripGeometry(hip, knee, HIP_RADIUS, KNEE_RADIUS, 0, overlap);
  const lower = createStripGeometry(knee, tip, KNEE_RADIUS, TIP_RADIUS, overlap, 0);
  const merged = mergeGeometries([upper, lower]);
  upper.dispose();
  lower.dispose();
  return merged;
}

/** Unit normal of the cephalothorax ellipsoid at a point given relative to its centre. */
function headNormal(x: number, y: number, z: number): THREE.Vector3 {
  return new THREE.Vector3(
    x / HEAD_RADII.x ** 2,
    y / HEAD_RADII.y ** 2,
    z / HEAD_RADII.z ** 2,
  ).normalize();
}

/**
 * All eight eyes merged into one geometry, in body coordinates: domes centred on the upper
 * surface of the cephalothorax, flattened along its normal so they show from above.
 */
function createEyesGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const rotation = new THREE.Quaternion();
  for (const spec of EYES) {
    for (const side of [-1, 1]) {
      const x = side * spec.x;
      const z = spec.z;
      const y = HEAD_RADII.y * Math.sqrt(1 - (x / HEAD_RADII.x) ** 2 - (z / HEAD_RADII.z) ** 2);
      rotation.setFromUnitVectors(UP, headNormal(x, y, z));
      const eye = spec.big ? new THREE.SphereGeometry(1, 8, 5) : new THREE.SphereGeometry(1, 5, 3);
      eye.scale(spec.radius, spec.radius * EYE_FLATTEN, spec.radius);
      eye.applyQuaternion(rotation);
      eye.translate(x, HEAD_Y + y, HEAD_Z + z);
      parts.push(eye);
    }
  }
  const merged = mergeGeometries(parts);
  for (const part of parts) part.dispose();
  return merged;
}

/** Height of the abdomen's upper surface above (x, z), both relative to the abdomen centre. */
function abdomenSurfaceY(x: number, z: number): number {
  const reach = (x * x + z * z) / (ABDOMEN_RADIUS * ABDOMEN_RADIUS);
  return ABDOMEN_Y + ABDOMEN_HALF_HEIGHT * Math.sqrt(Math.max(0, 1 - reach));
}

/** The abdomen rim ring, flat and facing up, a little above the equator. */
function createRimRingGeometry(): THREE.BufferGeometry {
  const lift = RIM_RING_LIFT / ABDOMEN_HALF_HEIGHT;
  const inner = ABDOMEN_RADIUS * Math.sqrt(1 - lift * lift) - 0.005;
  const ring = new THREE.RingGeometry(
    inner,
    ABDOMEN_RADIUS + RIM_RING_OVERHANG,
    RIM_RING_SEGMENTS,
    1,
  );
  ring.rotateX(-Math.PI / 2);
  ring.translate(0, ABDOMEN_Y + RIM_RING_LIFT, ABDOMEN_Z);
  return ring;
}

type Point = readonly [number, number];
type Triangle = readonly [Point, Point, Point];

/** Split every triangle into four at its edge midpoints, `levels` times. */
function subdivide(triangles: readonly Triangle[], levels: number): Triangle[] {
  const mid = (a: Point, b: Point): Point => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  let current: Triangle[] = [...triangles];
  for (let level = 0; level < levels; level++) {
    const next: Triangle[] = [];
    for (const [a, b, c] of current) {
      const ab = mid(a, b);
      const bc = mid(b, c);
      const ca = mid(c, a);
      next.push([a, ab, ca], [ab, b, bc], [ca, bc, c], [ab, bc, ca]);
    }
    current = next;
  }
  return current;
}

/**
 * The hourglass, laid onto the abdomen top MARKING_LIFT above its surface and wound to face up.
 * Points are [x, z] relative to the abdomen centre.
 */
function createMarkingGeometry(): THREE.BufferGeometry {
  const front = MARKING_FRONT;
  const back = MARKING_BACK;
  const triangles: Triangle[] = [
    [
      [0, front.apexZ],
      [-front.halfWidth, front.baseZ],
      [front.halfWidth, front.baseZ],
    ],
    [
      [0, back.apexZ],
      [-back.halfWidth, back.baseZ],
      [back.halfWidth, back.baseZ],
    ],
  ];
  const positions: number[] = [];
  for (const [a, b, c] of subdivide(triangles, MARKING_SUBDIVISIONS)) {
    // y component of (b - a) x (c - a): positive when the triangle faces +y.
    const turn = (b[1] - a[1]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[1] - a[1]);
    const ordered = turn > 0 ? [a, b, c] : [a, c, b];
    for (const [x, z] of ordered) {
      positions.push(x, abdomenSurfaceY(x, z) + MARKING_LIFT, ABDOMEN_Z + z);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  return geometry;
}

interface Leg {
  /** Pivot at the hip: rotation.y is the leg's heading plus the twitch, position.y the lift. */
  readonly root: THREE.Group;
  /** +1 on the spider's left (+x, since it faces +z), -1 on its right. */
  readonly side: 1 | -1;
  readonly restYaw: number;
  /** 0 for L1, R2, L3, R4 and PI for R1, L2, R3, L4. */
  readonly gaitPhase: number;
  readonly twitchPhase: number;
}

/**
 * Create a spider creature model.
 *
 * Every material is created here, per call: CreatureRenderer's note pulse writes the emissive of
 * each critter's own materials, so a shared material would light every spider at once. The
 * geometries are shared inside one model only: the eight legs use two leg shapes (bent forward or
 * backward), each one dark geometry plus one rim geometry.
 *
 * The group's own transform belongs to CreatureRenderer (cell position, heading, hop).
 * `userData.animate(time, beatProgress)` only moves children: the legs twitch in an alternating
 * gait over `time`, and the body bobs above them over `beatProgress`.
 *
 * @returns THREE.Group named 'spider' with forward +z, resting on y >= 0
 */
export function createSpider(): THREE.Group {
  const spider = new THREE.Group();
  spider.name = 'spider';

  const bodyMaterial = new THREE.MeshStandardMaterial({ color: BODY_COLOR });
  const rimMaterial = new THREE.MeshStandardMaterial({
    color: RIM_COLOR,
    emissive: RIM_EMISSIVE,
    emissiveIntensity: RIM_EMISSIVE_INTENSITY,
  });
  const markingMaterial = new THREE.MeshStandardMaterial({
    color: MARKING_COLOR,
    emissive: MARKING_EMISSIVE,
    emissiveIntensity: MARKING_EMISSIVE_INTENSITY,
  });
  const eyeMaterial = new THREE.MeshStandardMaterial({
    color: EYE_COLOR,
    emissive: EYE_EMISSIVE,
    emissiveIntensity: EYE_EMISSIVE_INTENSITY,
  });

  // Inner body: cephalothorax, abdomen, eyes, rim ring and marking, carrying the bob.
  const body = new THREE.Group();
  body.name = 'spider-body';
  spider.add(body);

  const headGeometry = new THREE.SphereGeometry(1, 10, 7);
  headGeometry.scale(HEAD_RADII.x, HEAD_RADII.y, HEAD_RADII.z);
  const head = new THREE.Mesh(headGeometry, bodyMaterial);
  head.name = 'spider-cephalothorax';
  head.position.set(0, HEAD_Y, HEAD_Z);
  body.add(head);

  const abdomenGeometry = new THREE.SphereGeometry(ABDOMEN_RADIUS, 12, 8);
  abdomenGeometry.scale(1, ABDOMEN_HALF_HEIGHT / ABDOMEN_RADIUS, 1);
  const abdomen = new THREE.Mesh(abdomenGeometry, bodyMaterial);
  abdomen.name = 'spider-abdomen';
  abdomen.position.set(0, ABDOMEN_Y, ABDOMEN_Z);
  abdomen.castShadow = true;
  body.add(abdomen);

  const rimRing = new THREE.Mesh(createRimRingGeometry(), rimMaterial);
  rimRing.name = 'spider-abdomen-rim';
  body.add(rimRing);

  const marking = new THREE.Mesh(createMarkingGeometry(), markingMaterial);
  marking.name = 'spider-marking';
  body.add(marking);

  const eyes = new THREE.Mesh(createEyesGeometry(), eyeMaterial);
  eyes.name = 'spider-eyes';
  body.add(eyes);

  // Legs: not part of the body group, so the bob lifts the body above planted tips. The hips stay
  // hidden inside the cephalothorax through the whole bob.
  const bentPlusZ = { segments: createLegGeometry(1), rim: createLegRimGeometry(1) };
  const bentMinusZ = { segments: createLegGeometry(-1), rim: createLegRimGeometry(-1) };
  const legs: Leg[] = [];
  LEG_PAIRS.forEach((pair, index) => {
    for (const side of [1, -1] as const) {
      const angle = pair.angle * DEG;
      // The leg frame's +z is forward on the left side (+x) and backward on the right.
      const shape = (pair.bendForward ? side : -side) > 0 ? bentPlusZ : bentMinusZ;
      const root = new THREE.Group();
      root.name = `spider-leg-${side > 0 ? 'L' : 'R'}${index + 1}`;
      root.position.set(
        side * HIP_INSET * HEAD_RADII.x * Math.sin(angle),
        HIP_Y,
        HEAD_Z + HIP_INSET * HEAD_RADII.z * Math.cos(angle),
      );
      // rotation.y turns the leg frame's +x onto azimuth `angle` on this side.
      const restYaw = side * angle - Math.PI / 2;
      root.rotation.y = restYaw;

      const leg = new THREE.Mesh(shape.segments, bodyMaterial);
      leg.name = `${root.name}-segments`;
      root.add(leg);
      const rim = new THREE.Mesh(shape.rim, rimMaterial);
      rim.name = `${root.name}-rim`;
      root.add(rim);
      spider.add(root);

      // Tetrapod gait groups: L1, R2, L3, R4 against R1, L2, R3, L4.
      const groupA = (index % 2 === 0) === side > 0;
      legs.push({
        root,
        side,
        restYaw,
        gaitPhase: groupA ? 0 : Math.PI,
        twitchPhase: index * 1.9 + (side > 0 ? 0 : 0.8),
      });
    }
  });

  // Called by CreatureRenderer each frame with (time in seconds, beatProgress 0..1). Moves only
  // children and writes no material, so the note pulse owns every emissive. Deterministic: reads
  // only its arguments.
  spider.userData.animate = (time: number, beatProgress: number) => {
    const t = Number.isFinite(time) ? time : 0;
    const beat = Number.isFinite(beatProgress) ? Math.min(Math.max(beatProgress, 0), 1) : 0;

    // Body bob, upward only: 0 at the beat ends, where the renderer's hop lands.
    body.position.y = BOB_HEIGHT * Math.sin(Math.PI * beat);

    for (const leg of legs) {
      const phase = GAIT_SPEED * t + leg.gaitPhase;
      // A forward swing turns the left legs toward +z with a negative yaw, the right legs with a
      // positive one; the leg lifts only while it swings forward (cos > 0).
      const swing = -leg.side * GAIT_SWING * Math.sin(phase);
      const twitch = TWITCH * Math.sin(TWITCH_SPEED * t + leg.twitchPhase);
      leg.root.rotation.y = leg.restYaw + swing + twitch;
      leg.root.position.y = HIP_Y + GAIT_LIFT * Math.max(0, Math.cos(phase));
    }
  };

  return spider;
}
