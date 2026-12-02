// CreatureRenderer - Manages Three.js meshes for critters
// Syncs with game state and interpolates movement between beats. The models lead the state by
// one beat (see update()), so a critter reaches a cell at the beat boundary where its note plays.
//
// The renderer owns each model's group transform: position (the lerp between cells plus the hop
// from facing.ts) and rotation.y (the heading). A model's userData.animate() moves only its
// children, never the group.
//
// NOTE: Particles and critter pulses are inert until updateEffects(deltaTime) is called.
// The render loop (startApp) must call updateEffects(dt) each frame, after interpolate(), so a
// pulse's emissive write lands after the models' own per-frame animate().

import * as THREE from 'three';
import type { State, Critter, CritterType, NoteEvent } from '../../core/model/types.js';
import { COLOR_COUNT } from '../../core/model/index.js';
import { glowEnvelope, noteGlowColor, PULSE_TARGET } from '../effects/noteGlow.js';
import { directionToAngle, hopHeight } from './facing.js';
import { createCreatureModel } from './models/index.js';
import { ParticleSystem } from './particles.js';

/**
 * Length of a critter pulse in seconds, the same as the cell flash (FLASH_LIFETIME) so a critter
 * and its cell fade together. The emissive swells from the base to the glow colour over
 * GLOW_ATTACK, decays back, and the exact base emissive is restored at this age.
 */
export const PULSE_LIFETIME = 0.45;

/** A MeshStandardMaterial of one critter's model and its emissive when the model was created. */
interface MaterialBase {
  material: THREE.MeshStandardMaterial;
  baseEmissive: THREE.Color;
  baseIntensity: number;
}

interface CritterMesh {
  group: THREE.Group;
  targetPosition: THREE.Vector3;
  currentPosition: THREE.Vector3;
  critter: Critter;
  /** Every distinct MeshStandardMaterial in the model, each listed once. */
  materials: MaterialBase[];
  /** Seconds since the pulse started; null while not pulsing. */
  pulseAge: number | null;
  /** Glow colour of the current pulse (linear RGB, HDR). */
  pulseGlow: THREE.Color;
}

function isNoteColorIndex(value: number): boolean {
  return Number.isInteger(value) && value >= 0 && value < COLOR_COUNT;
}

/**
 * Collect the model's MeshStandardMaterials once each and record their base emissive.
 * Meshes inside one model may share a material (the ghost's two eyes use one), so the Set keeps
 * each material once. Materials are not shared between critters: every create*() model factory
 * builds its own materials on each call. A factory that hoisted a material to module scope would
 * make one critter's pulse light every critter of that type.
 */
function collectMaterialBases(group: THREE.Object3D): MaterialBase[] {
  const unique = new Set<THREE.MeshStandardMaterial>();
  group.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    const materials: THREE.Material[] = Array.isArray(object.material)
      ? object.material
      : [object.material];
    for (const material of materials) {
      if (material instanceof THREE.MeshStandardMaterial) unique.add(material);
    }
  });
  return Array.from(unique, (material) => ({
    material,
    baseEmissive: material.emissive.clone(),
    baseIntensity: material.emissiveIntensity,
  }));
}

/**
 * Manages 3D creatures in the scene
 * Syncs with State and interpolates smooth movement between beats
 */
export class CreatureRenderer {
  private scene: THREE.Scene;
  private gridSize: { width: number; height: number };
  private critterMeshes: Map<number, CritterMesh> = new Map();
  private cellSize: number = 1.0; // World units per grid cell
  private particleSystem: ParticleSystem | null = null;
  private pendingPixelsPerUnit: number | null = null;
  /** Reused by applyPulseWeight for the rest emissive, so a pulse frame allocates no Color. */
  private readonly restScratch = new THREE.Color();

  constructor(scene: THREE.Scene, gridSize: { width: number; height: number }) {
    this.scene = scene;
    this.gridSize = gridSize;
  }

