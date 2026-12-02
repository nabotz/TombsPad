// ParticleSystem - Particle burst effect for note triggers
// Manages a pool of particles with deterministic spawning

import * as THREE from 'three';
import { COLOR_COUNT } from '../../core/model/index.js';
import type { CritterType } from '../../core/model/types.js';
import { noteGlowColor, PARTICLE_TARGET } from '../effects/noteGlow.js';

const MAX_PARTICLES = 1000;
const PARTICLE_LIFETIME = 0.5; // seconds
const GOLDEN_ANGLE = 2.399963229728653; // radians

interface Particle {
  active: boolean;
  age: number;
  lifetime: number;
  px: number;
  py: number;
  pz: number;
  vx: number;
  vy: number;
  vz: number;
  color: THREE.Color;
  initialSize: number;
  critterType: CritterType;
}

interface BurstConfig {
  count: number;
  radius: number;
  speed: number;
  upwardVelocity: number;
  gravity: number;
  initialSize: number;
}

const BURST_CONFIGS: Record<CritterType, BurstConfig> = {
  ghost: {
    count: 12,
    radius: 0.3,
    speed: 0.8,
    upwardVelocity: 1.5,
    gravity: 1.2,
    initialSize: 0.08,
  },
  pumpkin: {
    count: 18,
    radius: 0.5,
    speed: 2.0,
    upwardVelocity: 1.0,
    gravity: 3.0,
    initialSize: 0.05,
  },
  bat: {
    count: 15,
    radius: 0.35,
    speed: 2.5,
    upwardVelocity: 1.2,
    gravity: 4.0,
    initialSize: 0.04,
  },
  spider: {
    count: 16,
    radius: 0.4,
    speed: 1.0,
    upwardVelocity: 0.3,
    gravity: 0.8,
    initialSize: 0.03,
  },
};

