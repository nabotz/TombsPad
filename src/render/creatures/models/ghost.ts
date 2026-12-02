// Ghost 3D model - procedural geometry
// Drawn for the top-down camera: from above it reads as a comet, a round white head at the front
// (+z, the forward axis) and a tail of three tapering lobes that sways behind it (-z), with two
// dark eyes on top of the head.

import * as THREE from 'three';

// Palette. The body keeps the colours measured under DEFAULT_LIGHTING at checkpoint 4 (white-ish,
// lit 0xbea7c2 at rest). The eyes are near-black with a faint indigo glow; their lit upper bound
// stays far below IDLE_LIMIT, so they never bloom while idle.
const BODY_COLOR = 0xf0f0f0;
const BODY_OPACITY = 0.85;
/** Low rest emissive that the critter pulse blends up from. */
const BODY_EMISSIVE = 0x404040;
const BODY_EMISSIVE_INTENSITY = 0.2;
const EYE_COLOR = 0x101010;
const EYE_EMISSIVE = 0x3048c0;
const EYE_EMISSIVE_INTENSITY = 0.3;

// Head: a sphere flattened on y, set forward of the origin so head plus tail stay centred.
const HEAD_RADIUS = 0.27;
const HEAD_FLATTEN = 0.8;
const HEAD_Y = 0.32;
const HEAD_Z = 0.13;

interface TailLobe {
  readonly radius: number;
  readonly y: number;
  readonly z: number;
  /** Sideways sway in world units; larger toward the tip. */
  readonly sway: number;
  readonly widthSegments: number;
  readonly heightSegments: number;
}

/** Tail lobes from the head back to the tip, each smaller, lower and swaying further. */
const TAIL: readonly TailLobe[] = [
  { radius: 0.19, y: 0.27, z: -0.06, sway: 0.025, widthSegments: 14, heightSegments: 10 },
  { radius: 0.14, y: 0.22, z: -0.2, sway: 0.04, widthSegments: 12, heightSegments: 8 },
  { radius: 0.09, y: 0.17, z: -0.32, sway: 0.055, widthSegments: 10, heightSegments: 6 },
];
const TAIL_FLATTEN = 0.7;

// Eyes: flat ovals on the upper surface of the head, longer along the forward axis.
const EYE_OFFSET_X = 0.095; // either side of the centre line
const EYE_OFFSET_Z = 0.11; // forward of the head centre
const EYE_RADII = { x: 0.055, y: 0.025, z: 0.07 } as const;

// Animation. Only the children move; the group transform belongs to CreatureRenderer.
const BOB_HEIGHT = 0.05; // upward only, so the ghost never sinks below its rest height
const BOB_SPEED = 2.0; // rad/s
const WAVE_SPEED = 3.0; // rad/s
const WAVE_LAG = 1.1; // phase lag per lobe, so the wave travels toward the tip
const SQUASH = 0.04; // head squashes by this on y at the beat ends and stretches mid-beat
const BLINK_PERIOD = 3.7; // seconds
const BLINK_DURATION = 0.18; // seconds
const BLINK_MIN = 0.15; // eye length at the middle of a blink

// Footprint (models.test.ts budget 0.85 on X and Z):
// - x is the head at its widest: 2 * 0.27 * (1 + SQUASH / 2) = 0.551. Every lobe plus its sway
//   (0.215, 0.18, 0.145 from the centre line) stays inside the head's 0.275.
// - z runs from the head front, 0.13 + 0.27 * 1.02 = 0.405, to the tail tip, -0.32 - 0.09 = -0.41:
//   0.815 in all. The sway, bob and blink never move anything on z.
// - The lowest point is the head bottom at full stretch, 0.32 - 0.216 * 1.04 = 0.095 > 0.

/** Eye length along its forward axis at `time`: 1 open, down to BLINK_MIN mid-blink. */
function eyeOpenness(time: number): number {
  const phase = ((time % BLINK_PERIOD) + BLINK_PERIOD) % BLINK_PERIOD;
  if (phase >= BLINK_DURATION) return 1;
  return 1 - (1 - BLINK_MIN) * Math.sin((Math.PI * phase) / BLINK_DURATION);
}

/**
 * Create a ghost creature model.
 *
 * Every material is created here, per model, because the critter pulse in CreatureRenderer
 * writes each model's emissive on its own.
 *
 * @returns THREE.Group named 'ghost' with forward +z, resting on y >= 0
 */
