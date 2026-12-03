// Pure maths for Canvas.setAltarViewport: validating the rect, mapping a pointer to NDC inside it,
// and the camera field of view that fits the grid to a frame. No Three.js and no DOM, so it runs
// in Node.

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;

/**
 * The part of the canvas the altar is drawn into, in CSS pixels relative to the canvas element's
 * top-left corner, y growing downwards (DOM convention). The same space as
 * `element.getBoundingClientRect()` minus `canvas.getBoundingClientRect()`.
 */
export interface AltarViewportRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** The canvas element's box in client pixels, as `getBoundingClientRect()` returns it. */
export interface ClientBox {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

/** A point in normalised device coordinates: -1 to 1 on both axes, y up. */
export interface NdcPoint {
  readonly x: number;
  readonly y: number;
}

/** True when every field of `rect` is a finite number and its width and height are above 0. */
export function isValidAltarViewport(
  rect: AltarViewportRect | null | undefined,
): rect is AltarViewportRect {
  if (rect === null || typeof rect !== 'object') return false;
  const { x, y, width, height } = rect;
  return (
    Number.isFinite(x) &&
    Number.isFinite(y) &&
    Number.isFinite(width) &&
    Number.isFinite(height) &&
    width > 0 &&
    height > 0
  );
}

/**
 * Maps a pointer at (`clientX`, `clientY`) to NDC for raycasting.
 *
 * With `viewport` null the whole canvas box maps to -1..1, with no bounds check, exactly as
 * Canvas did before the altar viewport existed. With a viewport, the rect maps to -1..1 and a
 * pointer outside it gives null (it hits nothing). The rect is half-open: its left and top edges
 * are inside, its right and bottom edges are not, so two areas that share an edge never both
 * claim a pointer.
 */
export function pointerToNdc(
  clientX: number,
  clientY: number,
  canvasBox: ClientBox,
  viewport: AltarViewportRect | null,
): NdcPoint | null {
  if (viewport === null) {
    return {
      x: ((clientX - canvasBox.left) / canvasBox.width) * 2 - 1,
      y: -((clientY - canvasBox.top) / canvasBox.height) * 2 + 1,
    };
  }
  const px = clientX - canvasBox.left - viewport.x;
  const py = clientY - canvasBox.top - viewport.y;
  if (!(px >= 0 && px < viewport.width && py >= 0 && py < viewport.height)) return null;
  return {
    x: (px / viewport.width) * 2 - 1,
    y: -(py / viewport.height) * 2 + 1,
  };
}

/**
 * Vertical field of view in degrees that keeps the grid in a frame of aspect `aspect`
 * (width / height). At `aspect` 1 or wider it is `baseFovDeg`; for a portrait frame the vertical
 * fov widens so the horizontal extent stays what `baseFovDeg` gives at aspect 1.
 */
export function framingFov(baseFovDeg: number, aspect: number): number {
  if (aspect >= 1) return baseFovDeg;
  const baseHalfTan = Math.tan((baseFovDeg / 2) * DEG2RAD);
  return 2 * Math.atan(baseHalfTan / aspect) * RAD2DEG;
}
