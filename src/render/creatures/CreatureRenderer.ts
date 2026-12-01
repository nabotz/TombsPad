// CreatureRenderer - Manages Three.js meshes for critters
// Syncs with game state and interpolates movement between beats

import * as THREE from 'three';
import type { State, Critter, CritterType } from '../../core/critters/types.js';
import { createGhost } from './models/ghost.js';

interface CritterMesh {
  group: THREE.Group;
  targetPosition: THREE.Vector3;
  currentPosition: THREE.Vector3;
  critter: Critter;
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

  constructor(scene: THREE.Scene, gridSize: { width: number; height: number }) {
    this.scene = scene;
    this.gridSize = gridSize;
  }

  /**
   * Update meshes to match current state
   * Call this after step() to set target positions
   */
  update(state: State): void {
    const currentIds = new Set(state.critters.map(c => c.id));

    // Remove meshes for critters that no longer exist
    for (const [id, mesh] of this.critterMeshes.entries()) {
      if (!currentIds.has(id)) {
        this.scene.remove(mesh.group);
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
      } else {
        // Create new mesh for new critter
        const model = this.createCreatureModel(critter.type);
        const worldPos = this.gridToWorld(critter.position.x, critter.position.y);

        model.position.copy(worldPos);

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
  interpolate(beatProgress: number): void {
    // Apply easing for smooth movement
    const t = this.easeInOutQuad(beatProgress);

    for (const mesh of this.critterMeshes.values()) {
      // Interpolate position
      mesh.group.position.lerpVectors(
        mesh.currentPosition,
        mesh.targetPosition,
        t
      );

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
   * Trigger visual effect when critter plays a note
   */
  triggerNoteEffect(critterType: CritterType, position: { x: number; y: number }): void {
    // TODO: Task 16 - Implement particle system
    // For now, just log
    console.log(`Note triggered by ${critterType} at (${position.x}, ${position.y})`);
  }

  /**
   * Clean up all resources
   */
  dispose(): void {
    for (const mesh of this.critterMeshes.values()) {
      this.scene.remove(mesh.group);
    }
    this.critterMeshes.clear();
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
      y * this.cellSize + offsetY
    );
  }

  /**
   * Create 3D model for a creature type
   * Currently only supports ghost (Task 6)
   */
  private createCreatureModel(type: CritterType): THREE.Group {
    switch (type) {
      case 'ghost':
        return createGhost();
      case 'pumpkin':
      case 'bat':
      case 'spider':
        // TODO: Tasks 9-11 - Implement other creature models
        throw new Error(`Creature type ${type} not implemented yet`);
    }
  }

  /**
   * Smooth easing function (ease in-out quadratic)
   */
  private easeInOutQuad(t: number): number {
    return t < 0.5
      ? 2 * t * t
      : 1 - Math.pow(-2 * t + 2, 2) / 2;
  }
}

