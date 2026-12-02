// Bat 3D model - procedural geometry, drawn for the top-down camera.
// The camera looks straight down from (0, 10, 0) with screen up = world -z, so the bat is laid out
// on the XZ plane. From above it reads as the classic bat silhouette: two membrane wings spread
// left and right (X) with scalloped trailing edges and two finger bones fanning from each wrist, a
// small dark body in the middle, and at the front (+z, the forward axis) a head with two pointed
// ears and two glowing red eyes on top. A lighter violet-grey rim runs along each wing's outer edge
// and forms the ears, so the dark bat stands out against the dark background. The wings flap by
// rolling about the body's z axis at the shoulder, so from above the span shortens and lengthens.

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** A point on the XZ plane, [x, z]. */
type Point = readonly [number, number];
type Triangle = readonly [Point, Point, Point];

// ----- Colours -----
// Measured under DEFAULT_LIGHTING with luminance.ts (lit colour at n = +y, upper bound over all
// normals, which must stay below IDLE_LIMIT 0.9; contrast is WCAG against the background
// 0x0d0d1a). Body and membrane stay dark, as bats are (lit 0x221524 and 0x2b1e38). The rim's
// emissive alone contrasts 3.42:1 with the background (Requirement 10.6, at least 3:1), and lit it
// is 0x8672ac at 4.61:1. The eyes light to 0xf62929 (4.84:1). The highest upper bound is the
// eyes' 0.215, far below IDLE_LIMIT, so nothing on the bat blooms while idle.

/** Fur on the body and head: near-black with a warm tint. */
const FUR_COLOR = 0x2e2430;
/** Wing membrane: dark violet, a little lighter than the fur so the wings read as a surface. */
const MEMBRANE_COLOR = 0x3a3048;
/** Finger bones: between the membrane and the rim, so the outline stays the strongest line. */
const BONE_COLOR = 0x4a4060;
const BONE_EMISSIVE = 0x504070;
const BONE_EMISSIVE_INTENSITY = 0.35;
/** Rim along the wing edges, also used for the ears: a lighter violet-grey. */
const RIM_COLOR = 0x6a6088;
const RIM_EMISSIVE = 0x9080b8;
const RIM_EMISSIVE_INTENSITY = 0.55;
/** Eyes: a dark red albedo lit from within by a red glow that stays below the bloom line. */
const EYE_COLOR = 0x3a0808;
const EYE_EMISSIVE = 0xff2a2a;
const EYE_EMISSIVE_INTENSITY = 0.9;

// ----- Body and head (the fur) -----

/** Body: an ellipsoid, longer along z, centred a little behind the origin. */
const BODY_RADII = { x: 0.075, y: 0.06, z: 0.11 } as const;
const BODY_Y = 0.27;
const BODY_Z = -0.01;
/** Head: a sphere flattened on y, overlapping the front of the body. */
const HEAD_RADIUS = 0.068;
const HEAD_FLATTEN = 0.85;
const HEAD_Y = 0.29;
const HEAD_Z = 0.13;

// ----- Eyes (top of the head, near the front) -----

const EYE_RADIUS = 0.023;
const EYE_OFFSET_X = 0.028; // either side of the centre line
const EYE_OFFSET_Z = 0.03; // forward of the head centre
/** Raise the eye centres above the head surface so the whole disc shows from above. */
const EYE_LIFT = 0.006;

// ----- Ears (pointed cones toward +z, splayed outward and tilted up) -----

const EAR_RADIUS = 0.03;
const EAR_LENGTH = 0.12;
const EAR_BASE_X = 0.042;
const EAR_BASE_Z = HEAD_Z - 0.015;
/** How deep the ear base sinks into the head, so no gap shows where they meet. */
const EAR_SINK = 0.012;
/** Upward tilt from the XZ plane, radians. */
const EAR_LIFT = 0.45;
/** Outward turn from +z, radians. */
const EAR_SPLAY = 0.45;

// ----- Wings -----
// The right wing is drawn in its own space: origin at the shoulder hinge, x outward, z forward.
// The left wing is the mirror image (x -> -x).

/** Shoulder hinge of the right wing, in the body group. The left hinge is at -x. */
const SHOULDER_X = 0.04;
const SHOULDER_Y = 0.28;
const SHOULDER_Z = 0.03;

