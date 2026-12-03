// Placement maths for the HUD popover (Requirement 4.6): given the opener's rect, the popover's
// measured size and the viewport, return a top-left position that keeps the popover on screen.
// Pure: no DOM, no Three.js. popover.ts measures and applies; this module only computes.
// Field names (left, top, placement) match computeAnchoredPopoverLayout in the 3D HUD's
// worldAnchor.ts, so both popovers can share styling code.

/** Axis-aligned box in CSS pixels, viewport coordinates (the x/y/width/height of a DOMRect). */
export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface PopoverLayout {
  /** Popover's left edge in viewport px. Never below the margin. */
  readonly left: number;
  /** Popover's top edge in viewport px. Never below the margin. */
  readonly top: number;
  /** Which side of the anchor the popover sits on. */
  readonly placement: 'above' | 'below';
  /**
   * True when the popover is wider or taller than the viewport minus both margins, or when the
   * input was not finite. That axis is pinned to the margin; the caller should cap the popover at
   * `viewport - 2 * margin` on both axes and let its content scroll.
   */
  readonly overflow: boolean;
}

/** Default gap between the popover and every viewport edge, in px (same as worldAnchor.ts). */
export const DEFAULT_POPOVER_MARGIN = 12;

/** Gap between the anchor and the popover, in px. */
export const POPOVER_GAP = 8;

/**
 * Place a `size` popover next to `anchor` inside `viewport`.
 *
 * Vertical: below the anchor when it fits there. Otherwise it flips above, unless there is even
 * less room above, in which case it stays below. Horizontal: centred on the anchor. Both axes are
 * then clamped to `[margin, viewport - size - margin]`. An axis where the popover cannot fit is
 * pinned to `margin` and `overflow` is set.
 *
 * Non-finite input never throws: the result is `(margin, margin)`, `below`, `overflow: true`
 * (falling back to DEFAULT_POPOVER_MARGIN when `margin` itself is not finite). A negative margin
 * counts as 0 and a negative size as 0, so `left` and `top` are never negative.
 */
export function computePopoverLayout(
  anchor: Rect,
  size: { width: number; height: number },
  viewport: { width: number; height: number },
  margin = DEFAULT_POPOVER_MARGIN,
): PopoverLayout {
  const m = Number.isFinite(margin) ? Math.max(0, margin) : DEFAULT_POPOVER_MARGIN;
  const inputs = [
    anchor.x,
    anchor.y,
    anchor.width,
    anchor.height,
    size.width,
    size.height,
    viewport.width,
    viewport.height,
    margin,
  ];
  if (!inputs.every((value) => Number.isFinite(value))) {
    return { left: m, top: m, placement: 'below', overflow: true };
  }

  const width = Math.max(0, size.width);
  const height = Math.max(0, size.height);

  const belowTop = anchor.y + anchor.height + POPOVER_GAP;
  const aboveTop = anchor.y - POPOVER_GAP - height;
  const roomBelow = viewport.height - m - belowTop;
  const roomAbove = anchor.y - POPOVER_GAP - m;
  const placement = roomBelow >= height || roomBelow >= roomAbove ? 'below' : 'above';

  const maxLeft = viewport.width - width - m;
  const maxTop = viewport.height - height - m;
  const rawLeft = anchor.x + anchor.width / 2 - width / 2;
  const rawTop = placement === 'below' ? belowTop : aboveTop;

  return {
    left: clamp(rawLeft, m, maxLeft),
    top: clamp(rawTop, m, maxTop),
    placement,
    overflow: maxLeft < m || maxTop < m,
  };
}

/** Clamp `value` to `[min, max]`. The lower bound wins, so `max < min` pins to `min`. */
function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}
