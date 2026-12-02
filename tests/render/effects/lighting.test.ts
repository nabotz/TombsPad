// Scene lighting setup: what it adds to the scene, option handling, validation and cleanup.
// Lights are plain Object3Ds, so none of this needs a WebGL context.

import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import {
  DEFAULT_LIGHTING,
  setupLighting,
  type LightingOptions,
} from '../../../src/render/effects/lighting.js';

describe('setupLighting', () => {
  it('adds exactly a hemisphere and a directional light with the defaults', () => {
    const scene = new THREE.Scene();
    const setup = setupLighting(scene);

    expect(scene.children).toHaveLength(2);
    expect(scene.children).toContain(setup.hemisphere);
    expect(scene.children).toContain(setup.key);
    expect(scene.children.some((c) => c instanceof THREE.AmbientLight)).toBe(false);

    expect(setup.hemisphere).toBeInstanceOf(THREE.HemisphereLight);
    expect(setup.key).toBeInstanceOf(THREE.DirectionalLight);
    expect(setup.hemisphere.color.getHex()).toBe(DEFAULT_LIGHTING.skyColor);
    expect(setup.hemisphere.groundColor.getHex()).toBe(DEFAULT_LIGHTING.groundColor);
    expect(setup.hemisphere.intensity).toBe(DEFAULT_LIGHTING.hemiIntensity);
    // Sky from straight above, ground from straight below.
    expect(setup.hemisphere.position.toArray()).toEqual([0, 1, 0]);
    expect(setup.key.color.getHex()).toBe(DEFAULT_LIGHTING.keyColor);
    expect(setup.key.intensity).toBe(DEFAULT_LIGHTING.keyIntensity);
    expect(setup.key.position.toArray()).toEqual([
      DEFAULT_LIGHTING.keyPosition.x,
      DEFAULT_LIGHTING.keyPosition.y,
      DEFAULT_LIGHTING.keyPosition.z,
    ]);
    expect(setup.key.castShadow).toBe(false);
  });

  it('uses the moonlight rig from the design as frozen defaults', () => {
    expect(DEFAULT_LIGHTING).toEqual({
      skyColor: 0x9aa8d8,
      groundColor: 0x201a2a,
      hemiIntensity: 2.6,
      keyColor: 0xffa060,
      keyIntensity: 1.2,
      keyPosition: { x: 5, y: 10, z: 5 },
    });
    expect(Object.isFrozen(DEFAULT_LIGHTING)).toBe(true);
    expect(Object.isFrozen(DEFAULT_LIGHTING.keyPosition)).toBe(true);
  });

  it('lets options override the defaults', () => {
    const scene = new THREE.Scene();
    const setup = setupLighting(scene, {
      skyColor: 0x112233,
      groundColor: 0x223344,
      hemiIntensity: 0.5,
      keyColor: 0x445566,
      keyIntensity: 3,
      keyPosition: { x: -3, y: 7, z: 2 },
    });

    expect(setup.hemisphere.color.getHex()).toBe(0x112233);
    expect(setup.hemisphere.groundColor.getHex()).toBe(0x223344);
    expect(setup.hemisphere.intensity).toBe(0.5);
    expect(setup.key.color.getHex()).toBe(0x445566);
    expect(setup.key.intensity).toBe(3);
    expect(setup.key.position.toArray()).toEqual([-3, 7, 2]);
  });

  it('accepts zero intensity and the colour bounds', () => {
    const scene = new THREE.Scene();
    const setup = setupLighting(scene, {
      hemiIntensity: 0,
      keyIntensity: 0,
      skyColor: 0,
      groundColor: 0xffffff,
      keyColor: 0xffffff,
    });
    expect(setup.hemisphere.intensity).toBe(0);
    expect(setup.key.intensity).toBe(0);
    expect(setup.hemisphere.color.getHex()).toBe(0);
    expect(setup.hemisphere.groundColor.getHex()).toBe(0xffffff);
    expect(setup.key.color.getHex()).toBe(0xffffff);
  });

  const invalid: [string, LightingOptions][] = [
    ['hemiIntensity', { hemiIntensity: NaN }],
    ['hemiIntensity', { hemiIntensity: -1 }],
    ['hemiIntensity', { hemiIntensity: Infinity }],
    ['keyIntensity', { keyIntensity: NaN }],
    ['keyIntensity', { keyIntensity: -1 }],
    ['keyIntensity', { keyIntensity: Infinity }],
    ['skyColor', { skyColor: 0x1000000 }],
    ['groundColor', { groundColor: 0x1000000 }],
    ['keyColor', { keyColor: 0x1000000 }],
    ['keyColor', { keyColor: -1 }],
    ['keyColor', { keyColor: 1.5 }],
    ['keyPosition.x', { keyPosition: { x: Infinity, y: 10, z: 5 } }],
    ['keyPosition.y', { keyPosition: { x: 5, y: NaN, z: 5 } }],
    ['keyPosition.z', { keyPosition: { x: 5, y: 10, z: -Infinity } }],
  ];

  it.each(invalid)('throws a RangeError naming %s for %o', (name, options) => {
    const scene = new THREE.Scene();
    expect(() => setupLighting(scene, options)).toThrow(RangeError);
    expect(() => setupLighting(scene, options)).toThrow(name);
    // Validation runs before anything is added.
    expect(scene.children).toHaveLength(0);
  });
});

describe('LightingSetup.dispose', () => {
  it('removes everything it added and leaves unrelated children alone', () => {
    const scene = new THREE.Scene();
    const unrelated = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial());
    const otherHemisphere = new THREE.HemisphereLight(0xffffff, 0x000000, 1);
    const otherKey = new THREE.DirectionalLight(0xffffff, 1);
    scene.add(unrelated, otherHemisphere, otherKey);

    const setup = setupLighting(scene);
    expect(scene.children).toHaveLength(5);

    setup.dispose();
    expect(scene.children).toEqual([unrelated, otherHemisphere, otherKey]);
    expect(setup.hemisphere.parent).toBeNull();
    expect(setup.key.parent).toBeNull();
  });

  it('is safe to call twice', () => {
    const scene = new THREE.Scene();
    const keep = new THREE.Group();
    scene.add(keep);
    const setup = setupLighting(scene);

    setup.dispose();
    expect(() => setup.dispose()).not.toThrow();
    expect(scene.children).toEqual([keep]);
  });
});
