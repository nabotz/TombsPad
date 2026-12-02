// Pumpkin 3D model - procedural geometry, drawn for the top-down camera.
// The camera looks straight down from (0, 10, 0) with screen up = world -z, so everything that
// identifies the pumpkin sits on its top surface. From above it reads as a ribbed orange disc (eight
// lobes around the rim), a green stem just behind the centre leaning back, and a carved
// jack-o'-lantern face in front of the stem: two triangle eyes and a jagged grin, dark cut-outs with
// a faint warm glow inside. Forward is +z, so the heading CreatureRenderer sets turns the face the
// way the critter walks.

import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

/** A point on the XZ plane, [x, z]. */
type Point = readonly [number, number];
type Triangle = readonly [Point, Point, Point];

// ----- Body -----

/**
 * Radius of the rib crests. Crests sit on +x, -x, +z and -z, so the body is exactly 0.8 wide on X
 * and on Z, inside the 0.85 footprint.
 */
const BODY_RADIUS = 0.4;
/** Half the body height: the body is 0.52 tall with its base on y = 0. */
const BODY_HALF_HEIGHT = 0.26;
const RIB_COUNT = 8;
/** How far a groove sits inside the crests, as a fraction of the crest radius. */
const GROOVE_DEPTH = 0.13;
/** Vertex columns per rib. Even, so a column lands exactly on every crest and every groove. */
const SEGMENTS_PER_RIB = 6;
const BODY_HEIGHT_SEGMENTS = 10;

// ----- Stem -----

/** The stem stands just behind the centre (toward -z), on the side away from the face. */
const STEM_Z = -0.07;
const STEM_HEIGHT = 0.14;
/** Backward lean in radians, so from above the stem reads as a short stub, not a dot. */
const STEM_LEAN = 0.3;
/** How deep the stem base sinks into the body, so no gap shows where it meets the skin. */
const STEM_SINK = 0.025;

// ----- Carved face (top surface, x across, +z toward the front) -----

/** Eyes: triangles with the apex toward the stem (the top of the face) and the base toward +z. */
const EYE_CENTRES_X = [-0.125, 0.125] as const;
const EYE_APEX_Z = -0.035;
const EYE_BASE_Z = 0.085;
const EYE_HALF_WIDTH = 0.075;

/** Mouth: a grin in front of the eyes, its corners curling back toward them. */
const MOUTH_HALF_WIDTH = 0.21;
/** z of the mouth's centre line at x = 0. */
const MOUTH_Z = 0.215;
/** How far the corners curl back toward the eyes (-z). */
const MOUTH_GRIN = 0.06;
const MOUTH_HALF_THICKNESS = 0.05;
/** Columns across the mouth. Even, so the teeth are symmetric about x = 0. */
const MOUTH_SEGMENTS = 6;
/** Fraction of the half thickness each tooth cuts into the mouth. */
const MOUTH_JAG = 0.5;

/**
 * Height of the dark cut-outs and of the glow above the skin. The skin mesh lies below the
 * analytic surface (its faces are chords), and after FACE_SUBDIVISIONS the face triangles are
 * small enough that their own flat interiors sag far less than these lifts, so the face never
 * dips into the skin.
 */
const CARVING_LIFT = 0.006;
const GLOW_LIFT = 0.011;
/**
 * Times every face triangle is split into four before it is laid onto the curved top. A whole eye
 * triangle's flat middle sags about 0.007 below the curve, more than CARVING_LIFT, so the skin
 * would show through it; one split halves the edges (longest about 0.075) and cuts the sag to
 * about 0.002.
 */
const FACE_SUBDIVISIONS = 1;
/** The glow is the cut-out shrunk toward its middle, so a dark rim shows around it. */
const EYE_GLOW_SCALE = 0.55;
const MOUTH_GLOW_SCALE = 0.5;

// ----- Colours and animation -----

/** Body albedo. PR 2's lighting is tuned for it: lit 0xc85211 facing the camera, contrast 4.29. */
const SKIN_COLOR = 0xff7a18;
const STEM_COLOR = 0x2f7d32;
/** The walls of the cut-outs: near-black warm brown. */
const CARVING_COLOR = 0x1a0d05;
/** The glow inside the cut-outs: a dark albedo lit from within by a faint candle-yellow emissive. */
const GLOW_COLOR = 0x2a1206;
const GLOW_EMISSIVE = 0xffb040;
const GLOW_INTENSITY = 0.45;
/** Candle flicker: the glow intensity swings at most this fraction either way. */
const GLOW_FLICKER = 0.08;
/** Body stretch at the top of the hop (mid-beat); 0 on the ground, so the rest pose is round. */
const HOP_STRETCH = 0.08;

