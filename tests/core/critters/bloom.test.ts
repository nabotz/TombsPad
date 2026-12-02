// Bloom post-processing setup (critters task 18).
// No WebGL in the test runner: EffectComposer's constructor only needs getPixelRatio() and
// getSize(v) from the renderer, and the passes never touch it until render(). render() is
// therefore never called here.
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import {
  DEFAULT_BLOOM,
  setupBloom,
  type BloomOptions,
  type BloomSetup,
} from '../../../src/render/effects/bloom.js';

function stubRenderer(pixelRatio = 1): THREE.WebGLRenderer {
  return {
    getPixelRatio: () => pixelRatio,
    getSize: (v: THREE.Vector2) => v.set(512, 512),
  } as unknown as THREE.WebGLRenderer;
}

function make(options?: BloomOptions, pixelRatio = 1): BloomSetup {
  return setupBloom(
    stubRenderer(pixelRatio),
    new THREE.Scene(),
    new THREE.OrthographicCamera(),
    options,
  );
}

function bloomPassOf(bloom: BloomSetup): UnrealBloomPass {
  const pass = bloom.composer.passes[1];
  if (!(pass instanceof UnrealBloomPass)) throw new Error('second pass is not UnrealBloomPass');
  return pass;
}

const INVALID: Array<[string, BloomOptions]> = [
  ['strength NaN', { strength: NaN }],
  ['strength -1', { strength: -1 }],
  ['radius Infinity', { radius: Infinity }],
  ['radius NaN', { radius: NaN }],
  ['threshold 1.5', { threshold: 1.5 }],
  ['threshold -0.1', { threshold: -0.1 }],
  ['threshold NaN', { threshold: NaN }],
];

describe('setupBloom', () => {
  it('builds the chain RenderPass -> UnrealBloomPass -> OutputPass, in that order', () => {
    const passes = make().composer.passes;
    expect(passes).toHaveLength(3);
    expect(passes[0]).toBeInstanceOf(RenderPass);
    expect(passes[1]).toBeInstanceOf(UnrealBloomPass);
    expect(passes[2]).toBeInstanceOf(OutputPass);
  });

  it('uses DEFAULT_BLOOM when no options are given', () => {
    const pass = bloomPassOf(make());
    expect(pass.strength).toBe(DEFAULT_BLOOM.strength);
    expect(pass.radius).toBe(DEFAULT_BLOOM.radius);
    expect(pass.threshold).toBe(DEFAULT_BLOOM.threshold);
    expect(DEFAULT_BLOOM).toEqual({ strength: 0.6, radius: 0.4, threshold: 0.75 });
    expect(Object.isFrozen(DEFAULT_BLOOM)).toBe(true);
  });

  it('lets options override the defaults one by one', () => {
    const pass = bloomPassOf(make({ strength: 1.2, threshold: 0.5 }));
    expect(pass.strength).toBe(1.2);
    expect(pass.radius).toBe(DEFAULT_BLOOM.radius);
    expect(pass.threshold).toBe(0.5);
  });

  it('takes its initial resolution from the renderer size times pixel ratio', () => {
    expect(bloomPassOf(make()).resolution.toArray()).toEqual([512, 512]);
    expect(bloomPassOf(make({}, 2)).resolution.toArray()).toEqual([1024, 1024]);
  });

  it('accepts the boundary values 0 and threshold 1', () => {
    expect(() => make({ strength: 0, radius: 0, threshold: 0 })).not.toThrow();
    expect(() => make({ threshold: 1 })).not.toThrow();
  });

  it.each(INVALID)('throws RangeError naming the option for %s', (_label, options) => {
    const name = Object.keys(options)[0];
    expect(() => make(options)).toThrow(RangeError);
    expect(() => make(options)).toThrow(name);
  });
});

describe('BloomSetup.setOptions', () => {
  it('updates the bloom pass fields', () => {
    const bloom = make();
    bloom.setOptions({ strength: 1, radius: 0.1, threshold: 0.9 });
    const pass = bloomPassOf(bloom);
    expect([pass.strength, pass.radius, pass.threshold]).toEqual([1, 0.1, 0.9]);
    bloom.setOptions({ radius: 0.8 });
    expect([pass.strength, pass.radius, pass.threshold]).toEqual([1, 0.8, 0.9]);
  });

  it.each(INVALID)('throws RangeError for %s and leaves the pass unchanged', (_label, options) => {
    const bloom = make();
    const name = Object.keys(options)[0];
    expect(() => bloom.setOptions(options)).toThrow(RangeError);
    expect(() => bloom.setOptions(options)).toThrow(name);
    const pass = bloomPassOf(bloom);
    expect([pass.strength, pass.radius, pass.threshold]).toEqual([0.6, 0.4, 0.75]);
  });
});

describe('BloomSetup.setSize', () => {
  it('updates the bloom pass resolution and its render targets', () => {
    const bloom = make();
    bloom.setSize(1024, 768);
    const pass = bloomPassOf(bloom);
    expect(pass.resolution.toArray()).toEqual([1024, 768]);
    expect([pass.renderTargetBright.width, pass.renderTargetBright.height]).toEqual([512, 384]);
    expect([bloom.composer.renderTarget1.width, bloom.composer.renderTarget1.height]).toEqual([
      1024, 768,
    ]);
  });

  it('applies the pixel ratio to the effective size', () => {
    const bloom = make({}, 2);
    bloom.setSize(300, 200);
    expect(bloomPassOf(bloom).resolution.toArray()).toEqual([600, 400]);
    expect(bloom.composer.renderTarget1.width).toBe(600);
  });

  it.each([
    [0, 10],
    [NaN, 10],
    [10, -5],
    [Infinity, 10],
  ])('ignores setSize(%s, %s)', (width, height) => {
    const bloom = make();
    bloom.setSize(width, height);
    expect(bloomPassOf(bloom).resolution.toArray()).toEqual([512, 512]);
    expect(bloom.composer.renderTarget1.width).toBe(512);
  });
});

describe('BloomSetup.dispose', () => {
  it('disposes composer and bloom render targets, and is safe to call twice', () => {
    const bloom = make();
    const pass = bloomPassOf(bloom);
    const disposed: string[] = [];
    bloom.composer.renderTarget1.addEventListener('dispose', () => disposed.push('rt1'));
    bloom.composer.renderTarget2.addEventListener('dispose', () => disposed.push('rt2'));
    pass.renderTargetBright.addEventListener('dispose', () => disposed.push('bright'));
    pass.compositeMaterial.addEventListener('dispose', () => disposed.push('composite'));

    // The stub renderer has no dispose(); calling it would throw, so this also checks
    // that the renderer is left alone.
    expect(() => bloom.dispose()).not.toThrow();
    expect(() => bloom.dispose()).not.toThrow();
    expect(disposed.sort()).toEqual(['bright', 'composite', 'rt1', 'rt2']);
  });

  it('turns render, setSize and setOptions into no-ops', () => {
    const bloom = make();
    bloom.dispose();
    // render() would need a real GL context if it reached the composer.
    expect(() => bloom.render()).not.toThrow();
    expect(() => bloom.setSize(1024, 768)).not.toThrow();
    expect(() => bloom.setOptions({ strength: 2 })).not.toThrow();
    const pass = bloomPassOf(bloom);
    expect(pass.resolution.toArray()).toEqual([512, 512]);
    expect(pass.strength).toBe(DEFAULT_BLOOM.strength);
  });
});
