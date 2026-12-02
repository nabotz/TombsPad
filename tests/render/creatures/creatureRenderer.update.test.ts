// CreatureRenderer.update(state, next?): the one-beat visual lead.
// A critter's model starts each beat on its cell in `state` (current) and travels to its cell in
// `next` (target), so it arrives at the beat boundary where that step plays its note.
// Node only: Three.js objects, no WebGL renderer, DOM or Web Audio.

import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { CreatureRenderer } from '../../../src/render/creatures/CreatureRenderer.js';
import { createInitialState } from '../../../src/core/model/index.js';
import type { Critter, Direction, State } from '../../../src/core/model/index.js';
import { placeCritter } from '../../../src/core/critters/placement.js';

/** Default grid is 16 x 16, so the centre of cell i is at i - 7.5 on X (column) and Z (row). */
const SIZE = 16;

/** The renderer's private per-critter entry, read here to check both ends of the move. */
interface MeshView {
  group: THREE.Group;
  currentPosition: THREE.Vector3;
  targetPosition: THREE.Vector3;
}

function meshesOf(renderer: CreatureRenderer): Map<number, MeshView> {
  return (renderer as unknown as { critterMeshes: Map<number, MeshView> }).critterMeshes;
}

function cellCentre(x: number, y: number): THREE.Vector3 {
  return new THREE.Vector3(x - SIZE / 2 + 0.5, 0, y - SIZE / 2 + 0.5);
}

function place(state: State, x: number, y: number, direction: Direction = 'right'): State {
  const result = placeCritter(state, { x, y }, 'ghost', direction);
  expect(result.success).toBe(true);
  return result.state;
}

/** `state` with each listed critter moved to a new cell; critters not listed keep theirs. */
function moved(state: State, moves: Record<number, { x: number; y: number }>): State {
  const critters: Critter[] = state.critters.map((c) =>
    moves[c.id] ? { ...c, position: { ...moves[c.id] } } : c,
  );
  return { ...state, critters };
}

function setup(): { scene: THREE.Scene; renderer: CreatureRenderer } {
  const scene = new THREE.Scene();
  return { scene, renderer: new CreatureRenderer(scene, { width: SIZE, height: SIZE }) };
}

describe('CreatureRenderer.update', () => {
  it('with one argument puts current and target on the state cell', () => {
    const { renderer } = setup();
    const state = place(createInitialState(), 3, 3);
    renderer.update(state);

    const mesh = meshesOf(renderer).get(state.critters[0].id)!;
    expect(mesh.currentPosition.toArray()).toEqual(cellCentre(3, 3).toArray());
    expect(mesh.targetPosition.toArray()).toEqual(cellCentre(3, 3).toArray());
  });

  it("with next puts current on the state cell and target on next's cell", () => {
    const { renderer } = setup();
    const s0 = place(createInitialState(), 3, 3);
    const id = s0.critters[0].id;
    const s1 = moved(s0, { [id]: { x: 4, y: 3 } });
    const s2 = moved(s0, { [id]: { x: 5, y: 3 } });

    renderer.update(s0, s1);
    const mesh = meshesOf(renderer).get(id)!;
    expect(mesh.currentPosition.toArray()).toEqual(cellCentre(3, 3).toArray());
    expect(mesh.targetPosition.toArray()).toEqual(cellCentre(4, 3).toArray());

    // The next beat: an existing critter's current moves to its new state cell without an
    // interpolate(1) in between.
    renderer.update(s1, s2);
    expect(mesh.currentPosition.toArray()).toEqual(cellCentre(4, 3).toArray());
    expect(mesh.targetPosition.toArray()).toEqual(cellCentre(5, 3).toArray());
  });

  it('keeps the state cell as target for a critter missing from next', () => {
    const { renderer } = setup();
    const state = place(place(createInitialState(), 3, 3), 8, 10, 'down');
    const [a, b] = state.critters;
    const next: State = { ...state, critters: [{ ...a, position: { x: 4, y: 3 } }] }; // no b

    renderer.update(state, next);
    const meshB = meshesOf(renderer).get(b.id)!;
    expect(meshB.currentPosition.toArray()).toEqual(cellCentre(8, 10).toArray());
    expect(meshB.targetPosition.toArray()).toEqual(cellCentre(8, 10).toArray());
    expect(meshesOf(renderer).get(a.id)!.targetPosition.toArray()).toEqual(
      cellCentre(4, 3).toArray(),
    );
  });

  it('creates a new model on its state cell, heading for next', () => {
    const { scene, renderer } = setup();
    const s0 = place(createInitialState(), 3, 3);
    const id = s0.critters[0].id;
    renderer.update(s0, moved(s0, { [id]: { x: 4, y: 3 } }));

    const mesh = meshesOf(renderer).get(id)!;
    expect(scene.children).toContain(mesh.group);
    expect(mesh.group.position.toArray()).toEqual(cellCentre(3, 3).toArray());
    expect(mesh.currentPosition.toArray()).toEqual(cellCentre(3, 3).toArray());
    expect(mesh.targetPosition.toArray()).toEqual(cellCentre(4, 3).toArray());
  });

  it('removes the model of a critter that is no longer in state', () => {
    const { scene, renderer } = setup();
    const both = place(place(createInitialState(), 3, 3), 8, 10);
    const [a, b] = both.critters;
    renderer.update(both, both);
    const groupB = meshesOf(renderer).get(b.id)!.group;

    const onlyA = { ...both, critters: [a] };
    renderer.update(onlyA, onlyA);
    expect([...meshesOf(renderer).keys()]).toEqual([a.id]);
    expect(scene.children).not.toContain(groupB);
  });

  it('interpolate(0) shows current and interpolate(1) shows target', () => {
    const { renderer } = setup();
    const s0 = place(createInitialState(), 3, 3);
    const id = s0.critters[0].id;
    renderer.update(s0, moved(s0, { [id]: { x: 4, y: 3 } }));
    const group = meshesOf(renderer).get(id)!.group;

    renderer.interpolate(0);
    expect(group.position.toArray()).toEqual(cellCentre(3, 3).toArray());
    renderer.interpolate(1);
    expect(group.position.toArray()).toEqual(cellCentre(4, 3).toArray());
  });
});
