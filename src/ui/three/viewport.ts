/**
 * Viewport and scissor maths for the Frame_Manager. Pure: no DOM, no Three.js.
 *
 * Coordinate convention (both input and output):
 * - Input rects are in CSS px, measured from the top-left corner of the canvas element
 *   (for example `getBoundingClientRect()` of a Layout_Area minus that of the canvas), with y
 *   growing downwards.
 * - Output rects are in integer buffer px with the same top-left origin and y growing downwards.
 *   WebGL's `viewport`/`scissor` use a bottom-left origin, so the caller converts each output
 *   rect with `glY = bufferHeight - rect.y - rect.h` right before passing it to WebGL. Flipping
 *   both rects with the same buffer height keeps the scissor inside the viewport.
 *
 * Rounding: every rect edge (not the width) is rounded to the nearest buffer pixel with
 * `Math.round`. Edge rounding keeps neighbouring areas flush, and because rounding is monotonic
 * the rounded scissor edges never pass the rounded viewport edges. The scissor is also clamped
 * into the viewport as a final guard, so `scissor ⊆ viewport` holds for every input.
 */

/** A rectangle in CSS px, top-left origin. */
export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/** A rectangle in integer buffer px, top-left origin (flip y for WebGL, see the module doc). */
export interface BufferRect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

const ZERO: BufferRect = { x: 0, y: 0, w: 0, h: 0 };

/** Default device pixel ratio cap, matching `Canvas.ts`. */
export const DEFAULT_MAX_DPR = 2;

/** Edges of a rect: [x0, y0, x1, y1]. */
type Edges = readonly [number, number, number, number];

/** Turns -0 into 0 so results compare cleanly. */
function noNegZero(n: number): number {
  return n === 0 ? 0 : n;
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.min(Math.max(n, lo), hi);
}

/** Scale CSS edges by `dpr` and round each edge; null if any edge is not finite. */
function toBufferEdges(edges: Edges, dpr: number): Edges | null {
  const out: Edges = [
    Math.round(edges[0] * dpr),
    Math.round(edges[1] * dpr),
    Math.round(edges[2] * dpr),
    Math.round(edges[3] * dpr),
  ];
  // Width and height must also be finite (huge opposite-sign edges can overflow).
  const sizesFinite = Number.isFinite(out[2] - out[0]) && Number.isFinite(out[3] - out[1]);
  return out.every(Number.isFinite) && sizesFinite ? out : null;
}

function fromEdges([x0, y0, x1, y1]: Edges): BufferRect {
  return {
    x: noNegZero(x0),
    y: noNegZero(y0),
    w: noNegZero(Math.max(0, x1 - x0)),
    h: noNegZero(Math.max(0, y1 - y0)),
  };
}

/** Edges of a rect in CSS px; negative sizes collapse to zero. Null if not finite. */
function rectEdges(r: Rect): Edges | null {
  const x0 = r.x;
  const y0 = r.y;
  const x1 = r.x + Math.max(0, r.w);
  const y1 = r.y + Math.max(0, r.h);
  const edges: Edges = [x0, y0, x1, y1];
  return edges.every(Number.isFinite) ? edges : null;
}

/**
 * Map a Layout_Area rect and its clip rect (both CSS px) and a device pixel ratio to a viewport
 * rect and a scissor rect in buffer px. The viewport encodes the FULL area (projection from
 * Full_Area_Size); the scissor is the intersection of area and clip, so it always lies inside the
 * viewport. dpr is capped at `maxDpr` (default 2). (Requirements 4.3, 4.4, 4.7, 4.8, 4.9)
 *
 * - The viewport depends only on `area` and the capped dpr, never on `clip`.
 * - A clip that covers the whole area gives a scissor equal to the viewport.
 * - A clip that misses the area gives a zero-area scissor at the viewport's corner.
 * - Non-finite input, or a dpr that is not greater than 0, gives a zero-area viewport and
 *   scissor at the origin. Non-finite clip input alone gives a zero-area scissor.
 */
export function viewportScissor(
  area: Rect,
  clip: Rect,
  dpr: number,
  maxDpr: number = DEFAULT_MAX_DPR,
): { readonly viewport: BufferRect; readonly scissor: BufferRect } {
  const ratio = Math.min(dpr, maxDpr);
  const areaEdges = rectEdges(area);
  if (!Number.isFinite(ratio) || ratio <= 0 || areaEdges === null) {
    return { viewport: ZERO, scissor: ZERO };
  }

  const vp = toBufferEdges(areaEdges, ratio);
  if (vp === null) {
    return { viewport: ZERO, scissor: ZERO };
  }
  const viewport = fromEdges(vp);
  const emptyScissor: BufferRect = { x: viewport.x, y: viewport.y, w: 0, h: 0 };

  const clipEdges = rectEdges(clip);
  if (clipEdges === null) {
    return { viewport, scissor: emptyScissor };
  }

  // Intersection in CSS px. The area edges are reused as-is so a covering clip gives exactly
  // the area edges and therefore a scissor equal to the viewport.
  const cut: Edges = [
    Math.max(areaEdges[0], clipEdges[0]),
    Math.max(areaEdges[1], clipEdges[1]),
    Math.min(areaEdges[2], clipEdges[2]),
    Math.min(areaEdges[3], clipEdges[3]),
  ];
  if (cut[2] <= cut[0] || cut[3] <= cut[1]) {
    return { viewport, scissor: emptyScissor };
  }

  const sc = toBufferEdges(cut, ratio);
  if (sc === null) {
    return { viewport, scissor: emptyScissor };
  }

  // Final guard: clamp every scissor edge into the viewport.
  const x0 = clamp(sc[0], vp[0], vp[2]);
  const y0 = clamp(sc[1], vp[1], vp[3]);
  const x1 = clamp(sc[2], x0, vp[2]);
  const y1 = clamp(sc[3], y0, vp[3]);
  return { viewport, scissor: fromEdges([x0, y0, x1, y1]) };
}
