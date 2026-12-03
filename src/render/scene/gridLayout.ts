// Pure layout maths for the Altar grid, shared by Canvas.ts and spookyStage.ts.
// No Three.js and no DOM, so it runs in Node.

/** Grid side (cells) that the camera framing and stage constants were tuned for. */
export const REFERENCE_GRID_SIZE = 16;

/**
 * World coordinate of the centre of cell `index` on an axis of `count` cells, with the grid
 * centred on the origin at 1 world unit per cell: `index - (count - 1) / 2`.
 * At 16 cells this is `index - 7.5`. It equals CreatureRenderer's `gridToWorld` offset
 * (`index - count / 2 + 0.5`) exactly, so tiles and critters line up at every size.
 */
export function cellCenter(index: number, count: number): number {
  return index - (count - 1) / 2;
}

/**
 * Camera framing scale for a `width` x `height` grid: `max(width, height) / REFERENCE_GRID_SIZE`.
 * 1 at 16x16, 0.5 at 8x8, 2 at 32x32. Canvas multiplies its base half-extents by it.
 */
export function gridFramingScale(width: number, height: number): number {
  return Math.max(width, height) / REFERENCE_GRID_SIZE;
}
