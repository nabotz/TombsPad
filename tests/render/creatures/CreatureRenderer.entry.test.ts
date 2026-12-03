// A critter placed mid-beat enters at the current beat phase: it stands on the cell it was placed
// on until that phase, then walks the rest of the beat to its next cell (nabotz's note on #40).

import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { CreatureRenderer } from '../../../src/render/creatures/CreatureRenderer.js';
import { createInitialState } from '../../../src/core/model/index.js';
import type { Critter, State } from '../../../src/core/model/index.js';

const GRID = { width: 16, height: 16 };

function withCritters(critters: Critter[]): State {
  return { ...createInitialState(GRID), critters };
}

const ghostAt = (x: number, id = 1): Critter => ({
  id,
  type: 'ghost',
  position: { x, y: 4 },
  direction: 'right',
});

/** World position of the single critter after `update(state)` while paused (standing still). */
function standingPosition(state: State): THREE.Vector3 {
  const scene = new THREE.Scene();
  const renderer = new CreatureRenderer(scene, GRID);
  renderer.update(state);
  renderer.interpolate(0);
  return scene.children[0].position.clone();
}

function mesh(scene: THREE.Scene): THREE.Object3D {
  expect(scene.children).toHaveLength(1);
  return scene.children[0];
}

describe('CreatureRenderer enter phase', () => {
  const placed = withCritters([ghostAt(3)]);
  const next = withCritters([ghostAt(4)]);
  const onPlaced = standingPosition(placed);
  const onNext = standingPosition(next);

  it('a critter added at phase 0.7 stands on its cell until 0.7, then arrives at 1', () => {
    const scene = new THREE.Scene();
    const renderer = new CreatureRenderer(scene, GRID);
    renderer.update(placed, next, { enterPhase: 0.7 });

    renderer.interpolate(0.7);
    expect(mesh(scene).position.distanceTo(onPlaced)).toBeLessThan(1e-9);

    // Halfway through the remaining beat: easeInOutQuad(0.5) is 0.5, so halfway along.
    renderer.interpolate(0.85);
    const halfway = onPlaced.clone().lerp(onNext, 0.5);
    expect(mesh(scene).position.distanceTo(halfway)).toBeLessThan(1e-9);

    renderer.interpolate(1);
    expect(mesh(scene).position.distanceTo(onNext)).toBeLessThan(1e-9);
  });

  it('without enterPhase a new critter walks over the whole beat, as before', () => {
    const scene = new THREE.Scene();
    const renderer = new CreatureRenderer(scene, GRID);
    renderer.update(placed, next);
    renderer.interpolate(0.5);
    const halfway = onPlaced.clone().lerp(onNext, 0.5);
    expect(mesh(scene).position.distanceTo(halfway)).toBeLessThan(1e-9);
  });

  it('a second edit in the same beat keeps the start phase of a just-placed critter', () => {
    const scene = new THREE.Scene();
    const renderer = new CreatureRenderer(scene, GRID);
    renderer.update(placed, next, { enterPhase: 0.7 });
    renderer.update(placed, next, { enterPhase: 0.8 });
    renderer.interpolate(0.7);
    expect(mesh(scene).position.distanceTo(onPlaced)).toBeLessThan(1e-9);
  });

  it('turning a just-placed critter in the same beat keeps it standing on its cell', () => {
    const scene = new THREE.Scene();
    const renderer = new CreatureRenderer(scene, GRID);
    renderer.update(placed, next, { enterPhase: 0.7 });
    // Turned to face up: same start cell, a new next cell.
    const turned = withCritters([{ ...ghostAt(3), direction: 'up' }]);
    const turnedNext = withCritters([{ ...ghostAt(3), position: { x: 3, y: 3 }, direction: 'up' }]);
    renderer.update(turned, turnedNext, { enterPhase: 0.75 });
    // Still standing at the original entry phase; before the fix it jumped to the middle of the walk.
    renderer.interpolate(0.7);
    expect(mesh(scene).position.distanceTo(onPlaced)).toBeLessThan(1e-9);
    renderer.interpolate(1);
    expect(mesh(scene).position.distanceTo(standingPosition(turnedNext))).toBeLessThan(1e-9);
  });

  it('the start phase ends at the beat: the next walk uses the whole beat', () => {
    const scene = new THREE.Scene();
    const renderer = new CreatureRenderer(scene, GRID);
    renderer.update(placed, next, { enterPhase: 0.7 });
    renderer.interpolate(1);
    const after = withCritters([ghostAt(5)]);
    renderer.update(next, after);
    renderer.interpolate(0.5);
    const halfway = onNext.clone().lerp(standingPosition(after), 0.5);
    expect(mesh(scene).position.distanceTo(halfway)).toBeLessThan(1e-9);
  });

  it('a non-finite enterPhase is ignored', () => {
    const scene = new THREE.Scene();
    const renderer = new CreatureRenderer(scene, GRID);
    renderer.update(placed, next, { enterPhase: Number.NaN });
    renderer.interpolate(0.5);
    const halfway = onPlaced.clone().lerp(onNext, 0.5);
    expect(mesh(scene).position.distanceTo(halfway)).toBeLessThan(1e-9);
  });
});
