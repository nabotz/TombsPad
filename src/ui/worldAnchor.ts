// Pure viewport projection helper for world-anchored 3D HUD popovers
// (inspired by MengTo's design-glass-game-hud: project world coords, clamp to viewport,
// and flip below the target when top clearance is tight).

import * as THREE from 'three';

export interface AnchoredPopoverLayout {
  readonly left: number;
  readonly top: number;
  readonly placement: 'above' | 'below';
  readonly visible: boolean;
}

export interface AnchorBoxOptions {
  readonly viewportWidth: number;
  readonly viewportHeight: number;
  readonly cardWidth: number;
  readonly cardHeight: number;
  readonly margin?: number;
  readonly offsetY?: number;
  readonly topSafeInset?: number;
  readonly bottomSafeInset?: number;
}

/**
 * Project a 3D world point using `camera` and return a clamped CSS pixel position
 * (`left`, `top` of the popover's top-left corner) that never clips past the screen edges
 * or overlaps top/bottom HUD chrome.
 */
export function computeAnchoredPopoverLayout(
  worldPos: THREE.Vector3,
  camera: THREE.Camera,
  opts: AnchorBoxOptions,
): AnchoredPopoverLayout {
  const margin = opts.margin ?? 12;
  const offsetY = opts.offsetY ?? 28;
  const topInset = opts.topSafeInset ?? 68;
  const bottomInset = opts.bottomSafeInset ?? 20;

  const projected = worldPos.clone().project(camera);
  if (
    !Number.isFinite(projected.x) ||
    !Number.isFinite(projected.y) ||
    projected.z < -1 ||
    projected.z > 1
  ) {
    return { left: margin, top: topInset, placement: 'above', visible: false };
  }

  const screenX = (projected.x * 0.5 + 0.5) * opts.viewportWidth;
  const screenY = (-projected.y * 0.5 + 0.5) * opts.viewportHeight;

  const maxLeft = Math.max(margin, opts.viewportWidth - opts.cardWidth - margin);
  const left = Math.min(maxLeft, Math.max(margin, Math.round(screenX - opts.cardWidth / 2)));

  const aboveTop = Math.round(screenY - offsetY - opts.cardHeight);
  const belowTop = Math.round(screenY + offsetY);

  const hasAboveRoom = aboveTop >= topInset;
  const maxTop = Math.max(topInset, opts.viewportHeight - opts.cardHeight - bottomInset);
  const placement: 'above' | 'below' = hasAboveRoom ? 'above' : 'below';
  const rawTop = placement === 'above' ? aboveTop : belowTop;
  const top = Math.min(maxTop, Math.max(topInset, rawTop));

  return { left, top, placement, visible: true };
}

/** Convert a 0-based 16x16 grid cell coordinate into world center coordinates at y = 0.5. */
export function gridCellToAnchorWorldPos(col: number, row: number, gridSize = 16): THREE.Vector3 {
  const half = gridSize / 2;
  return new THREE.Vector3(col - half + 0.5, 0.55, row - half + 0.5);
}
