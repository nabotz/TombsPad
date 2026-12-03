import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { addGraveyardGround } from './graveyardGround';
import { cellCenter, gridFramingScale, REFERENCE_GRID_SIZE } from './gridLayout';
import { createSlateGrain, SLATE_GRAIN_SIZE } from './slateGrain';

export const STAGE_BACKGROUND = '#13131a';

export interface SpookyStageHandle {
  readonly stoneGrain: THREE.Texture;
  update(elapsedSec: number): void;
  dispose(): void;
}

interface Lantern {
  readonly flame: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  readonly light: THREE.PointLight | null;
  readonly phase: number;
}

/** Seeded grain shared by the headstones, the plinth, and the playable tiles. */
function createStoneGrain(): THREE.DataTexture {
  const texture = new THREE.DataTexture(createSlateGrain(), SLATE_GRAIN_SIZE, SLATE_GRAIN_SIZE);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

/**
 * The plinth leaves the `size.width` × `size.height` playing surface clear (16×16 by default),
 * with the lanterns and graves on its ledge. Everything that rings the grid moves out with its
 * edges; heights and part sizes stay as tuned for 16×16. Fog thins as the grid grows, so the
 * Altar looks the same from Canvas's camera, which backs off by the same factor.
 */
export function createSpookyStage(
  scene: THREE.Scene,
  size: { readonly width: number; readonly height: number } = {
    width: REFERENCE_GRID_SIZE,
    height: REFERENCE_GRID_SIZE,
  },
): SpookyStageHandle {
  const { width, height } = size;
  // How far each edge sits from where it is on the 16×16 layout the numbers below were tuned for.
  const dx = (width - REFERENCE_GRID_SIZE) / 2;
  const dz = (height - REFERENCE_GRID_SIZE) / 2;
  const group = new THREE.Group();
  group.name = 'spooky-stage';
  scene.background = new THREE.Color(STAGE_BACKGROUND);
  scene.fog = new THREE.FogExp2(STAGE_BACKGROUND, 0.006 / gridFramingScale(width, height));

  const resources: { dispose(): void }[] = [];
  const track = <T extends { dispose(): void }>(resource: T): T => {
    resources.push(resource);
    return resource;
  };
  const stoneGrain = track(createStoneGrain());
  const stone = (color: number) =>
    track(new THREE.MeshStandardMaterial({ color, map: stoneGrain, roughness: 0.95 }));
  const block = (width: number, height: number, depth: number, bevel: number) =>
    track(new RoundedBoxGeometry(width, height, depth, 1, bevel));
  const place = (
    parent: THREE.Object3D,
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    x: number,
    y: number,
    z: number,
  ): THREE.Mesh => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  };

  const darkSlate = stone(0x3b3944);
  const slate = stone(0x57535e);
  const lightSlate = stone(0x74717a);
  const trim = stone(0x62564b);

  const plinthWidth = 19.5 + 2 * dx;
  const plinthDepth = 19.5 + 2 * dz;
  const plinthHeight = 0.33;
  const plinthY = -1.12;
  // The ground takes one size; the larger side keeps every tuft off the plinth.
  const disposeGround = addGraveyardGround(
    group,
    Math.max(plinthWidth, plinthDepth),
    plinthY - plinthHeight / 2,
  );
  place(group, block(plinthWidth, plinthHeight, plinthDepth, 0.13), darkSlate, 0, plinthY, 0);
  place(group, block(19.1 + 2 * dx, 0.66, 19.1 + 2 * dz, 0.13), slate, 0, -0.76, 0);
  place(group, block(19.25 + 2 * dx, 0.1, 19.25 + 2 * dz, 0.04), trim, 0, -0.43, 0);
  place(group, block(18.95 + 2 * dx, 0.18, 18.95 + 2 * dz, 0.07), darkSlate, 0, -0.3, 0);

  const longBorder = block(16.67 + 2 * dx, 0.22, 0.37, 0.045);
  const sideBorder = block(0.37, 0.22, 15.95 + 2 * dz, 0.045);
  for (const sign of [-1, 1]) {
    place(group, longBorder, slate, 0, -0.115, sign * (8.18 + dz));
    place(group, sideBorder, slate, sign * (8.18 + dx), -0.115, 0);
  }

  // Ashlar joints along each edge of the base, outside the raycastable tiles.
  const coping = block(0.93, 0.22, 0.48, 0.055);
  for (const sign of [-1, 1]) {
    for (let i = 0; i < width; i += 1) {
      const material = i % 5 === 0 ? lightSlate : slate;
      place(group, coping, material, cellCenter(i, width), -0.13, sign * (9.06 + dz));
    }
    for (let i = 0; i < height; i += 1) {
      const material = i % 5 === 0 ? lightSlate : slate;
      const side = place(group, coping, material, sign * (9.06 + dx), -0.13, cellCenter(i, height));
      side.rotation.y = Math.PI / 2;
    }
  }

  // The arch and shoulders echo the mixer silhouette.
  const profile = new THREE.Shape();
  profile.moveTo(-0.47, 0);
  profile.lineTo(-0.47, 0.81);
  profile.quadraticCurveTo(-0.47, 0.95, -0.32, 0.99);
  profile.bezierCurveTo(-0.24, 1.31, 0.24, 1.31, 0.32, 0.99);
  profile.quadraticCurveTo(0.47, 0.95, 0.47, 0.81);
  profile.lineTo(0.47, 0);
  profile.closePath();
  const headstone = track(
    new THREE.ExtrudeGeometry(profile, {
      depth: 0.23,
      bevelSize: 0.04,
      bevelThickness: 0.045,
      bevelSegments: 2,
      curveSegments: 9,
    }),
  );
  const footing = block(1.04, 0.19, 0.65, 0.04);
  const inset = block(0.36, 0.49, 0.05, 0.02);
  const engraving = block(0.24, 0.035, 0.024, 0.009);
  const stones = [
    [-8.87, -5.24, -0.27, 1],
    [-8.82, 3.36, 0.17, 0.81],
    [8.86, -3.59, 0.3, 0.89],
    [8.91, 4.24, -0.15, 0.97],
  ] as const;
  for (const [x, z, yaw, scale] of stones) {
    const grave = new THREE.Group();
    // Graves stay on the side ledges, spread along them in proportion to the grid depth.
    grave.position.set(x + Math.sign(x) * dx, -0.19, z * (height / REFERENCE_GRID_SIZE));
    grave.rotation.set(-0.1, yaw, yaw * 0.24);
    grave.scale.setScalar(scale);
    group.add(grave);
    place(grave, footing, darkSlate, 0, 0.11, 0.11);
    place(grave, headstone, lightSlate, 0, 0.14, 0);
    place(grave, inset, slate, 0, 0.77, 0.234);
    place(grave, engraving, darkSlate, 0, 0.84, 0.264);
    place(grave, engraving, darkSlate, 0, 0.71, 0.264);
  }

  const lanterns: Lantern[] = [];
  const iron = stone(0x40372f);
  const lowerBase = block(0.86, 0.24, 0.86, 0.05);
  const post = block(0.38, 0.62, 0.38, 0.06);
  const sill = block(0.6, 0.1, 0.6, 0.026);
  const brace = block(0.058, 0.47, 0.058, 0.014);
  const ribs = track(new THREE.CylinderGeometry(0.022, 0.032, 1, 6));
  const finial = track(new THREE.OctahedronGeometry(0.068));
  const flameGeometry = track(new THREE.IcosahedronGeometry(0.183, 1));
  const up = new THREE.Vector3(0, 1, 0);
  const lanternX = 8.9 + dx;
  const lanternZ = 8.9 + dz;
  for (const [index, [x, z]] of [
    [-lanternX, -lanternZ],
    [lanternX, -lanternZ],
    [-lanternX, lanternZ],
    [lanternX, lanternZ],
  ].entries()) {
    place(group, lowerBase, slate, x, -0.08, z);
    place(group, post, darkSlate, x, 0.32, z);
    place(group, sill, iron, x, 0.65, z);
    place(group, finial, trim, x, 1.38, z);
    for (const dx of [-0.232, 0.232]) {
      for (const dz of [-0.232, 0.232]) {
        place(group, brace, iron, x + dx, 0.88, z + dz);
        const rib = place(group, ribs, trim, x + dx / 2, 1.246, z + dz / 2);
        const slope = new THREE.Vector3(-dx, 0.268, -dz);
        rib.scale.y = slope.length();
        rib.quaternion.setFromUnitVectors(up, slope.normalize());
      }
    }
    const flameMaterial = track(
      new THREE.MeshStandardMaterial({
        color: 0xffcf88,
        emissive: 0xff994a,
        emissiveIntensity: 3.1,
        roughness: 1,
      }),
    );
    const flame = new THREE.Mesh(flameGeometry, flameMaterial);
    flame.position.set(x, 0.89, z);
    flame.scale.set(0.75, 1.22, 0.75);
    group.add(flame);

    const light = index === 0 || index === 3 ? new THREE.PointLight(0xffb26a, 11, 12) : null;
    if (light) {
      light.position.set(x * 0.92, 1.76, z * 0.92);
      group.add(light);
    }
    lanterns.push({ flame, light, phase: index * 1.7 });
  }

  const moteCount = 30;
  const motePositions = new Float32Array(moteCount * 3);
  for (let i = 0; i < moteCount; i += 1) {
    const angle = i * 2.39996;
    const radius = Math.max(width, height) / 2 + ((i * 37) % 100) * 0.047;
    motePositions[i * 3] = Math.cos(angle) * radius;
    motePositions[i * 3 + 1] = 0.22 + ((i * 53) % 100) * 0.025;
    motePositions[i * 3 + 2] = Math.sin(angle) * radius;
  }
  const moteGeo = track(new THREE.BufferGeometry());
  moteGeo.setAttribute('position', new THREE.BufferAttribute(motePositions, 3));
  const moteMat = track(
    new THREE.PointsMaterial({
      color: 0xf5d5ad,
      size: 0.075,
      transparent: true,
      opacity: 0.58,
      depthWrite: false,
    }),
  );
  const motes = new THREE.Points(moteGeo, moteMat);
  group.add(motes);
  scene.add(group);

  return {
    stoneGrain,
    update(elapsedSec) {
      for (const { flame, light, phase } of lanterns) {
        const flicker = 1 + 0.08 * Math.sin(elapsedSec * 5.5 + phase);
        flame.scale.y = 1.22 * flicker;
        flame.material.emissiveIntensity = 3.1 * flicker;
        if (light) light.intensity = 11 * flicker;
      }
      motes.position.y = Math.sin(elapsedSec * 0.8) * 0.12;
      motes.rotation.y = elapsedSec * 0.018;
    },
    dispose() {
      scene.remove(group);
      disposeGround();
      for (const { light } of lanterns) light?.dispose();
      for (const resource of resources) resource.dispose();
    },
  };
}
