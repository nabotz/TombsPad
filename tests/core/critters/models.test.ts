// Guard rails for the procedural creature models.
// These are the numbers the renderer relies on: one grid cell is 1 world unit, so a model that
// grows past the budget overlaps its neighbours, and a model below y = 0 sinks through the grid.

import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { createCreatureModel } from '../../../src/render/creatures/models/index.js';
import type { CritterType } from '../../../src/core/critters/types.js';

const TYPES: CritterType[] = ['ghost', 'pumpkin', 'bat', 'spider'];

/** Widest a model may be on X or Z. A cell is 1.0, so this leaves a visible gap. */
const FOOTPRINT_BUDGET = 0.85;

/** Float noise from the geometry maths, not a real breach. */
const EPS = 1e-6;

/** Deterministic sample of animation frames: time in seconds, beatProgress 0..1. */
const TIMES = Array.from({ length: 25 }, (_, i) => (i / 24) * 6);
const BEATS = [0, 0.25, 0.5, 0.75, 1];

function measure(group: THREE.Object3D) {
  group.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(group);
  const size = new THREE.Vector3();
  box.getSize(size);
  return { x: size.x, z: size.z, minY: box.min.y };
}

describe('creature models', () => {
  it('names each group after its critter type', () => {
    for (const type of TYPES) {
      expect(createCreatureModel(type).name, `model for ${type}`).toBe(type);
    }
  });

  it('exposes an animate function that takes time and beatProgress', () => {
    for (const type of TYPES) {
      const model = createCreatureModel(type);
      expect(typeof model.userData.animate, `animate for ${type}`).toBe('function');
      expect(model.userData.animate.length, `arity for ${type}`).toBe(2);
      expect(() => model.userData.animate(1.5, 1)).not.toThrow();
    }
  });

  it('fits inside one grid cell in every animated frame', () => {
    const offenders: string[] = [];
    for (const type of TYPES) {
      for (const time of TIMES) {
        for (const beat of BEATS) {
          const model = createCreatureModel(type);
          model.userData.animate(time, beat);
          const { x, z } = measure(model);
          const widest = Math.max(x, z);
          if (widest > FOOTPRINT_BUDGET + EPS) {
            offenders.push(
              `${type} t=${time.toFixed(2)} beat=${beat}: ${widest.toFixed(3)} > ${FOOTPRINT_BUDGET}`,
            );
          }
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  it('never sinks below the grid plane while animating', () => {
    const offenders: string[] = [];
    for (const type of TYPES) {
      for (const time of TIMES) {
        for (const beat of BEATS) {
          const model = createCreatureModel(type);
          model.userData.animate(time, beat);
          const { minY } = measure(model);
          if (minY < -EPS) {
            offenders.push(`${type} t=${time.toFixed(2)} beat=${beat}: minY=${minY.toFixed(4)}`);
          }
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  it('rejects an unknown critter type', () => {
    // Share links are decoded at runtime, so an unknown type must fail loudly here rather than
    // come back as undefined and explode inside the renderer.
    expect(() => createCreatureModel('werewolf' as never)).toThrow(RangeError);
    expect(() => createCreatureModel('werewolf' as never)).toThrow(/unknown critter type/);
  });
});