/**
 * Radius of the body at the angle of (x, z), as a fraction of BODY_RADIUS: 1 on a crest,
 * 1 - GROOVE_DEPTH in a groove. sqrt(|cos|) gives round lobes that meet in sharp creases.
 */
function ribFactor(x: number, z: number): number {
  const angle = Math.atan2(z, x);
  const lobe = Math.sqrt(Math.abs(Math.cos((RIB_COUNT * angle) / 2)));
  return 1 - GROOVE_DEPTH * (1 - lobe);
}

/**
 * Height of the body's upper surface above (x, z): the flattened, ribbed sphere the skin mesh
 * approximates, so the face can be laid onto it.
 */
function surfaceHeight(x: number, z: number): number {
  const reach = Math.hypot(x, z) / (BODY_RADIUS * ribFactor(x, z));
  return BODY_HALF_HEIGHT * (1 + Math.sqrt(Math.max(0, 1 - reach * reach)));
}

/**
 * The ribbed body: a sphere flattened to BODY_HALF_HEIGHT and lifted onto y = 0, with every
 * vertex pulled in toward the y axis by ribFactor. The seam and pole duplicates are merged before
 * the normals are computed, so the shading is smooth across them.
 */
function createSkinGeometry(): THREE.BufferGeometry {
  const sphere = new THREE.SphereGeometry(
    BODY_RADIUS,
    RIB_COUNT * SEGMENTS_PER_RIB,
    BODY_HEIGHT_SEGMENTS,
  );
  sphere.deleteAttribute('normal');
  sphere.deleteAttribute('uv');
  const position = sphere.getAttribute('position');
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i);
    const z = position.getZ(i);
    const rib = ribFactor(x, z);
    const y = BODY_HALF_HEIGHT * (1 + position.getY(i) / BODY_RADIUS);
    position.setXYZ(i, x * rib, y, z * rib);
  }
  const skin = mergeVertices(sphere);
  sphere.dispose();
  skin.computeVertexNormals();
  return skin;
}

/** A short tapered stem, leaning back (its top toward -z), its base sunk into the body top. */
function createStemGeometry(): THREE.BufferGeometry {
  const stem = new THREE.CylinderGeometry(0.028, 0.05, STEM_HEIGHT, 6);
  stem.translate(0, STEM_HEIGHT / 2, 0);
  stem.rotateX(-STEM_LEAN);
  stem.translate(0, surfaceHeight(0, STEM_Z) - STEM_SINK, STEM_Z);
  return stem;
}

/** The triangle shrunk toward its centroid by `scale`. */
function shrink(triangle: Triangle, scale: number): Triangle {
  const cx = (triangle[0][0] + triangle[1][0] + triangle[2][0]) / 3;
  const cz = (triangle[0][1] + triangle[1][1] + triangle[2][1]) / 3;
  const toward = ([x, z]: Point): Point => [cx + (x - cx) * scale, cz + (z - cz) * scale];
  return [toward(triangle[0]), toward(triangle[1]), toward(triangle[2])];
}

function eyeTriangles(scale: number): Triangle[] {
  return EYE_CENTRES_X.map((cx) =>
    shrink(
      [
        [cx, EYE_APEX_Z],
        [cx - EYE_HALF_WIDTH, EYE_BASE_Z],
        [cx + EYE_HALF_WIDTH, EYE_BASE_Z],
      ],
      scale,
    ),
  );
}

/**
 * The jagged grin as a strip of quads between neighbouring columns. Teeth alternate: odd columns
 * drop the upper lip, even columns raise the lower lip, and the corners taper to points. `scale`
 * shrinks every column toward the centre line and `inset` skips that many columns at each corner,
 * so the glow (scale < 1, inset 1) lies exactly inside the cut-out (scale 1, inset 0) and leaves
 * the pointed corners dark.
 */
function mouthTriangles(scale: number, inset: number): Triangle[] {
  const upper: Point[] = [];
  const lower: Point[] = [];
  for (let i = inset; i <= MOUTH_SEGMENTS - inset; i++) {
    const u = (2 * i) / MOUTH_SEGMENTS - 1;
    const x = u * MOUTH_HALF_WIDTH;
    const centre = MOUTH_Z - MOUTH_GRIN * u * u;
    const half = MOUTH_HALF_THICKNESS * Math.sqrt(Math.max(0, 1 - u * u));
    const jag = MOUTH_JAG * half;
    upper.push([x, centre + (-half + (i % 2 === 1 ? jag : 0)) * scale]);
    lower.push([x, centre + (half - (i % 2 === 0 ? jag : 0)) * scale]);
  }
  const triangles: Triangle[] = [];
  for (let i = 0; i + 1 < upper.length; i++) {
    triangles.push([upper[i], upper[i + 1], lower[i + 1]], [upper[i], lower[i + 1], lower[i]]);
  }
  return triangles;
}

function midpoint(a: Point, b: Point): Point {
  return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
}

