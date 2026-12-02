// Board decoration (visual-polish PR 4): what it adds, frustum layout, off-board placement,
// raycasts, idle brightness and cleanup. Three.js objects only, no WebGL context.

import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { createBoardDecor } from '../../../src/render/effects/boardDecor.js';
import { setupLighting } from '../../../src/render/effects/lighting.js';
import {
  estimateLitUpperBound,
  IDLE_LIMIT,
  linearLuminance,
} from '../../../src/render/effects/luminance.js';

type Rect = { left: number; right: number; top: number; bottom: number };
const GRID = { width: 16, height: 16 };
const SQUARE: Rect = { left: -8, right: 8, top: 8, bottom: -8 };
const WIDE: Rect = { left: -14.2, right: 14.2, top: 8, bottom: -8 };
const TALL: Rect = { left: -8, right: 8, top: 12, bottom: -12 };
const ALL: Rect = { left: -1e4, right: 1e4, top: 1e4, bottom: -1e4 };

const POOLED = ['slab', 'cross', 'obelisk', 'mound', 'tree', 'fog', 'glow'];

function build() {
  const scene = new THREE.Scene();
  const decor = createBoardDecor(scene, GRID);
  const root = scene.getObjectByName('boardDecor') as THREE.Group;
  const mesh = (name: string) => root.getObjectByName(`boardDecor-${name}`) as THREE.InstancedMesh;
  return { scene, decor, root, mesh };
}

function meshesOf(root: THREE.Object3D): THREE.Mesh[] {
  const out: THREE.Mesh[] = [];
  root.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) out.push(o as THREE.Mesh);
  });
  return out;
}

/** World XZ box of every drawn piece (instances up to count), with its top y. */
function drawnBoxes(root: THREE.Object3D): THREE.Box3[] {
  root.updateMatrixWorld(true);
  const boxes: THREE.Box3[] = [];
  const m4 = new THREE.Matrix4();
  for (const m of meshesOf(root)) {
    if (!m.visible) continue;
    m.geometry.computeBoundingBox();
    const local = m.geometry.boundingBox as THREE.Box3;
    if (m instanceof THREE.InstancedMesh) {
      for (let i = 0; i < m.count; i++) {
        boxes.push(local.clone().applyMatrix4(m.getMatrixAt(i, m4).premultiply(m.matrixWorld)));
      }
    } else {
      boxes.push(local.clone().applyMatrix4(m.matrixWorld));
    }
  }
  return boxes;
}

describe('createBoardDecor', () => {
  it('adds one group with the ground, the frame and the margin layers', () => {
    const { scene, root, mesh } = build();
    expect(scene.children).toEqual([root]);
    const names = meshesOf(root).map((m) => m.name);
    expect(names).toEqual(['ground', 'frame', ...POOLED].map((n) => `boardDecor-${n}`));
    expect(mesh('ground').visible).toBe(true);
    expect(mesh('frame').count).toBeGreaterThan(0);
    // No margin item shows before the first real layout.
    for (const name of POOLED) expect(mesh(name).count).toBe(0);
  });

  it('throws a RangeError on a bad grid size before adding anything', () => {
    const scene = new THREE.Scene();
    expect(() => createBoardDecor(scene, { width: 0, height: 16 })).toThrow(RangeError);
    expect(() => createBoardDecor(scene, { width: 16, height: NaN })).toThrow('height');
    expect(scene.children).toHaveLength(0);
  });

  it('builds identical decorations from the same grid size', () => {
    const a = build();
    const b = build();
    a.decor.layout(ALL);
    b.decor.layout(ALL);
    for (const name of ['frame', ...POOLED]) {
      expect(b.mesh(name).count).toBe(a.mesh(name).count);
      expect(Array.from(b.mesh(name).instanceMatrix.array)).toEqual(
        Array.from(a.mesh(name).instanceMatrix.array),
      );
    }
  });
});

