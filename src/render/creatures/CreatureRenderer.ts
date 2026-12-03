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

interface GridCell {
  readonly x: number;
  readonly y: number;
}

interface CritterMesh {
  group: THREE.Group;
  targetPosition: THREE.Vector3;
  currentPosition: THREE.Vector3;
  /** Grid cell behind currentPosition, kept so a grid resize can recompute the world point. */
  fromCell: GridCell;
  /** Grid cell behind targetPosition. */
  toCell: GridCell;
  /**
   * Beat phase at which this mesh starts its walk. 0 for every critter except one added mid-beat,
   * which stands on its cell until this phase and then covers the walk in the rest of the beat.
   */
  startPhase: number;
  critter: Critter;
}

/** Options for CreatureRenderer.update. */
export interface CreatureUpdateOptions {
  /**
   * Current beat phase (0..1). A critter id that gets a new mesh in this call starts its walk at
   * this phase, so a critter placed mid-beat appears on the cell it was placed on and still
   * arrives at its next cell on the beat. Ignored when not finite.
   */
  readonly enterPhase?: number;
}

/** Latest phase a walk may start at, so the remaining beat never has zero length. */
const MAX_ENTER_PHASE = 0.99;

function sameCell(a: GridCell, b: GridCell): boolean {
  return a.x === b.x && a.y === b.y;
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
    this.gridSize = { width: gridSize.width, height: gridSize.height };
  }

  /**
   * Change the grid size used to place critters, and move every mesh to its cell at that size.
   *
   * Cells map to world points centred on the origin, cell (x, y) at
   * (x - (width - 1) / 2, 0, y - (height - 1) / 2), the same centring Canvas uses for its tiles
   * (col - 7.5 at 16). Both ends of each critter's walk are recomputed from their stored cells.
   * The mesh itself is shifted by the same offset change, so a walk in progress keeps its
   * progress instead of jumping.
   *
   * A width or height that is not a positive integer is ignored: the call does nothing. A size
   * equal to the current one is also a no-op.
   */
  setGridSize(size: { width: number; height: number }): void {
    const { width, height } = size;
    const valid = (n: number): boolean => Number.isInteger(n) && n >= 1;
    if (!valid(width) || !valid(height)) return;
    if (width === this.gridSize.width && height === this.gridSize.height) return;

    const before = this.gridToWorld(0, 0);
    this.gridSize = { width, height };
    const shift = this.gridToWorld(0, 0).sub(before);

    for (const mesh of this.critterMeshes.values()) {
      mesh.currentPosition.copy(this.gridToWorld(mesh.fromCell.x, mesh.fromCell.y));
      mesh.targetPosition.copy(this.gridToWorld(mesh.toCell.x, mesh.toCell.y));
      mesh.group.position.add(shift);
    }
  }

  /**
   * Sync meshes with the critters and set where each one travels during the coming beat.
   *
   * The live set is `next ?? state`: it decides which meshes exist, their type and heading.
   * - update(state): every critter stands on its `state` cell (currentPosition and
   *   targetPosition are both that cell).
   * - update(state, next): each live critter walks from its cell in `state` to its cell in
   *   `next`, so interpolate(1) puts it where its note sounds. A critter id that is only in
   *   `next` starts and stays at its `next` cell.
   * Meshes whose id is missing from the live set, or whose type changed, are removed.
   * `next` is only read; the caller must not schedule its notes.
   * `options.enterPhase` only affects meshes created in this call (see CreatureUpdateOptions).
   * An existing mesh keeps its start phase while its start cell stays the same, so a second edit in
   * the same beat (including turning it) does not make a just-placed critter jump.
   */
  update(state: State, next?: State, options?: CreatureUpdateOptions): void {
    const rawEnter = options?.enterPhase;
    const enterPhase =
      rawEnter !== undefined && Number.isFinite(rawEnter)
        ? Math.min(MAX_ENTER_PHASE, Math.max(0, rawEnter))
        : 0;
    const currentById = new Map(state.critters.map((critter) => [critter.id, critter]));
    const live = (next ?? state).critters;
    const liveById = new Map(live.map((critter) => [critter.id, critter]));

    // Remove meshes for critters that no longer exist or changed type
    for (const [id, mesh] of this.critterMeshes.entries()) {
      if (liveById.get(id)?.type !== mesh.critter.type) {
        this.removeModel(mesh.group);
        this.critterMeshes.delete(id);
      }
    }

    // Add or update meshes
    for (const critter of live) {
      const existing = this.critterMeshes.get(critter.id);
      const fromCell = currentById.get(critter.id)?.position ?? critter.position;
      const from = this.gridToWorld(fromCell.x, fromCell.y);
      const to = this.gridToWorld(critter.position.x, critter.position.y);

      if (existing) {
        // Both ends come from the states, so the result never depends on how far the last
        // interpolate() got.
        // Only a new start cell ends the entry. Turning a just-placed critter changes its target
        // but not its start, so it keeps standing; a real step always moves fromCell.
        if (!sameCell(existing.fromCell, fromCell)) existing.startPhase = 0;
        existing.currentPosition.copy(from);
        existing.targetPosition.copy(to);
        existing.fromCell = { x: fromCell.x, y: fromCell.y };
        existing.toCell = { x: critter.position.x, y: critter.position.y };
        existing.critter = critter;
        existing.group.rotation.y = HEADING[critter.direction];
      } else {
        // Create new mesh for new critter, standing on its start cell
        const model = createCreatureModel(critter.type);

        model.position.copy(from);
        model.rotation.y = HEADING[critter.direction];

        this.scene.add(model);

        this.critterMeshes.set(critter.id, {
          group: model,
          targetPosition: to,
          currentPosition: from,
          fromCell: { x: fromCell.x, y: fromCell.y },
          toCell: { x: critter.position.x, y: critter.position.y },
          startPhase: enterPhase,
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
    // Hold the clay poses in short exposures while the path follows the existing audio clock.
    const time = reducedMotion ? 0 : Math.floor((performance.now() / 1000) * 12) / 12;
    const pose = reducedMotion ? 0 : Math.floor(beatProgress * 8) / 8;

    for (const mesh of this.critterMeshes.values()) {
      // Interpolate position. A mesh with a start phase stays put until it, then walks the rest.
      const local =
        mesh.startPhase > 0
          ? Math.min(1, Math.max(0, (beatProgress - mesh.startPhase) / (1 - mesh.startPhase)))
          : beatProgress;
      const t = this.easeInOutQuad(local);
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
        mesh.fromCell = mesh.toCell;
        mesh.startPhase = 0;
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