/**
 * Split every triangle into four at its edge midpoints, `levels` times. The split is uniform, so
 * an edge two triangles share is split at the same points on both sides and no crack opens.
 */
function subdivide(triangles: readonly Triangle[], levels: number): Triangle[] {
  let current: Triangle[] = [...triangles];
  for (let level = 0; level < levels; level++) {
    const next: Triangle[] = [];
    for (const [a, b, c] of current) {
      const ab = midpoint(a, b);
      const bc = midpoint(b, c);
      const ca = midpoint(c, a);
      next.push([a, ab, ca], [ab, b, bc], [ca, bc, c], [ab, bc, ca]);
    }
    current = next;
  }
  return current;
}

/**
 * Lay flat XZ triangles onto the body's top surface, `lift` above it, after FACE_SUBDIVISIONS
 * splits so the face follows the curve. Each triangle is wound to face up (+y, toward the camera);
 * zero-area slivers at the pointed mouth corners are dropped.
 */
function createTopFaceGeometry(triangles: readonly Triangle[], lift: number): THREE.BufferGeometry {
  const positions: number[] = [];
  for (const [a, b, c] of subdivide(triangles, FACE_SUBDIVISIONS)) {
    // y component of (b - a) x (c - a): positive when the triangle faces +y.
    const turn = (b[1] - a[1]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[1] - a[1]);
    if (Math.abs(turn) < 1e-12) continue;
    const ordered = turn > 0 ? [a, b, c] : [a, c, b];
    for (const [x, z] of ordered) positions.push(x, surfaceHeight(x, z) + lift, z);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  return geometry;
}

/**
 * Create a pumpkin creature model.
 *
 * Every material is created here, per call: CreatureRenderer's note pulse writes the emissive of
 * each critter's own materials, so a shared material would light every pumpkin at once.
 *
 * The group's own transform belongs to CreatureRenderer (cell position, heading, hop).
 * `userData.animate(time, beatProgress)` only moves children: it stretches the body group upward
 * during the hop (volume-preserving, round again on landing) and flickers the carved glow.
 *
 * @returns THREE.Group named 'pumpkin', with `userData.animate`
 */
export function createPumpkin(): THREE.Group {
  const pumpkin = new THREE.Group();
  pumpkin.name = 'pumpkin';

  const skinMaterial = new THREE.MeshStandardMaterial({ color: SKIN_COLOR });
  const stemMaterial = new THREE.MeshStandardMaterial({ color: STEM_COLOR });
  const carvingMaterial = new THREE.MeshStandardMaterial({ color: CARVING_COLOR });
  const glowMaterial = new THREE.MeshStandardMaterial({
    color: GLOW_COLOR,
    emissive: GLOW_EMISSIVE,
    emissiveIntensity: GLOW_INTENSITY,
  });

  // Everything that squashes and stretches together, scaled about the base at y = 0.
  const body = new THREE.Group();
  body.name = 'pumpkin-body';
  pumpkin.add(body);

  const skin = new THREE.Mesh(createSkinGeometry(), skinMaterial);
  skin.name = 'pumpkin-skin';
  skin.castShadow = true;
  body.add(skin);

  const stem = new THREE.Mesh(createStemGeometry(), stemMaterial);
  stem.name = 'pumpkin-stem';
  body.add(stem);

  const carving = new THREE.Mesh(
    createTopFaceGeometry([...eyeTriangles(1), ...mouthTriangles(1, 0)], CARVING_LIFT),
    carvingMaterial,
  );
  carving.name = 'pumpkin-carving';
  body.add(carving);

  const glow = new THREE.Mesh(
    createTopFaceGeometry(
      [...eyeTriangles(EYE_GLOW_SCALE), ...mouthTriangles(MOUTH_GLOW_SCALE, 1)],
      GLOW_LIFT,
    ),
    glowMaterial,
  );
  glow.name = 'pumpkin-glow';
  body.add(glow);

  // Called by CreatureRenderer during interpolation. Deterministic: reads only its arguments.
  pumpkin.userData.animate = (time: number, beatProgress: number) => {
    const progress = Number.isFinite(beatProgress) ? Math.min(Math.max(beatProgress, 0), 1) : 0;
    const tall = 1 + HOP_STRETCH * Math.sin(Math.PI * progress);
    const wide = 1 / Math.sqrt(tall);
    body.scale.set(wide, tall, wide);

    // Small on purpose: during a note the pulse overrides the emissive anyway.
    const t = Number.isFinite(time) ? time : 0;
    const flicker = 0.6 * Math.sin(t * 11.3) + 0.4 * Math.sin(t * 27.1 + 1.1);
    glowMaterial.emissiveIntensity = GLOW_INTENSITY * (1 + GLOW_FLICKER * flicker);
  };

  return pumpkin;
}