describe('BoardDecor.layout', () => {
  it('shows only the margin items that fit the frustum rect', () => {
    const { decor, root, mesh } = build();
    const shown = () => POOLED.reduce((sum, name) => sum + mesh(name).count, 0);

    decor.layout(SQUARE);
    expect(shown()).toBe(0);
    for (const name of POOLED) expect(mesh(name).visible).toBe(false);

    for (const rect of [WIDE, TALL]) {
      decor.layout(rect);
      expect(shown()).toBeGreaterThan(0);
      // Screen up is world -z, so the rect covers z from -top to -bottom.
      for (const name of POOLED) {
        const m = mesh(name);
        if (m.count === 0) continue;
        for (const box of drawnBoxes(m)) {
          expect(box.min.x).toBeGreaterThanOrEqual(rect.left);
          expect(box.max.x).toBeLessThanOrEqual(rect.right);
          expect(box.min.z).toBeGreaterThanOrEqual(-rect.top);
          expect(box.max.z).toBeLessThanOrEqual(-rect.bottom);
        }
      }
    }
    expect(drawnBoxes(root).length).toBeGreaterThan(0);
  });

  it('keeps every piece at y >= 0 outside the board rectangle', () => {
    const { decor, root } = build();
    decor.layout(ALL);
    const raised = drawnBoxes(root).filter((box) => box.max.y >= 0);
    expect(raised.length).toBeGreaterThan(300);
    for (const box of raised) {
      const overBoard = box.min.x <= 8 && box.max.x >= -8 && box.min.z <= 8 && box.max.z >= -8;
      expect(overBoard).toBe(false);
    }
  });

  it('takes no raycast hit over a board cell or a tombstone', () => {
    const { scene, decor, mesh } = build();
    decor.layout(WIDE);
    scene.updateMatrixWorld(true);
    const stone = new THREE.Vector3().setFromMatrixPosition(
      mesh('slab').getMatrixAt(0, new THREE.Matrix4()),
    );
    const ray = new THREE.Raycaster();
    for (const [x, z] of [
      [0.5, 0.5],
      [stone.x, stone.z],
    ]) {
      ray.set(new THREE.Vector3(x, 20, z), new THREE.Vector3(0, -1, 0));
      expect(ray.intersectObject(scene, true)).toHaveLength(0);
    }
  });
});

describe('BoardDecor materials', () => {
  it('keeps every lit piece below the idle limit under the default rig', () => {
    const { decor, mesh } = build();
    decor.layout(ALL);
    const rig = setupLighting(new THREE.Scene());
    const lights = [rig.hemisphere, rig.key];
    const c = new THREE.Color();
    for (const name of ['frame', 'slab', 'cross', 'obelisk', 'mound', 'tree']) {
      const m = mesh(name);
      const material = m.material as THREE.MeshStandardMaterial;
      expect(material).toBeInstanceOf(THREE.MeshStandardMaterial);
      for (let i = 0; i < m.count; i++) {
        const albedo = material.color.clone().multiply(m.getColorAt(i, c)).getHex();
        const bound = linearLuminance(estimateLitUpperBound({ color: albedo }, lights));
        expect(bound).toBeLessThan(IDLE_LIMIT);
      }
    }
  });
});

describe('BoardDecor.dispose', () => {
  it('removes the group and frees every geometry, material and texture, once', () => {
    const keep = new THREE.Group();
    const { scene, decor, root } = build();
    scene.add(keep);
    const resources = new Set<THREE.EventDispatcher<{ dispose: object }>>();
    for (const m of meshesOf(root)) {
      const material = m.material as THREE.MeshBasicMaterial;
      resources.add(m.geometry);
      resources.add(material);
      if (material.map) resources.add(material.map);
    }
    const freed = new Map<unknown, number>();
    for (const r of resources) {
      r.addEventListener('dispose', () => freed.set(r, (freed.get(r) ?? 0) + 1));
    }

    decor.dispose();
    expect(scene.children).toEqual([keep]);
    expect(freed.size).toBe(resources.size);

    expect(() => decor.dispose()).not.toThrow();
    expect(() => decor.layout(WIDE)).not.toThrow();
    expect([...freed.values()].every((n) => n === 1)).toBe(true);
  });
});
