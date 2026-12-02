// CreatureRenderer - Manages Three.js meshes for critters
// Syncs with game state and interpolates movement between beats
//
// NOTE: Particles are inert until updateParticles(deltaTime) is called.
// Whoever builds the render loop (playground page / task 19) must call
// updateParticles(dt) each frame to animate the particle system.

import * as THREE from 'three';
import type { State, Critter, Direction, NoteEvent } from '../../core/model/types.js';
import { createCreatureModel } from './models/index.js';
import { ParticleSystem } from './particles.js';

interface CritterMesh {
  group: THREE.Group;
  targetPosition: THREE.Vector3;
  currentPosition: THREE.Vector3;
  critter: Critter;
}

const HEADING: Readonly<Record<Direction, number>> = {
  up: Math.PI,
  down: 0,
  left: -Math.PI / 2,
  right: Math.PI / 2,
};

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

  constructor(scene: THREE.Scene, gridSize: { width: number; height: number }) {
    this.scene = scene;
    this.gridSize = gridSize;
  }

  /**
   * Update meshes to match current state
   * Call this after step() to set target positions
   */
  update(state: State): void {
    const current = new Map(state.critters.map((critter) => [critter.id, critter]));

    // Remove meshes for critters that no longer exist
    for (const [id, mesh] of this.critterMeshes.entries()) {
      if (current.get(id)?.type !== mesh.critter.type) {
        this.removeModel(mesh.group);
        this.critterMeshes.delete(id);
      }
    }

    // Add or update meshes
    for (const critter of state.critters) {
      const existing = this.critterMeshes.get(critter.id);

      if (existing) {
        // Update target position for existing critter
        existing.targetPosition.copy(this.gridToWorld(critter.position.x, critter.position.y));
        existing.critter = critter;
        existing.group.rotation.y = HEADING[critter.direction];
      } else {
        // Create new mesh for new critter
        const model = createCreatureModel(critter.type);
        const worldPos = this.gridToWorld(critter.position.x, critter.position.y);

        model.position.copy(worldPos);
        model.rotation.y = HEADING[critter.direction];

        this.scene.add(model);

        this.critterMeshes.set(critter.id, {
          group: model,
          targetPosition: worldPos.clone(),
          currentPosition: worldPos.clone(),
          critter,
        });
      }
    }
  }

  /**
   * Interpolate movement between beats
   * @param beatProgress 0.0 at beat start, 1.0 at next beat
   */
  interpolate(beatProgress: number, reducedMotion = false): void {
    // Apply easing for smooth movement
    const t = this.easeInOutQuad(beatProgress);
    // Hold the clay poses in short exposures while the path follows the existing audio clock.
    const time = reducedMotion ? 0 : Math.floor((performance.now() / 1000) * 12) / 12;
    const pose = reducedMotion ? 0 : Math.floor(beatProgress * 8) / 8;

    for (const mesh of this.critterMeshes.values()) {
      // Interpolate position
      mesh.group.position.lerpVectors(mesh.currentPosition, mesh.targetPosition, t);

      // Call creature-specific animation if available
      if (mesh.group.userData.animate) {
        mesh.group.userData.animate(time, pose);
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
   * Trigger visual effect when critter plays a note
   */
  triggerNoteEffect(note: NoteEvent): void {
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
   * Update particle animations
   * Must be called each frame by the render loop
   * @param deltaTime Time in seconds since last frame
   */
  updateParticles(deltaTime: number): void {
    if (this.particleSystem) {
      this.particleSystem.update(deltaTime);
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
      this.removeModel(mesh.group);
    }
    this.critterMeshes.clear();

    if (this.particleSystem) {
      this.particleSystem.dispose();
      this.particleSystem = null;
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

  private removeModel(model: THREE.Group): void {
    model.removeFromParent();
    const disposables = new Set<THREE.BufferGeometry | THREE.Material>();
    model.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      disposables.add(object.geometry);
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      for (const material of materials) disposables.add(material);
    });
    for (const disposable of disposables) disposable.dispose();
  }

  /**
   * Smooth easing function (ease in-out quadratic)
   */
  private easeInOutQuad(t: number): number {
    return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
  }
}