/** The wrist, where the finger bones fan out. */
const WRIST: Point = [0.15, 0.118];
/** Leading edge from the root (tucked under the body) out to the wrist and on toward the tip. */
const LEADING_EDGE: readonly Point[] = [
  [0, 0.05],
  [0.05, 0.085],
  [0.1, 0.108],
  WRIST,
  [0.22, 0.105],
  [0.29, 0.08],
];
/** The wing tip (end of the third finger) and the tips of the fourth and fifth fingers. */
const FINGER_TIPS: readonly Point[] = [
  [0.37, 0.035],
  [0.315, -0.105],
  [0.195, -0.17],
];
/** Where the trailing edge meets the body again, behind the root of the leading edge. */
const ROOT_BACK: Point = [0, -0.09];
/**
 * How far each scallop of the trailing edge bows in toward the wrist, as a fraction of the way
 * from the chord's midpoint to the wrist: tip to 4th finger, 4th to 5th, 5th to the body.
 */
const SCALLOP_DEPTH: readonly number[] = [0.4, 0.4, 0.3];
/** Points inside each scallop, between its two ends. */
const SCALLOP_SAMPLES = 5;

/** Rim width, measured inward from the outline, so the rim never widens the footprint. */
const RIM_WIDTH = 0.022;
/** Longest miter at a sharp corner (the wing tip), as a multiple of RIM_WIDTH. */
const RIM_MITER_LIMIT = 2.5;
/** Height of the bones and the rim above the membrane, so they draw over it. */
const BONE_LIFT = 0.002;
const RIM_LIFT = 0.004;
/** Finger bones taper from the wrist to just short of their tip. */
const BONE_BASE_HALF_WIDTH = 0.008;
const BONE_TIP_HALF_WIDTH = 0.005;
const BONE_REACH = 0.9;

// ----- Animation -----
// Only the children move; the group transform belongs to CreatureRenderer.

/** Base wingbeat, rad/s: 3.5 flaps per second. */
const FLAP_SPEED = 7 * Math.PI;
/** Wing angle about which the flap swings: a little above flat, radians. */
const FLAP_CENTER = 0.3;
/** Half the flap swing at rest, radians. */
const FLAP_SWING = 0.45;
/** Extra swing at the peak of the beat kick, as a fraction of FLAP_SWING. */
const KICK_BOOST = 0.35;
/** Body bob, upward only: highest when the wings are at the bottom of the stroke. */
const BOB_HEIGHT = 0.02;

// Footprint (models.test.ts budget 0.85 on X and Z):
// - x is widest with the wings flat: 2 * (SHOULDER_X 0.04 + tip 0.37) = 0.82. Every other wing
//   point, the rim's inner edge and the bones lie inside the outline; the flap only rolls the
//   wings about z, which shortens their reach on x (cos of the angle) and never lengthens it.
// - z runs from the ear tips, 0.115 + 0.12 * cos²(0.45) = 0.212, to the fifth finger tip,
//   0.03 - 0.17 = -0.14: 0.352. The flap and the bob never move anything on z.
// - The lowest point is a wing tip at the bottom of the strongest stroke:
//   angle 0.3 - 0.45 * 1.35 = -0.3075 rad, so 0.28 - 0.37 * sin(0.3075) = 0.168 > 0.

/** Point on the quadratic Bezier a -> b with control c, at s in [0, 1]. */
function bezier(a: Point, c: Point, b: Point, s: number): Point {
  const u = 1 - s;
  return [
    u * u * a[0] + 2 * u * s * c[0] + s * s * b[0],
    u * u * a[1] + 2 * u * s * c[1] + s * s * b[1],
  ];
}

/**
 * The right wing's outline in wing space, from the root of the leading edge, out along the
 * leading edge to the tip, then back along the scalloped trailing edge to the body.
 * Each scallop is a quadratic Bezier between two finger tips, bowed in toward the wrist.
 */