export function createGhost(): THREE.Group {
  const ghost = new THREE.Group();
  ghost.name = 'ghost';

  const bodyMaterial = new THREE.MeshStandardMaterial({
    color: BODY_COLOR,
    transparent: true,
    opacity: BODY_OPACITY,
    emissive: BODY_EMISSIVE,
    emissiveIntensity: BODY_EMISSIVE_INTENSITY,
  });
  const eyeMaterial = new THREE.MeshStandardMaterial({
    color: EYE_COLOR,
    emissive: EYE_EMISSIVE,
    emissiveIntensity: EYE_EMISSIVE_INTENSITY,
  });

  // Inner body: holds the head, eyes and tail, and carries the bob.
  const body = new THREE.Group();
  body.name = 'ghost-body';
  ghost.add(body);

  const headGeometry = new THREE.SphereGeometry(HEAD_RADIUS, 18, 12);
  headGeometry.scale(1, HEAD_FLATTEN, 1);
  const head = new THREE.Mesh(headGeometry, bodyMaterial);
  head.name = 'ghost-head';
  head.position.set(0, HEAD_Y, HEAD_Z);
  body.add(head);

  // Eyes sit on the head's surface, tilted to its normal, so they show from above and squash
  // with the head. Their centre is on the surface, so the top half stands proud of the
  // transparent head and stays crisp.
  const radiusXZ = HEAD_RADIUS;
  const radiusY = HEAD_RADIUS * HEAD_FLATTEN;
  const up = new THREE.Vector3(0, 1, 0);
  const eyeGeometry = new THREE.SphereGeometry(1, 10, 6);
  eyeGeometry.scale(EYE_RADII.x, EYE_RADII.y, EYE_RADII.z);
  const eyes: THREE.Mesh[] = [];
  for (const side of [-1, 1]) {
    const x = side * EYE_OFFSET_X;
    const z = EYE_OFFSET_Z;
    const y = radiusY * Math.sqrt(1 - (x / radiusXZ) ** 2 - (z / radiusXZ) ** 2);
    const normal = new THREE.Vector3(
      x / radiusXZ ** 2,
      y / radiusY ** 2,
      z / radiusXZ ** 2,
    ).normalize();
    const eye = new THREE.Mesh(eyeGeometry, eyeMaterial);
    eye.name = side < 0 ? 'ghost-eye-left' : 'ghost-eye-right';
    eye.position.set(x, y, z);
    eye.quaternion.setFromUnitVectors(up, normal);
    head.add(eye);
    eyes.push(eye);
  }

  const lobes = TAIL.map((spec, index) => {
    const geometry = new THREE.SphereGeometry(spec.radius, spec.widthSegments, spec.heightSegments);
    geometry.scale(1, TAIL_FLATTEN, 1);
    const lobe = new THREE.Mesh(geometry, bodyMaterial);
    lobe.name = `ghost-tail-${index}`;
    lobe.position.set(0, spec.y, spec.z);
    body.add(lobe);
    return { mesh: lobe, sway: spec.sway };
  });

  // Called by CreatureRenderer each frame with (time in seconds, beatProgress 0..1). Moves only
  // children; the pulse writes the emissive after this runs, so nothing here touches materials.
  ghost.userData.animate = (time: number, beatProgress: number) => {
    const t = Number.isFinite(time) ? time : 0;
    const beat = Number.isFinite(beatProgress) ? Math.min(Math.max(beatProgress, 0), 1) : 0;

    // Gentle float, upward only.
    body.position.y = (1 - Math.cos(t * BOB_SPEED)) * 0.5 * BOB_HEIGHT;

    // Tail wave: each lobe sways sideways a little later than the one before it.
    lobes.forEach((lobe, index) => {
      lobe.mesh.position.x = lobe.sway * Math.sin(t * WAVE_SPEED - (index + 1) * WAVE_LAG);
    });

    // Squash at the beat ends, where the renderer's hop lands, and stretch mid-beat.
    // cos(2π p) is 1 at p = 0 and p = 1, so the shape is continuous across beats.
    const land = Math.cos(2 * Math.PI * beat);
    const widen = 1 + (SQUASH / 2) * land;
    head.scale.set(widen, 1 - SQUASH * land, widen);

    // Blink: the eyes close along their forward axis into a slit.
    const open = eyeOpenness(t);
    for (const eye of eyes) eye.scale.set(1, 1, open);
  };

  return ghost;
}