  /**
   * Sync the models with `state` and set where each critter travels during the coming beat.
   *
   * Visual lead of one beat: a note sounds, and its cell flash and critter pulse fire, at the
   * beat boundary where step() moves the critter onto the cell. So during the beat before that
   * boundary the model travels from its cell in `state` to its cell in `next` (the state the
   * next step will return), and interpolate(1) puts it there exactly at the boundary. For every
   * critter in `state`:
   * - currentPosition is its cell in `state` (where interpolate(0) shows it);
   * - targetPosition is the cell of the critter with the same id in `next`, or its cell in
   *   `state` when `next` is omitted or has no critter with that id.
   * With one argument every critter therefore stands still on its state cell (paused).
   *
   * Each model's rotation.y is snapped to directionToAngle() of the direction it travels this
   * beat: the direction of the same-id critter in `next` when there is one, otherwise its
   * direction in `state`. At an edge, step() reverses the direction and moves the critter one cell
   * back, so `next` already carries the bounce and the model faces the way it actually moves.
   *
   * `next` is only read for positions and headings. The caller computes it with step(state) and
   * must not push it to the scheduler or fire its notes.
   *
   * A new critter gets a model placed on its state cell. A critter missing from `state` loses its
   * model, together with any pulse in flight.
   */
  update(state: State, next?: State): void {
    const currentIds = new Set(state.critters.map((c) => c.id));
    const nextById = new Map<number, Critter>();
    if (next) {
      for (const critter of next.critters) nextById.set(critter.id, critter);
    }

    // Remove meshes for critters that no longer exist. The pulse state lives on the entry, so it
    // is dropped with it.
    for (const [id, mesh] of this.critterMeshes.entries()) {
      if (!currentIds.has(id)) {
        this.scene.remove(mesh.group);
        this.critterMeshes.delete(id);
      }
    }

    // Add or update meshes
    for (const critter of state.critters) {
      const existing = this.critterMeshes.get(critter.id);
      const from = this.gridToWorld(critter.position.x, critter.position.y);
      const ahead = nextById.get(critter.id);
      const to = ahead ? this.gridToWorld(ahead.position.x, ahead.position.y) : from.clone();
      const heading = directionToAngle((ahead ?? critter).direction);

      if (existing) {
        // Both ends are set from the states, so the result never depends on how far the last
        // interpolate() got.
        existing.currentPosition.copy(from);
        existing.targetPosition.copy(to);
        existing.group.rotation.y = heading;
        existing.critter = critter;
      } else {
        // Create new mesh for new critter, standing on its state cell
        const model = this.createCreatureModel(critter.type);

        model.position.copy(from);
        model.rotation.y = heading;

        this.scene.add(model);

        this.critterMeshes.set(critter.id, {
          group: model,
          targetPosition: to,
          currentPosition: from,
          critter,
          materials: collectMaterialBases(model),
          pulseAge: null,
          pulseGlow: new THREE.Color(),
        });
      }
    }
  }

  /**
   * Interpolate movement between beats: currentPosition at 0, targetPosition at 1 (eased) on X/Z,
   * and the group raised by hopHeight(beatProgress) on Y. The hop is 0 at both beat ends, so a
   * critter rests on the ground at each boundary and while paused (the frame loop holds at 1).
   * At 1 the target is also copied into the current position; update() sets both ends anyway.
   * @param beatProgress 0.0 at beat start, 1.0 at next beat
   */
  interpolate(beatProgress: number): void {
    // Apply easing for smooth movement
    const t = this.easeInOutQuad(beatProgress);
    const hop = hopHeight(beatProgress);

    for (const mesh of this.critterMeshes.values()) {
      // Interpolate position on X/Z. The cell centres sit on the ground plane (y = 0, see
      // gridToWorld), so the hop height is the group's whole y.
      mesh.group.position.lerpVectors(mesh.currentPosition, mesh.targetPosition, t);
      mesh.group.position.y = hop;

      // Call creature-specific animation if available
      if (mesh.group.userData.animate) {
        const time = performance.now() / 1000;
        mesh.group.userData.animate(time, beatProgress);
      }
    }

    // At beat end, update current positions
    if (beatProgress >= 1.0) {
      for (const mesh of this.critterMeshes.values()) {
        mesh.currentPosition.copy(mesh.targetPosition);
      }
    }
  }

  /**
   * Trigger visual effect when critter plays a note: pulse the critter's model in the note's
   * glow colour (skipped when no model has note.critterId) and burst particles at the cell.
   */
  triggerNoteEffect(note: NoteEvent): void {
    this.startPulse(note);

    // Lazily create particle system
    if (!this.particleSystem) {
      this.particleSystem = new ParticleSystem(this.scene);
      if (this.pendingPixelsPerUnit !== null)
        this.particleSystem.setPixelsPerUnit(this.pendingPixelsPerUnit);
    }

    // Map grid coordinates to world position
    const worldPos = this.gridToWorld(note.x, note.y);

    // Trigger particle burst
    this.particleSystem.trigger(
      { x: worldPos.x, y: worldPos.z },
      note.colorIndex,
      note.critterType,
    );
  }