function wingOutline(): Point[] {
  const outline: Point[] = [...LEADING_EDGE];
  const ends: Point[] = [...FINGER_TIPS, ROOT_BACK];
  outline.push(ends[0]);
  for (let i = 0; i + 1 < ends.length; i++) {
    const a = ends[i];
    const b = ends[i + 1];
    const mx = (a[0] + b[0]) / 2;
    const mz = (a[1] + b[1]) / 2;
    const depth = SCALLOP_DEPTH[i];
    const control: Point = [mx + (WRIST[0] - mx) * depth, mz + (WRIST[1] - mz) * depth];
    for (let k = 1; k <= SCALLOP_SAMPLES; k++) {
      outline.push(bezier(a, control, b, k / (SCALLOP_SAMPLES + 1)));
    }
    outline.push(b);
  }
  return outline;
}

/** The membrane: the outline filled in (ear-clipping, since the scallops make it concave). */
function membraneTriangles(outline: readonly Point[]): Triangle[] {
  const contour = outline.map(([x, z]) => new THREE.Vector2(x, z));
  return THREE.ShapeUtils.triangulateShape(contour, []).map(
    ([a, b, c]) => [outline[a], outline[b], outline[c]] as const,
  );
}

/**
 * A ribbon RIM_WIDTH wide along an open path, on the inner side of the wing. Walking the outline
 * from the leading edge's root to the trailing edge's end, the inside is on the right, so a
 * segment (dx, dz) has the inward normal (dz, -dx). Each inner point is offset along the
 * bisector of its two segments' normals, with the miter capped at the wing tip.
 */
function rimTriangles(path: readonly Point[]): Triangle[] {
  const normals: Point[] = [];
  for (let i = 0; i + 1 < path.length; i++) {
    const dx = path[i + 1][0] - path[i][0];
    const dz = path[i + 1][1] - path[i][1];
    const length = Math.hypot(dx, dz);
    normals.push([dz / length, -dx / length]);
  }
  const inner: Point[] = path.map((point, i) => {
    const before = normals[Math.max(i - 1, 0)];
    const after = normals[Math.min(i, normals.length - 1)];
    const sx = before[0] + after[0];
    const sz = before[1] + after[1];
    // The outline never doubles back on itself, so the two normals never cancel out.
    const length = Math.hypot(sx, sz);
    const nx = sx / length;
    const nz = sz / length;
    const cos = nx * after[0] + nz * after[1];
    const reach = Math.min(RIM_WIDTH / Math.max(cos, 1e-6), RIM_MITER_LIMIT * RIM_WIDTH);
    return [point[0] + nx * reach, point[1] + nz * reach];
  });
  const triangles: Triangle[] = [];
  for (let i = 0; i + 1 < path.length; i++) {
    triangles.push([path[i], path[i + 1], inner[i + 1]], [path[i], inner[i + 1], inner[i]]);
  }
  return triangles;
}

/** A flat strip from `from` toward `to`, BONE_REACH of the way, tapering as it goes. */
function boneTriangles(from: Point, to: Point): Triangle[] {
  const end: Point = [
    from[0] + (to[0] - from[0]) * BONE_REACH,
    from[1] + (to[1] - from[1]) * BONE_REACH,
  ];
  const dx = end[0] - from[0];
  const dz = end[1] - from[1];
  const length = Math.hypot(dx, dz);
  const px = -dz / length;
  const pz = dx / length;
  const side = (p: Point, half: number, sign: number): Point => [
    p[0] + sign * px * half,
    p[1] + sign * pz * half,
  ];
  const a = side(from, BONE_BASE_HALF_WIDTH, 1);
  const b = side(end, BONE_TIP_HALF_WIDTH, 1);
  const c = side(end, BONE_TIP_HALF_WIDTH, -1);
  const d = side(from, BONE_BASE_HALF_WIDTH, -1);
  return [
    [a, b, c],
    [a, c, d],
  ];
}

/** The triangles mirrored to the left side (x -> -x). */
function mirror(triangles: readonly Triangle[]): Triangle[] {
  const flip = ([x, z]: Point): Point => [-x, z];
  return triangles.map(([a, b, c]) => [flip(a), flip(b), flip(c)] as const);
}

/**
 * Flat triangles on the plane at height y, each wound to face up (+y, toward the camera), so a
 * mirrored wing keeps its front faces. Zero-area slivers are dropped.
 */
