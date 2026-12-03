// Pure projection of UI_Scene mesh anchors to Control_Overlay rectangles (Requirements 17.4, 17.5).
//
// The UI_Camera is an OrthographicCamera facing straight ahead with no rotation, so projection is
// a linear map from the frustum (left/right/top/bottom, camera-space units) to the Layout_Area
// rectangle in CSS px, with CSS y pointing down. No DOM and no Three.js runtime imports, so the
// module runs in the Node Vitest environment (Requirement 22.1).

/**
 * Rectangle in CSS px. Structurally identical to `Rect` in `./viewport.ts`; defined here so this
 * module does not depend on that file. Either type can be passed where the other is expected.
 */
export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/** The four frustum planes of an OrthographicCamera, in camera-space units. */
export interface OrthoParams {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
}

/** A mesh anchor position in UI_Camera space (camera at the origin, no rotation). */
export interface Anchor3 {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

const ZERO_RECT: Rect = { x: 0, y: 0, w: 0, h: 0 };

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

/** Fraction of `value` along `from`→`to`, clamped to [0,1]; a degenerate axis maps to 0.5. */
function axisFraction(value: number, from: number, to: number): number {
  const span = to - from;
  if (span === 0 || !Number.isFinite(span)) return 0.5;
  return clamp((value - from) / span, 0, 1);
}

function isFiniteOrtho(cam: OrthoParams): boolean {
  return (
    Number.isFinite(cam.left) &&
    Number.isFinite(cam.right) &&
    Number.isFinite(cam.top) &&
    Number.isFinite(cam.bottom)
  );
}

/**
 * True when the anchor lies inside the frustum on both screen axes (edges included), so the
 * overlay should show its control; false means the overlay hides it (design "Error Handling").
 *
 * - `z` is ignored: `OrthoParams` carries no near/far planes and the UI_Scene is flat.
 * - The planes may be given in either order (`left > right` or `top < bottom` also work).
 * - A degenerate frustum (`left === right` or `top === bottom`) has no visible area and returns
 *   false. Non-finite anchor or camera values return false.
 */
export function isAnchorInFrustum(anchor: Anchor3, cam: OrthoParams): boolean {
  if (!Number.isFinite(anchor.x) || !Number.isFinite(anchor.y) || !isFiniteOrtho(cam)) {
    return false;
  }
  if (cam.left === cam.right || cam.top === cam.bottom) return false;
  const minX = Math.min(cam.left, cam.right);
  const maxX = Math.max(cam.left, cam.right);
  const minY = Math.min(cam.top, cam.bottom);
  const maxY = Math.max(cam.top, cam.bottom);
  return anchor.x >= minX && anchor.x <= maxX && anchor.y >= minY && anchor.y <= maxY;
}

/**
 * Project a mesh anchor through an orthographic UI camera into a CSS-pixel rect inside the
 * Layout_Area. For anchors inside the frustum the returned rect lies inside `area`.
 * (Requirements 17.4, 17.5)
 *
 * Mapping: `cam.left` → `area.x`, `cam.right` → `area.x + area.w`, `cam.top` → `area.y`,
 * `cam.bottom` → `area.y + area.h`. The frustum centre maps to the area centre and each frustum
 * corner to the matching area corner.
 *
 * `size` is the control box in CSS px, centred on the projected point (default 0×0, a point rect).
 * The box is shrunk to the area size and shifted inward so it never leaves the area; the overlay
 * may enlarge hit areas beyond the mesh (Requirement 17.2) but they stay inside the Layout_Area.
 *
 * Deterministic edge cases:
 * - Anchors outside the frustum are clamped to the nearest frustum edge; use `isAnchorInFrustum`
 *   to hide such controls rather than show them at the edge.
 * - A degenerate frustum axis (`left === right` or `top === bottom`) maps to the area centre on
 *   that axis.
 * - Non-finite `area` values return `{ x: 0, y: 0, w: 0, h: 0 }`. Non-finite anchor or camera
 *   values return a zero-area rect at `(area.x, area.y)`. Negative or non-finite `size` values
 *   count as 0, and a negative area width or height counts as 0.
 * - `anchor.z` is ignored (orthographic, no near/far planes in `OrthoParams`).
 */
export function projectAnchor(
  anchor: Anchor3,
  area: Rect,
  cam: OrthoParams,
  size?: { w: number; h: number },
): Rect {
  if (
    !Number.isFinite(area.x) ||
    !Number.isFinite(area.y) ||
    !Number.isFinite(area.w) ||
    !Number.isFinite(area.h)
  ) {
    return ZERO_RECT;
  }
  if (!Number.isFinite(anchor.x) || !Number.isFinite(anchor.y) || !isFiniteOrtho(cam)) {
    return { x: area.x, y: area.y, w: 0, h: 0 };
  }

  const areaW = Math.max(0, area.w);
  const areaH = Math.max(0, area.h);
  const boxW = clamp(size && Number.isFinite(size.w) ? size.w : 0, 0, areaW);
  const boxH = clamp(size && Number.isFinite(size.h) ? size.h : 0, 0, areaH);

  const centreX = area.x + axisFraction(anchor.x, cam.left, cam.right) * areaW;
  const centreY = area.y + axisFraction(anchor.y, cam.top, cam.bottom) * areaH;

  const x = clamp(centreX - boxW / 2, area.x, area.x + areaW - boxW);
  const y = clamp(centreY - boxH / 2, area.y, area.y + areaH - boxH);
  return { x, y, w: boxW, h: boxH };
}
