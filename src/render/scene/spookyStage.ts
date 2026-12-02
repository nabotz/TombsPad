/**
 * spookyStage.ts
 * Procedural 3D graveyard framing, flickering corner lanterns, night fog, and drifting fireflies
 * surrounding the 16x16 TombsPad altar. Zero external models or textures required.
 */

import * as THREE from 'three';

export interface SpookyStageHandle {
  update(elapsedSec: number): void;
  dispose(): void;
}

interface LanternRef {
  readonly flame: THREE.Mesh;
  readonly light: THREE.PointLight | null;
  readonly phase: number;
}

/**
 * Populate `scene` with dark stone altar framing, 4 corner lanterns, carved tombstones,
 * night fog, and floating spectral motes.
 */
export function createSpookyStage(scene: THREE.Scene): SpookyStageHandle {
  const group = new THREE.Group();
  group.name = 'spooky-stage';

  scene.background = new THREE.Color('#090614');
  scene.fog = new THREE.FogExp2(0x090614, 0.017);

  const disposables: Array<{ dispose(): void }> = [];
  const track = <T extends { dispose(): void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  // Carved obsidian altar slab beneath the 16x16 rune tiles.
  const slabGeo = track(new THREE.BoxGeometry(16.8, 0.85, 16.8));
  const slabMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x1a1230,
      roughness: 0.82,
      metalness: 0.16,
    }),
  );
  const slab = new THREE.Mesh(slabGeo, slabMat);
  slab.position.set(0, -0.7, 0);
  group.add(slab);

  // Outer stone rim around the altar.
  const rimGeo = track(new THREE.BoxGeometry(17.6, 0.28, 17.6));
  const rimMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x2b2048,
      roughness: 0.72,
      metalness: 0.22,
    }),
  );
  const rim = new THREE.Mesh(rimGeo, rimMat);
  rim.position.set(0, -0.4, 0);
  group.add(rim);

  // 4 corner stone/iron lantern pillars (two cast warm candle light onto dark critters).
  const pillarGeo = track(new THREE.BoxGeometry(0.52, 1.35, 0.52));
  const pillarMat = track(
    new THREE.MeshStandardMaterial({ color: 0x3b2d62, roughness: 0.72, metalness: 0.25 }),
  );
  const capGeo = track(new THREE.ConeGeometry(0.46, 0.36, 4));
  const capMat = track(
    new THREE.MeshStandardMaterial({ color: 0x261c42, roughness: 0.55, metalness: 0.45 }),
  );
  const flameGeo = track(new THREE.OctahedronGeometry(0.28, 0));

  const corners: ReadonlyArray<readonly [number, number, boolean, number]> = [
    [-8.95, -8.95, true, 0xffaa44],
    [8.95, -8.95, false, 0xc780ff],
    [-8.95, 8.95, false, 0xc780ff],
    [8.95, 8.95, true, 0xffaa44],
  ];

  const lanterns: LanternRef[] = [];
  for (let i = 0; i < corners.length; i += 1) {
    const [x, z, withLight, hex] = corners[i];
    const pillar = new THREE.Mesh(pillarGeo, pillarMat);
    pillar.position.set(x, 0.38, z);

    const flameMat = track(
      new THREE.MeshStandardMaterial({
        color: hex,
        emissive: hex,
        emissiveIntensity: 3.2,
        roughness: 0.2,
      }),
    );
    const flame = new THREE.Mesh(flameGeo, flameMat);
    flame.position.set(x, 1.4, z);

    const cap = new THREE.Mesh(capGeo, capMat);
    cap.rotation.y = Math.PI / 4;
    cap.position.set(x, 1.88, z);

    let light: THREE.PointLight | null = null;
    if (withLight) {
      light = new THREE.PointLight(0xff9b45, 7.5, 22, 1.6);
      light.position.set(x * 0.88, 1.9, z * 0.88);
      group.add(light);
    }

    group.add(pillar, flame, cap);
    lanterns.push({ flame, light, phase: i * 1.7 });
  }

  // Subtle decorative tombstones flanking the left and right outer edges.
  const tombGeo = track(new THREE.BoxGeometry(0.32, 0.92, 0.72));
  const tombMat = track(
    new THREE.MeshStandardMaterial({ color: 0x26203c, roughness: 0.9, metalness: 0.08 }),
  );
  const tombSpots: ReadonlyArray<readonly [number, number, number]> = [
    [-9.15, -3.5, 0.08],
    [-9.2, 3.2, -0.06],
    [9.15, -3.2, -0.07],
    [9.2, 3.5, 0.05],
  ];
  for (const [x, z, tilt] of tombSpots) {
    const stone = new THREE.Mesh(tombGeo, tombMat);
    stone.position.set(x, 0.26, z);
    stone.rotation.z = tilt;
    group.add(stone);
  }

  // Drifting night fireflies / spectral dust around the graveyard perimeter.
  const moteCount = 72;
  const motePositions = new Float32Array(moteCount * 3);
  const motePhases = new Float32Array(moteCount);
  for (let i = 0; i < moteCount; i += 1) {
    const angle = (i / moteCount) * Math.PI * 2;
    const radius = 6.5 + ((i * 37) % 100) * 0.055;
    motePositions[i * 3] = Math.cos(angle) * radius;
    motePositions[i * 3 + 1] = 0.4 + ((i * 53) % 100) * 0.025;
    motePositions[i * 3 + 2] = Math.sin(angle) * radius;
    motePhases[i] = i * 0.61;
  }
  const moteGeo = track(new THREE.BufferGeometry());
  moteGeo.setAttribute('position', new THREE.BufferAttribute(motePositions, 3));
  const moteMat = track(
    new THREE.PointsMaterial({
      color: 0x9ef0ff,
      size: 0.14,
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  const motes = new THREE.Points(moteGeo, moteMat);
  group.add(motes);

  scene.add(group);

  return {
    update(elapsedSec: number): void {
      for (const lantern of lanterns) {
        const flicker =
          0.9 +
          0.1 * Math.sin(elapsedSec * 6.5 + lantern.phase) +
          0.06 * Math.cos(elapsedSec * 14.3 + lantern.phase * 1.4);
        lantern.flame.scale.setScalar(0.92 + 0.12 * flicker);
        lantern.flame.rotation.y = elapsedSec * 1.1 + lantern.phase;
        const mat = lantern.flame.material as THREE.MeshStandardMaterial;
        mat.emissiveIntensity = 2.8 * flicker;
        if (lantern.light) {
          lantern.light.intensity = 7.2 * flicker;
        }
      }

      const posAttr = moteGeo.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < moteCount; i += 1) {
        const phase = motePhases[i];
        const baseY = 0.4 + ((i * 53) % 100) * 0.025;
        posAttr.setY(i, baseY + Math.sin(elapsedSec * 1.2 + phase) * 0.25);
      }
      posAttr.needsUpdate = true;
      motes.rotation.y = elapsedSec * 0.03;
    },

    dispose(): void {
      scene.remove(group);
      for (const item of disposables) {
        item.dispose();
      }
    },
  };
}