function createFlatGeometry(triangles: readonly Triangle[], y: number): THREE.BufferGeometry {
  const positions: number[] = [];
  for (const [a, b, c] of triangles) {
    // y component of (b - a) x (c - a): positive when the triangle faces +y.
    const turn = (b[1] - a[1]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[1] - a[1]);
    if (Math.abs(turn) < 1e-12) continue;
    const ordered = turn > 0 ? [a, b, c] : [a, c, b];
    for (const [x, z] of ordered) positions.push(x, y, z);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  return geometry;
}

/** Merge geometries that share their attributes into one, and free the parts. */
function merge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const merged = mergeGeometries(parts);
  for (const part of parts) part.dispose();
  if (!merged) throw new Error('createBat: could not merge geometries');
  return merged;
}

/** Height of the head's upper surface above (x, z). */
function headSurfaceY(x: number, z: number): number {
  const reach = (x * x + (z - HEAD_Z) ** 2) / (HEAD_RADIUS * HEAD_RADIUS);
  return HEAD_Y + HEAD_RADIUS * HEAD_FLATTEN * Math.sqrt(Math.max(0, 1 - reach));
}

/** Body and head as one mesh, since they share the fur material and never move apart. */
function createFurGeometry(): THREE.BufferGeometry {
  const body = new THREE.SphereGeometry(1, 10, 7);
  body.scale(BODY_RADII.x, BODY_RADII.y, BODY_RADII.z);
  body.translate(0, BODY_Y, BODY_Z);
  const head = new THREE.SphereGeometry(HEAD_RADIUS, 10, 6);
  head.scale(1, HEAD_FLATTEN, 1);
  head.translate(0, HEAD_Y, HEAD_Z);
  return merge([body, head]);
}

/** Both ears: cones pointing forward (+z), tilted up and splayed outward, bases in the head. */
function createEarGeometry(): THREE.BufferGeometry {
  const ears = [-1, 1].map((side) => {
    const ear = new THREE.ConeGeometry(EAR_RADIUS, EAR_LENGTH, 6, 1, true);
    ear.translate(0, EAR_LENGTH / 2, 0); // base on the origin, tip on +y
    ear.rotateX(Math.PI / 2); // tip on +z
    ear.rotateX(-EAR_LIFT); // tip up
    ear.rotateY(side * EAR_SPLAY); // tip outward
    const x = side * EAR_BASE_X;
    ear.translate(x, headSurfaceY(x, EAR_BASE_Z) - EAR_SINK, EAR_BASE_Z);
    return ear;
  });
  return merge(ears);
}

/** Both eyes: small spheres on top of the head near its front. */
function createEyeGeometry(): THREE.BufferGeometry {
  const eyes = [-1, 1].map((side) => {
    const eye = new THREE.SphereGeometry(EYE_RADIUS, 8, 5);
    const x = side * EYE_OFFSET_X;
    const z = HEAD_Z + EYE_OFFSET_Z;
    eye.translate(x, headSurfaceY(x, z) + EYE_LIFT, z);
    return eye;
  });
  return merge(eyes);
}

/**
 * One wing: a hinge group at the shoulder holding the membrane, the finger bones and the rim.
 * Rolling the hinge about z flaps the wing.
 */
function createWing(
  side: 1 | -1,
  materials: {
    membrane: THREE.Material;
    bone: THREE.Material;
    rim: THREE.Material;
  },
): THREE.Group {
  const outline = wingOutline();
  const place = (triangles: Triangle[]): Triangle[] => (side < 0 ? mirror(triangles) : triangles);
  const name = side < 0 ? 'left' : 'right';

  const hinge = new THREE.Group();
  hinge.name = `bat-wing-${name}`;
  hinge.position.set(side * SHOULDER_X, SHOULDER_Y, SHOULDER_Z);

  const membrane = new THREE.Mesh(
    createFlatGeometry(place(membraneTriangles(outline)), 0),
    materials.membrane,
  );
  membrane.name = `bat-membrane-${name}`;
  hinge.add(membrane);

  // The 4th and 5th fingers. The 3rd runs along the leading edge to the tip, where the rim shows it.
  const bones = new THREE.Mesh(
    createFlatGeometry(
      place([...boneTriangles(WRIST, FINGER_TIPS[1]), ...boneTriangles(WRIST, FINGER_TIPS[2])]),
      BONE_LIFT,
    ),
    materials.bone,
  );
  bones.name = `bat-bones-${name}`;
  hinge.add(bones);

  const rim = new THREE.Mesh(
    createFlatGeometry(place(rimTriangles(outline)), RIM_LIFT),
    materials.rim,
  );
  rim.name = `bat-rim-${name}`;
  hinge.add(rim);

  return hinge;
}

