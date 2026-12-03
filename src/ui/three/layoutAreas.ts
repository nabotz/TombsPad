/**
 * DOM Layout_Areas for the Frame_Manager. Each area is backed by a DOM element that reserves its
 * screen box; the Frame_Manager reads the rects below and turns them into viewport and scissor
 * rects with `viewportScissor` from `./viewport.js`. (Requirements 4.3, 4.4, 4.5, 6.5, 6.6)
 *
 * Coordinates follow `viewport.ts`: CSS px, top-left origin, relative to the shared canvas
 * element, y growing downwards. That is why `createLayoutArea` also takes the canvas: client
 * (browser viewport) coordinates from `getBoundingClientRect` are shifted by the canvas rect.
 *
 * The module touches `window`, `document`, `ResizeObserver` and `MutationObserver` only inside
 * functions, so it imports cleanly in Node.
 */

import type { Rect } from './viewport.js';

/** One drawn region, backed by a DOM element that reserves its screen box. (design.md) */
export interface LayoutArea {
  readonly id: 'altar' | 'hud' | 'mixer';
  /** Full, unclipped bounding rectangle in CSS px (getBoundingClientRect of the reserve element). */
  fullRect(): Rect;
  /** Visible part after viewport/scroll/Rail clipping, in CSS px; null when fully off screen. */
  visibleRect(): Rect | null;
  isOpen(): boolean;
}

/** A Layout_Area backed by the DOM, with change tracking for the Frame_Manager. */
export interface DomLayoutArea extends LayoutArea {
  /**
   * True after the element, the clip element or the canvas resized, after any scroll or window
   * resize, or after the element's `hidden`/`aria-hidden`/`class`/`style` changed. Starts true.
   */
  isDirty(): boolean;
  /** Called by the Frame_Manager once it has re-read the rects for the next frame. */
  clearDirty(): void;
  /** Remove every observer and listener this area added. Safe to call twice. */
  dispose(): void;
}

/** Client-space edges [x0, y0, x1, y1]. */
type Edges = readonly [number, number, number, number];

function edgesOf(r: { left: number; top: number; right: number; bottom: number }): Edges {
  return [r.left, r.top, r.right, r.bottom];
}

function intersect(a: Edges, b: Edges): Edges {
  return [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.min(a[2], b[2]), Math.min(a[3], b[3])];
}

function isEmpty(e: Edges): boolean {
  return !(e[2] > e[0] && e[3] > e[1]);
}

/** Client edges -> canvas-relative CSS rect. */
function toCanvasRect(e: Edges, canvas: Edges): Rect {
  return { x: e[0] - canvas[0], y: e[1] - canvas[1], w: e[2] - e[0], h: e[3] - e[1] };
}

/** The browser viewport in client px; null when there is no window (nothing is on screen). */
function windowEdges(): Edges | null {
  if (typeof window === 'undefined') return null;
  return [0, 0, window.innerWidth, window.innerHeight];
}

/**
 * Create a Layout_Area for `element`.
 *
 * @param id Which area this is.
 * @param element The DOM element that reserves the area's screen box.
 * @param canvas The shared WebGL canvas element. Every rect is returned relative to its top-left
 *   corner, matching the convention of `viewport.ts`.
 * @param clipElement Optional clipping ancestor (the mobile Rail). `visibleRect()` is also cut to
 *   its bounding rect.
 *
 * `visibleRect()` is the intersection of the element rect with the browser viewport, the clip
 * element (if any) and the canvas (nothing can be drawn outside the canvas), or null when that
 * intersection is empty or the area is closed.
 *
 * `isOpen()` is false when the element is detached, it or an ancestor has `hidden` or
 * `aria-hidden="true"`, or it renders no box (`display: none` on it or an ancestor).
 */
export function createLayoutArea(
  id: LayoutArea['id'],
  element: Element,
  canvas: Element,
  clipElement?: Element | null,
): DomLayoutArea {
  let dirty = true;
  let disposed = false;
  const markDirty = (): void => {
    dirty = true;
  };

  const cleanups: (() => void)[] = [];

  if (typeof ResizeObserver !== 'undefined') {
    const ro = new ResizeObserver(markDirty);
    ro.observe(element);
    ro.observe(canvas);
    if (clipElement) ro.observe(clipElement);
    cleanups.push(() => ro.disconnect());
  }

  if (typeof MutationObserver !== 'undefined') {
    // `hidden`/`aria-hidden` on its own may not change the box size, so ResizeObserver can miss it.
    const mo = new MutationObserver(markDirty);
    mo.observe(element, {
      attributes: true,
      attributeFilter: ['hidden', 'aria-hidden', 'class', 'style'],
    });
    cleanups.push(() => mo.disconnect());
  }

  if (typeof window !== 'undefined') {
    // Capture so scrolls of any ancestor (page, Mixer_Panel, Rail) reach us; scroll does not bubble.
    const opts: AddEventListenerOptions = { capture: true, passive: true };
    window.addEventListener('scroll', markDirty, opts);
    window.addEventListener('resize', markDirty, { passive: true });
    cleanups.push(() => {
      window.removeEventListener('scroll', markDirty, opts);
      window.removeEventListener('resize', markDirty);
    });
  }

  const canvasEdges = (): Edges => edgesOf(canvas.getBoundingClientRect());

  const isOpen = (): boolean => {
    if (!element.isConnected) return false;
    if (element.closest('[hidden], [aria-hidden="true"]') !== null) return false;
    return element.getClientRects().length > 0;
  };

  return {
    id,
    fullRect(): Rect {
      return toCanvasRect(edgesOf(element.getBoundingClientRect()), canvasEdges());
    },
    visibleRect(): Rect | null {
      if (!isOpen()) return null;
      const win = windowEdges();
      if (win === null) return null;
      const cv = canvasEdges();
      let cut = intersect(edgesOf(element.getBoundingClientRect()), win);
      cut = intersect(cut, cv);
      if (clipElement) cut = intersect(cut, edgesOf(clipElement.getBoundingClientRect()));
      return isEmpty(cut) ? null : toCanvasRect(cut, cv);
    },
    isOpen,
    isDirty: () => dirty,
    clearDirty(): void {
      dirty = false;
    },
    dispose(): void {
      if (disposed) return;
      disposed = true;
      for (const cleanup of cleanups) cleanup();
      cleanups.length = 0;
    },
  };
}
