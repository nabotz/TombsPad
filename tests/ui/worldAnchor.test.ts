import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  computeAnchoredPopoverLayout,
  gridCellToAnchorWorldPos,
} from '../../src/ui/worldAnchor.js';

function makeOrthoCamera(y = 14, z = 11): THREE.OrthographicCamera {
  const cam = new THREE.OrthographicCamera(-10, 10, 10, -10, 0.1, 100);
  cam.position.set(0, y, z);
  cam.up.set(0, 1, 0);
  cam.lookAt(0, 0, 0);
  cam.updateMatrixWorld();
  cam.updateProjectionMatrix();
  return cam;
}

describe('worldAnchor projection & viewport clamping', () => {
  it('centers popover above a mid-screen grid cell', () => {
    const cam = makeOrthoCamera();
    const world = gridCellToAnchorWorldPos(8, 8);
    const layout = computeAnchoredPopoverLayout(world, cam, {
      viewportWidth: 1280,
      viewportHeight: 800,
      cardWidth: 244,
      cardHeight: 112,
    });

    expect(layout.visible).toBe(true);
    expect(layout.placement).toBe('above');
    expect(layout.left).toBeGreaterThan(400);
    expect(layout.left).toBeLessThan(700);
    expect(layout.top).toBeGreaterThanOrEqual(68);
  });

  it('flips placement below target when top safe clearance is tight', () => {
    const cam = makeOrthoCamera();
    // Row 0 near the top edge of the board projects near the top HUD.
    const highWorld = new THREE.Vector3(0, 0.55, -14);
    const layout = computeAnchoredPopoverLayout(highWorld, cam, {
      viewportWidth: 1280,
      viewportHeight: 800,
      cardWidth: 244,
      cardHeight: 112,
      topSafeInset: 80,
    });

    expect(layout.visible).toBe(true);
    expect(layout.placement).toBe('below');
    expect(layout.top).toBeGreaterThanOrEqual(80);
  });

  it('clamps left and bottom edges inside small mobile viewports', () => {
    const cam = makeOrthoCamera();
    const farCorner = gridCellToAnchorWorldPos(0, 15);
    const layout = computeAnchoredPopoverLayout(farCorner, cam, {
      viewportWidth: 390,
      viewportHeight: 700,
      cardWidth: 244,
      cardHeight: 112,
      margin: 12,
      bottomSafeInset: 132,
    });

    expect(layout.left).toBeGreaterThanOrEqual(12);
    expect(layout.left).toBeLessThanOrEqual(390 - 244 - 12);
    expect(layout.top).toBeLessThanOrEqual(700 - 112 - 132);
  });
});