export class ParticleSystem {
  private scene: THREE.Scene | null;
  private points: THREE.Points | null = null;
  private geometry: THREE.BufferGeometry | null = null;
  private material: THREE.ShaderMaterial | null = null;
  private particles: Particle[] = [];
  private nextParticleIndex = 0;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.initializePool();
  }

  private initializePool(): void {
    if (!this.scene) return;

    // Create particle pool
    this.particles = Array.from({ length: MAX_PARTICLES }, () => ({
      active: false,
      age: 0,
      lifetime: PARTICLE_LIFETIME,
      px: 0,
      py: -1000,
      pz: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      color: new THREE.Color(0xffffff),
      initialSize: 0,
      critterType: 'ghost' as CritterType,
    }));

    // Create buffer geometry with preallocated attributes
    this.geometry = new THREE.BufferGeometry();

    const positions = new Float32Array(MAX_PARTICLES * 3);
    const colors = new Float32Array(MAX_PARTICLES * 4); // RGBA
    const sizes = new Float32Array(MAX_PARTICLES);

    // Park inactive particles offscreen with zero size and alpha
    for (let i = 0; i < MAX_PARTICLES; i++) {
      positions[i * 3 + 1] = -1000;
      sizes[i] = 0;
      colors[i * 4 + 3] = 0; // alpha = 0
    }

    this.geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    this.geometry.setAttribute('color', new THREE.BufferAttribute(colors, 4));
    this.geometry.setAttribute('size', new THREE.BufferAttribute(sizes, 1));

    // pxPerUnit = canvasHeightPx / (camera.top - camera.bottom)
    // Default: 512px / 16 world units = 32
    // Create shader material
    this.material = new THREE.ShaderMaterial({
      uniforms: {
        uPixelsPerUnit: { value: 32.0 },
      },
      vertexShader: `
        attribute vec4 color;
        attribute float size;
        uniform float uPixelsPerUnit;
        varying vec4 vColor;
        
        void main() {
          vColor = color;
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = size * uPixelsPerUnit;
          gl_Position = projectionMatrix * mvPosition;
        }
      `,
      fragmentShader: `
        varying vec4 vColor;
        
        void main() {
          vec2 center = gl_PointCoord - vec2(0.5);
          if (length(center) > 0.5) discard;
          gl_FragColor = vec4(vColor.rgb * vColor.a, vColor.a);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    // Create points object
    this.points = new THREE.Points(this.geometry, this.material);
    // The pool parks unused slots far below the grid, so the bounding sphere three computes once
    // sits outside the camera frustum and the whole object gets culled. The object is always near
    // the grid and costs one draw call, so skip the culling test entirely.
    this.points.frustumCulled = false;
    this.scene.add(this.points);
  }

  trigger(
    position: { readonly x: number; readonly y: number },
    colorIndex: number,
    critterType: CritterType,
  ): void {
    if (!this.geometry || !this.particles.length) return;
    // noteGlowColor throws RangeError on a bad index; a bad note must not throw in the render
    // loop, so an index that is not an integer in 0..COLOR_COUNT-1 (incl. NaN) spawns nothing.
    if (!Number.isInteger(colorIndex) || colorIndex < 0 || colorIndex >= COLOR_COUNT) return;

    const config = BURST_CONFIGS[critterType];
    // HDR linear RGB at PARTICLE_TARGET luminance (1.2), computed once per burst. The colour
    // attribute is Float32 and the shader writes it straight to the composer's HalfFloat target
    // with no tone mapping, so values above 1.0 reach the bloom pass's threshold of 1.0.
    const burstColor = noteGlowColor(colorIndex, PARTICLE_TARGET);
    const spawnY = 0.4;

    // Spawn particles
    for (let i = 0; i < config.count; i++) {
      // Find next particle slot (oldest first if at capacity)
      const particle = this.particles[this.nextParticleIndex];
      this.nextParticleIndex = (this.nextParticleIndex + 1) % MAX_PARTICLES;

      // Calculate deterministic direction using golden angle
      const angle = i * GOLDEN_ANGLE;
      const dirX = Math.cos(angle);
      const dirZ = Math.sin(angle);

      // Initialize particle
      particle.active = true;
      particle.age = 0;
      particle.lifetime = PARTICLE_LIFETIME;
      particle.px = position.x;
      particle.py = spawnY;
      particle.pz = position.y;
      particle.vx = dirX * config.speed * config.radius;
      particle.vy = config.upwardVelocity;
      particle.vz = dirZ * config.speed * config.radius;
      particle.color.copy(burstColor);
      particle.initialSize = config.initialSize;
      particle.critterType = critterType;
    }
  }

  setPixelsPerUnit(pxPerUnit: number): void {
    if (!this.material) return;
    if (!Number.isFinite(pxPerUnit) || pxPerUnit <= 0) return;
    this.material.uniforms.uPixelsPerUnit.value = pxPerUnit;
  }

  update(deltaTime: number): void {
    if (!this.geometry || !this.particles.length || deltaTime <= 0) return;

    const positions = this.geometry.getAttribute('position') as THREE.BufferAttribute;
    const colors = this.geometry.getAttribute('color') as THREE.BufferAttribute;
    const sizes = this.geometry.getAttribute('size') as THREE.BufferAttribute;

    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.particles[i];

      if (!p.active) {
        // Hide inactive particles
        positions.setXYZ(i, 0, -1000, 0);
        sizes.setX(i, 0);
        colors.setXYZW(i, 0, 0, 0, 0);
        continue;
      }

      // Update age
      p.age += deltaTime;

      if (p.age >= p.lifetime) {
        // Particle expired
        p.active = false;
        positions.setXYZ(i, 0, -1000, 0);
        sizes.setX(i, 0);
        colors.setXYZW(i, 0, 0, 0, 0);
        continue;
      }

      // Get critter-specific gravity
      const config = BURST_CONFIGS[p.critterType];

      // Apply gravity
      p.vy -= config.gravity * deltaTime;

      // Update position
      p.px += p.vx * deltaTime;
      p.py += p.vy * deltaTime;
      p.pz += p.vz * deltaTime;

      // Calculate fade and size over lifetime
      const t = p.age / p.lifetime;
      const alpha = 1.0 - t; // Linear fade
      const size = p.initialSize * (1.0 - t * 0.6);

      // Update buffers
      positions.setXYZ(i, p.px, p.py, p.pz);
      colors.setXYZW(i, p.color.r, p.color.g, p.color.b, alpha);
      sizes.setX(i, size);
    }

    positions.needsUpdate = true;
    colors.needsUpdate = true;
    sizes.needsUpdate = true;
  }

  dispose(): void {
    if (!this.scene) return;

    if (this.points) {
      this.scene.remove(this.points);
      this.points = null;
    }

    if (this.geometry) {
      this.geometry.dispose();
      this.geometry = null;
    }

    if (this.material) {
      this.material.dispose();
      this.material = null;
    }

    this.particles = [];
    this.scene = null;
  }
}