/** 0 at both ends of the beat, 1 at a third of the way in: (27/4) p (1 - p)^2. */
function kickEnvelope(progress: number): number {
  return 6.75 * progress * (1 - progress) ** 2;
}

/**
 * Create a bat creature model.
 *
 * Every material is created here, per call: CreatureRenderer's note pulse writes the emissive of
 * each critter's own materials, so a shared material would light every bat at once.
 *
 * The group's own transform belongs to CreatureRenderer (cell position, heading, hop).
 * `userData.animate(time, beatProgress)` only moves children: it rolls the wing hinges and bobs
 * the inner body group, and never touches a material.
 *
 * @returns THREE.Group named 'bat' with forward +z, resting on y >= 0
 */
export function createBat(): THREE.Group {
  const bat = new THREE.Group();
  bat.name = 'bat';

  const furMaterial = new THREE.MeshStandardMaterial({ color: FUR_COLOR });
  const membraneMaterial = new THREE.MeshStandardMaterial({ color: MEMBRANE_COLOR });
  const boneMaterial = new THREE.MeshStandardMaterial({
    color: BONE_COLOR,
    emissive: BONE_EMISSIVE,
    emissiveIntensity: BONE_EMISSIVE_INTENSITY,
  });
  const rimMaterial = new THREE.MeshStandardMaterial({
    color: RIM_COLOR,
    emissive: RIM_EMISSIVE,
    emissiveIntensity: RIM_EMISSIVE_INTENSITY,
  });
  const eyeMaterial = new THREE.MeshStandardMaterial({
    color: EYE_COLOR,
    emissive: EYE_EMISSIVE,
    emissiveIntensity: EYE_EMISSIVE_INTENSITY,
  });

  // Inner body: holds everything and carries the bob.
  const body = new THREE.Group();
  body.name = 'bat-body';
  bat.add(body);

  const fur = new THREE.Mesh(createFurGeometry(), furMaterial);
  fur.name = 'bat-fur';
  body.add(fur);

  const ears = new THREE.Mesh(createEarGeometry(), rimMaterial);
  ears.name = 'bat-ears';
  body.add(ears);

  const eyes = new THREE.Mesh(createEyeGeometry(), eyeMaterial);
  eyes.name = 'bat-eyes';
  body.add(eyes);

  const wingMaterials = { membrane: membraneMaterial, bone: boneMaterial, rim: rimMaterial };
  const rightWing = createWing(1, wingMaterials);
  const leftWing = createWing(-1, wingMaterials);
  body.add(rightWing, leftWing);

  // Called by CreatureRenderer each frame with (time in seconds, beatProgress 0..1).
  // Deterministic: reads only its arguments. Moves only children.
  bat.userData.animate = (time: number, beatProgress: number) => {
    const t = Number.isFinite(time) ? time : 0;
    const beat = Number.isFinite(beatProgress) ? Math.min(Math.max(beatProgress, 0), 1) : 0;

    // Each beat adds one extra wingbeat, fastest right on the beat and easing off by its end:
    // the extra phase 2π(1 - (1 - p)²) is 0 at p = 0 and a full turn at p = 1, so the stroke is
    // continuous across beats. The swing also widens early in the beat and is back to rest at
    // both ends.
    const phase = FLAP_SPEED * t + 2 * Math.PI * (1 - (1 - beat) ** 2);
    const swing = FLAP_SWING * (1 + KICK_BOOST * kickEnvelope(beat));
    const stroke = Math.sin(phase);
    const angle = FLAP_CENTER + swing * stroke;

    // Positive rotation.z lifts +x toward +y, so the right wing takes +angle and the left -angle.
    rightWing.rotation.z = angle;
    leftWing.rotation.z = -angle;

    // The body rises as the wings push down.
    body.position.y = BOB_HEIGHT * 0.5 * (1 - stroke);
  };

  return bat;
}
