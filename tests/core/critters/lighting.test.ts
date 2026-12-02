// Scene lighting setup: what it adds to the scene, option handling, validation and cleanup.
// Lights are plain Object3Ds, so none of this needs a WebGL context.

import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import {
  DEFAULT_LIGHTING,
  setupLighting,
  type LightingOptions,
} from '../../../src/render/effects/lighting.js';

function lightsIn(scene: THREE.Scene): THREE.Light[] {
  return scene.children.filter((c): c is THREE.Light => (c as THREE.Light).isLight === true);
}

describe('setupLighting', () => {
  it('adds exactly an ambient and a directional light with the defaults', () => {
    const scene = new THREE.Scene();
    const setup = setupLighting(scene);

    expect(scene.children).toHaveLength(2);
    expect(scene.children).toContain(setup.ambient);
    expect(scene.children).toContain(setup.key);
    expect(setup.point).toBeNull();

    expect(setup.ambient).toBeInstanceOf(THREE.AmbientLight);
    expect(setup.key).toBeInstanceOf(THREE.DirectionalLight);
    expect(setup.ambient.color.getHex()).toBe(DEFAULT_LIGHTING.ambientColor);
    expect(setup.ambient.intensity).toBe(DEFAULT_LIGHTING.ambientIntensity);
    expect(setup.key.color.getHex()).toBe(DEFAULT_LIGHTING.keyColor);
    expect(setup.key.intensity).toBe(DEFAULT_LIGHTING.keyIntensity);
    expect(setup.key.position.toArray()).toEqual([
      DEFAULT_LIGHTING.keyPosition.x,
      DEFAULT_LIGHTING.keyPosition.y,
      DEFAULT_LIGHTING.keyPosition.z,
    ]);
    expect(setup.key.castShadow).toBe(false);
  });

  it('keeps the warm palette from the spec', () => {
    expect(DEFAULT_LIGHTING.ambientColor).toBe(0x402010);
    expect(DEFAULT_LIGHTING.keyColor).toBe(0xff9944);
    expect(DEFAULT_LIGHTING.pointLight).toBe(false);
  });

  it('adds a point light when enabled', () => {
    const scene = new THREE.Scene();
    const setup = setupLighting(scene, { pointLight: true });

    expect(setup.point).toBeInstanceOf(THREE.PointLight);
    expect(lightsIn(scene)).toHaveLength(3);
    expect(scene.children).toContain(setup.point);
    expect(setup.point!.color.getHex()).toBe(DEFAULT_LIGHTING.pointColor);
    expect(setup.point!.intensity).toBe(DEFAULT_LIGHTING.pointIntensity);
    expect(setup.point!.castShadow).toBe(false);
  });

  it('lets options override the defaults', () => {
    const scene = new THREE.Scene();
    const setup = setupLighting(scene, {
      ambientColor: 0x112233,
      ambientIntensity: 0.5,
      keyColor: 0x445566,
      keyIntensity: 1.2,
      keyPosition: { x: -3, y: 7, z: 2 },
      pointLight: true,
      pointColor: 0x778899,
      pointIntensity: 4,
    });

    expect(setup.ambient.color.getHex()).toBe(0x112233);
    expect(setup.ambient.intensity).toBe(0.5);
    expect(setup.key.color.getHex()).toBe(0x445566);
    expect(setup.key.intensity).toBe(1.2);
    expect(setup.key.position.toArray()).toEqual([-3, 7, 2]);
    expect(setup.point!.color.getHex()).toBe(0x778899);
    expect(setup.point!.intensity).toBe(4);
  });

  it('accepts zero intensity and the colour bounds', () => {
    const scene = new THREE.Scene();
    const setup = setupLighting(scene, {
      ambientIntensity: 0,
      ambientColor: 0,
      keyColor: 0xffffff,
    });
    expect(setup.ambient.intensity).toBe(0);
    expect(setup.key.color.getHex()).toBe(0xffffff);
  });

  const invalid: [string, LightingOptions][] = [
    ['ambientIntensity', { ambientIntensity: NaN }],
    ['ambientIntensity', { ambientIntensity: -1 }],
    ['keyIntensity', { keyIntensity: NaN }],
    ['keyIntensity', { keyIntensity: -1 }],
    ['keyIntensity', { keyIntensity: Infinity }],
    ['pointIntensity', { pointIntensity: -1 }],
    ['ambientColor', { ambientColor: 0x1000000 }],
    ['keyColor', { keyColor: 0x1000000 }],
    ['keyColor', { keyColor: -1 }],
    ['keyColor', { keyColor: 1.5 }],
    ['pointColor', { pointColor: 0x1000000 }],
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
    const otherLight = new THREE.AmbientLight(0xffffff, 1);
    scene.add(unrelated, otherLight);

    const setup = setupLighting(scene, { pointLight: true });
    expect(scene.children).toHaveLength(5);

    setup.dispose();
    expect(scene.children).toEqual([unrelated, otherLight]);
    expect(setup.ambient.parent).toBeNull();
    expect(setup.key.parent).toBeNull();
    expect(setup.point!.parent).toBeNull();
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