  /**
   * Advance particles and critter pulses. Must be called each frame by the render loop, after
   * interpolate(). A pulse blends each material's emissive between its base and the glow colour
   * by glowEnvelope over PULSE_LIFETIME (fade in over GLOW_ATTACK, then decay), then restores the
   * exact base emissive and intensity. A deltaTime that is not a finite number > 0 changes
   * nothing.
   * @param deltaTime Time in seconds since last frame
   */
  updateEffects(deltaTime: number): void {
    if (!Number.isFinite(deltaTime) || deltaTime <= 0) return;

    if (this.particleSystem) {
      this.particleSystem.update(deltaTime);
    }

    for (const mesh of this.critterMeshes.values()) {
      if (mesh.pulseAge === null) continue;
      mesh.pulseAge += deltaTime;

      if (mesh.pulseAge >= PULSE_LIFETIME) {
        mesh.pulseAge = null;
        for (const base of mesh.materials) {
          base.material.emissive.copy(base.baseEmissive);
          base.material.emissiveIntensity = base.baseIntensity;
        }
        continue;
      }

      this.applyPulseWeight(mesh, glowEnvelope(mesh.pulseAge, PULSE_LIFETIME));
    }
  }

  /**
   * Set the particle point size scale: drawing-buffer pixels per world unit.
   * The value is kept and applied to the particle system when it is created lazily, so this can
   * be called before the first note. Call it again after every resize.
   */
  setParticlePixelsPerUnit(pxPerUnit: number): void {
    this.pendingPixelsPerUnit = pxPerUnit;
    if (this.particleSystem) this.particleSystem.setPixelsPerUnit(pxPerUnit);
  }

  /**
   * Clean up all resources
   */
  dispose(): void {
    for (const mesh of this.critterMeshes.values()) {
      this.scene.remove(mesh.group);
    }
    this.critterMeshes.clear();

    if (this.particleSystem) {
      this.particleSystem.dispose();
      this.particleSystem = null;
    }
  }

  /**
   * Start (or restart at age 0) the pulse of the critter that played the note. Skipped when no
   * model has note.critterId, or when note.colorIndex is not a palette index (noteGlowColor
   * would throw, and this runs inside the scheduler's step).
   */
  private startPulse(note: NoteEvent): void {
    const mesh = this.critterMeshes.get(note.critterId);
    if (!mesh || !isNoteColorIndex(note.colorIndex)) return;

    mesh.pulseGlow.copy(noteGlowColor(note.colorIndex, PULSE_TARGET));
    mesh.pulseAge = 0;
    // With the fade-in, the weight at age 0 is 0: the critter shows its rest emissive and the
    // glow swells in over the next frames.
    this.applyPulseWeight(mesh, glowEnvelope(0, PULSE_LIFETIME));
  }

  /**
   * Set every material of a pulsing critter to the blend from its rest contribution (base colour
   * x base intensity) to the pulse glow, at intensity 1. At weight 0 this shows the same emissive
   * as the restored base.
   */
  private applyPulseWeight(mesh: CritterMesh, weight: number): void {
    const rest = this.restScratch;
    for (const base of mesh.materials) {
      rest.copy(base.baseEmissive).multiplyScalar(base.baseIntensity);
      base.material.emissive.lerpColors(rest, mesh.pulseGlow, weight);
      base.material.emissiveIntensity = 1;
    }
  }

  /**
   * Convert grid coordinates to world coordinates
   */
  private gridToWorld(x: number, y: number): THREE.Vector3 {
    // Center the grid at origin
    const offsetX = -(this.gridSize.width * this.cellSize) / 2 + this.cellSize / 2;
    const offsetY = -(this.gridSize.height * this.cellSize) / 2 + this.cellSize / 2;

    return new THREE.Vector3(
      x * this.cellSize + offsetX,
      0, // Creatures sit on ground plane
      y * this.cellSize + offsetY,
    );
  }

  /**
   * Create 3D model for a creature type
   * Supports all four creature types: ghost, pumpkin, bat, spider
   */
  private createCreatureModel(type: CritterType): THREE.Group {
    return createCreatureModel(type);
  }

  /**
   * Smooth easing function (ease in-out quadratic)
   */
  private easeInOutQuad(t: number): number {
    return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
  }
}
