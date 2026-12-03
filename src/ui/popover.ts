// Accessible popover primitive for the HUD (ui-polish Popover_Primitive; Requirements 4.3-4.6,
// 9.3 and 9.5). A non-modal dialog anchored to an opener button. The Settings_Popover (task 2.2)
// builds on it.
//
// Structure. The top half of this file is pure decision helpers that take plain values (event
// paths as arrays, key fields as plain objects, numbers), so Node tests can cover them without a
// DOM: isOutside, isEscapeKey, tabLeavesPanel, shouldRestoreFocus, overflowCaps and dialogName.
// The bottom half, createPopover(), is a thin DOM shell: it reads the DOM, asks a helper what to
// do, and applies the answer. Placement maths lives in popoverLayout.ts.
//
// Markup. The panel is a <div role="dialog" tabindex="-1"> holding the caller's content, mounted
// on document.body (or `container`) so the HUD's stacking and overflow clipping cannot hide it.
// The anchor gets aria-haspopup="dialog", aria-controls (the panel's generated id) and
// aria-expanded="true"/"false". A click on the anchor toggles the popover; the primitive owns that
// click listener, so callers must not add their own toggle on it.
//
// Lifecycle. open() unhides the panel, measures it, places it with computePopoverLayout and moves
// focus to the first tabbable element inside (or to the panel itself). While open it listens for:
// Escape (closes, focus back to the anchor), pointerdown outside the panel and the anchor (closes,
// focus left where the user put it), focus moving outside (closes, same), and resize or scroll
// (re-places, coalesced to one pass per animation frame). Every one of these listeners shares one
// AbortController, aborted on close. Each close calls onClose exactly once; closing while closed
// does nothing. dispose() also removes the panel, the anchor's click listener and the anchor's
// popup attributes, and is idempotent.
//
// Tab is not trapped. Tab past the last tabbable element, or Shift+Tab before the first, closes
// the popover and lets the browser move focus as usual. Because the panel is mounted at the end of
// `container`, the browser then follows DOM order from there, not from the anchor; pass a
// `container` next to the anchor if the Tab order should continue from the anchor.
//
// Styling hooks for the HUD stylesheet (task 5.1). This module sets no colours or motion:
// - `.tp-popover`, the panel class.
// - `data-state="open" | "closed"`. open() commits the closed style (by measuring) before it sets
//   "open", so a transition on opacity/transform runs on open. Close is instant (`hidden`).
//   Use MOTION.fast (120 ms): the popover budget is at most 160 ms, which MOTION.base exceeds.
// - `data-motion="reduced" | "full"`, read from MOTION.reducedMotionQuery on each open. With
//   "reduced", drop the transition.
// - `data-placement="above" | "below"`, from computePopoverLayout.
// - Position uses left/top only, so `transform` is free for the motion.
// - 5.1 must give `.tp-popover` a z-index above the HUD layers and, if it sets `display`, keep
//   `.tp-popover[hidden] { display: none }`.
// The only inline styles are the ones placement needs: position: fixed, box-sizing: border-box
// (so the max-width/max-height cap includes padding and border), left/top, and the overflow cap.
//
// The primitive writes no text. Content is built by the caller with textContent; this module
// never uses innerHTML.

import { MOTION } from './designTokens.js';
import { computePopoverLayout, DEFAULT_POPOVER_MARGIN } from './popoverLayout.js';

// ---------------------------------------------------------------------------------------------
// Pure decision helpers
// ---------------------------------------------------------------------------------------------

/** Why a popover closed. Decides whether focus goes back to the anchor (shouldRestoreFocus). */
export type PopoverCloseReason =
  /** handle.close(). */
  | 'api'
  /** A click on the anchor, or handle.toggle(), while open. */
  | 'toggle'
  /** The Escape key. */
  | 'escape'
  /** A pointerdown outside both the panel and the anchor. */
  | 'outside'
  /** Tab out of the panel, or focus moved to an element outside the panel and the anchor. */
  | 'focus-out'
  /** handle.dispose() while open. */
  | 'dispose';

/** The KeyboardEvent fields the key helpers read. A real KeyboardEvent satisfies it. */
export interface KeyInput {
  readonly key: string;
  readonly shiftKey?: boolean;
  readonly altKey?: boolean;
  readonly ctrlKey?: boolean;
  readonly metaKey?: boolean;
  readonly isComposing?: boolean;
  readonly defaultPrevented?: boolean;
}

/**
 * True when an event with this composed path happened outside every one of `regions`. For a
 * pointerdown with regions [panel, anchor], true means the press landed on neither of them nor on
 * anything inside them. Compares by identity only, so tests can pass plain objects.
 */
export function isOutside(path: ReadonlyArray<unknown>, regions: ReadonlyArray<unknown>): boolean {
  return !regions.some((region) => path.includes(region));
}

/**
 * True for an Escape press the popover should act on: not part of an IME composition, and not
 * already handled (default prevented) by the content.
 */
export function isEscapeKey(event: KeyInput): boolean {
  return event.key === 'Escape' && event.isComposing !== true && event.defaultPrevented !== true;
}

/**
 * True when this key press moves focus out of the panel, so the popover should close and let the
 * browser move focus. `focusIndex` is the focused element's index among the panel's
 * `focusableCount` tabbable elements, or -1 when the panel itself (or an untabbable element in it)
 * has focus. Tab from the last element and Shift+Tab from the first leave; so does any Tab when
 * the panel has nothing tabbable. Tab from the panel itself goes to its first element and stays.
 * Tab with Alt, Ctrl or Meta, or a Tab the content already handled, is ignored.
 */
export function tabLeavesPanel(
  event: KeyInput,
  focusIndex: number,
  focusableCount: number,
): boolean {
  if (event.key !== 'Tab') return false;
  if (event.altKey || event.ctrlKey || event.metaKey || event.defaultPrevented) return false;
  const backward = event.shiftKey === true;
  if (focusableCount <= 0) return true;
  if (focusIndex < 0) return backward;
  return backward ? focusIndex === 0 : focusIndex >= focusableCount - 1;
}

/**
 * Whether closing for `reason` moves focus back to the anchor. Escape, toggle and close() do
 * (Requirement 4.4). An outside press or focus leaving the panel does not: the user already put
 * focus somewhere else. dispose() does only when focus was inside the panel, which is about to be
 * removed, so focus is not dropped on <body>.
 */
export function shouldRestoreFocus(reason: PopoverCloseReason, focusInPanel: boolean): boolean {
  switch (reason) {
    case 'api':
    case 'toggle':
    case 'escape':
      return true;
    case 'outside':
    case 'focus-out':
      return false;
    case 'dispose':
      return focusInPanel;
  }
}

/**
 * The max-width and max-height (px) for a popover that does not fit: the viewport minus `margin`
 * on both sides, never negative. Uses the same margin rule as computePopoverLayout (default
 * DEFAULT_POPOVER_MARGIN, a non-finite margin falls back to the default, a negative one counts as 0).
 */
export function overflowCaps(
  viewport: { readonly width: number; readonly height: number },
  margin = DEFAULT_POPOVER_MARGIN,
): { readonly maxWidth: number; readonly maxHeight: number } {
  const m = Number.isFinite(margin) ? Math.max(0, margin) : DEFAULT_POPOVER_MARGIN;
  return {
    maxWidth: Math.max(0, viewport.width - 2 * m),
    maxHeight: Math.max(0, viewport.height - 2 * m),
  };
}

/** The attribute that gives the dialog its accessible name, and its value. */
export interface DialogName {
  readonly attribute: 'aria-labelledby' | 'aria-label';
  readonly value: string;
}

/**
 * How to name the dialog. An explicit `labelledBy` id wins. Otherwise the dialog is named after its
 * anchor: by aria-labelledby to the anchor's id when it has one (so the name follows the anchor's
 * label), else by copying the anchor's label text into aria-label. Null when there is nothing to
 * name it with.
 */
export function dialogName(
  labelledBy: string | undefined,
  anchorId: string,
  anchorLabel: string | null,
): DialogName | null {
  const explicit = labelledBy?.trim();
  if (explicit) return { attribute: 'aria-labelledby', value: explicit };
  const id = anchorId.trim();
  if (id) return { attribute: 'aria-labelledby', value: id };
  const label = anchorLabel?.trim();
  if (label) return { attribute: 'aria-label', value: label };
  return null;
}

// ---------------------------------------------------------------------------------------------
// DOM shell
// ---------------------------------------------------------------------------------------------

export interface PopoverOptions {
  /**
   * The opener, normally a native <button>. Gets aria-haspopup, aria-controls and aria-expanded;
   * a click on it toggles the popover; focus returns to it.
   */
  readonly anchor: HTMLElement;
  /** Caller-built body, appended inside the panel. */
  readonly content: HTMLElement;
  /** Runs once after every close, whatever closed it (dispose() while open included). */
  readonly onClose?: () => void;
  /**
   * Id of the element that names the dialog (aria-labelledby), usually a title inside `content`.
   * Without it the dialog is named after the anchor (see dialogName).
   */
  readonly labelledBy?: string;
  /** Where the panel is mounted. Default document.body. */
  readonly container?: HTMLElement;
  /** Gap to every viewport edge in px. Default DEFAULT_POPOVER_MARGIN. */
  readonly margin?: number;
}

export interface PopoverHandle {
  /** Show and place the panel and move focus into it. No-op when open or disposed. */
  open(): void;
  /** Hide the panel and return focus to the anchor. No-op when closed. */
  close(): void;
  /** close() when open, open() when closed. */
  toggle(): void;
  isOpen(): boolean;
  /** Re-measure and re-place now, e.g. after the content changed size. No-op when closed. */
  reposition(): void;
  /** The panel: the role="dialog" element that holds `content`. */
  readonly element: HTMLElement;
  /** Close if open, then remove the panel, every listener and the anchor's popup attributes. Idempotent. */
  dispose(): void;
}

const PANEL_CLASS = 'tp-popover';
const ID_PREFIX = 'tp-popover-';
const ANCHOR_ATTRIBUTES = ['aria-haspopup', 'aria-controls', 'aria-expanded'] as const;

/** Candidates for tabbablesIn(); the filter there drops disabled, negative-tabindex and hidden ones. */
const TABBABLE_SELECTOR = [
  'a[href]',
  'button',
  'input:not([type="hidden"])',
  'select',
  'textarea',
  '[contenteditable]:not([contenteditable="false"])',
  '[tabindex]',
].join(', ');

let idCounter = 0;

/** A panel id unused in the document, stable for the popover's lifetime. */
function nextPanelId(): string {
  let id: string;
  do {
    idCounter += 1;
    id = `${ID_PREFIX}${idCounter}`;
  } while (document.getElementById(id) !== null);
  return id;
}

/** Elements inside `root` that Tab can reach, in document order. */
function tabbablesIn(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(TABBABLE_SELECTOR)).filter(
    (element) =>
      element.tabIndex >= 0 &&
      !element.matches(':disabled') &&
      element.closest('[inert]') === null &&
      element.getClientRects().length > 0,
  );
}

function prefersReducedMotion(): boolean {
  return (
    typeof window.matchMedia === 'function' && window.matchMedia(MOTION.reducedMotionQuery).matches
  );
}

/**
 * Create a closed popover for `options.anchor`. The panel is mounted (hidden) right away so the
 * anchor's aria-controls always points at an element in the document.
 */
export function createPopover(options: PopoverOptions): PopoverHandle {
  const { anchor, content, onClose, margin } = options;

  const panel = document.createElement('div');
  panel.id = nextPanelId();
  panel.className = PANEL_CLASS;
  panel.setAttribute('role', 'dialog');
  panel.tabIndex = -1;
  panel.hidden = true;
  panel.dataset.state = 'closed';
  panel.dataset.placement = 'below';
  panel.style.position = 'fixed';
  panel.style.boxSizing = 'border-box';
  const name = dialogName(
    options.labelledBy,
    anchor.id,
    anchor.getAttribute('aria-label') || anchor.textContent,
  );
  if (name) panel.setAttribute(name.attribute, name.value);
  panel.append(content);
  (options.container ?? document.body).append(panel);

  anchor.setAttribute('aria-haspopup', 'dialog');
  anchor.setAttribute('aria-controls', panel.id);
  anchor.setAttribute('aria-expanded', 'false');

  let isOpenNow = false;
  let disposed = false;
  /** Aborts every listener added by open(); null while closed. */
  let openListeners: AbortController | null = null;
  /** Pending requestAnimationFrame id for a coalesced reposition; 0 when none. */
  let frame = 0;

  /** Layout size (offsetWidth/offsetHeight), which ignores the transform of the 5.1 motion. */
  const measure = (): { width: number; height: number } => ({
    width: panel.offsetWidth,
    height: panel.offsetHeight,
  });

  function place(): void {
    const { scrollTop, scrollLeft } = panel;
    const { style } = panel;
    // Measure the natural size: no cap, and parked at the top-left so the right viewport edge does
    // not squeeze the shrink-to-fit width.
    style.maxWidth = '';
    style.maxHeight = '';
    style.overflow = '';
    style.left = '0px';
    style.top = '0px';

    const viewport = { width: window.innerWidth, height: window.innerHeight };
    const anchorRect = anchor.getBoundingClientRect();
    let layout = computePopoverLayout(anchorRect, measure(), viewport, margin);
    if (layout.overflow) {
      const caps = overflowCaps(viewport, margin);
      style.maxWidth = `${caps.maxWidth}px`;
      style.maxHeight = `${caps.maxHeight}px`;
      style.overflow = 'auto';
      layout = computePopoverLayout(anchorRect, measure(), viewport, margin);
    }

    style.left = `${layout.left}px`;
    style.top = `${layout.top}px`;
    panel.dataset.placement = layout.placement;
    // Removing the cap to measure can reset the scroll offset of a capped panel; put it back.
    panel.scrollTop = scrollTop;
    panel.scrollLeft = scrollLeft;
  }

  function cancelReposition(): void {
    if (frame !== 0) {
      window.cancelAnimationFrame(frame);
      frame = 0;
    }
  }

  function scheduleReposition(): void {
    if (frame !== 0) return;
    frame = window.requestAnimationFrame(() => {
      frame = 0;
      if (isOpenNow) place();
    });
  }

  function closeWith(reason: PopoverCloseReason): void {
    if (!isOpenNow) return;
    // Cleared first, so a close or open triggered from inside onClose sees a closed popover.
    isOpenNow = false;
    openListeners?.abort();
    openListeners = null;
    cancelReposition();

    const focusInPanel = panel.contains(document.activeElement);
    panel.hidden = true;
    panel.dataset.state = 'closed';
    anchor.setAttribute('aria-expanded', 'false');
    if (shouldRestoreFocus(reason, focusInPanel)) anchor.focus();
    onClose?.();
  }

  function onKeyDown(event: KeyboardEvent): void {
    if (isEscapeKey(event)) {
      // Marks Escape as handled, so window-level Escape handlers can skip it.
      event.preventDefault();
      closeWith('escape');
      return;
    }
    if (event.key === 'Tab' && !isOutside(event.composedPath(), [panel])) {
      const tabbables = tabbablesIn(panel);
      const active = document.activeElement;
      const index = tabbables.findIndex((element) => element === active);
      // No preventDefault: the browser still moves focus, the popover just stops holding it.
      if (tabLeavesPanel(event, index, tabbables.length)) closeWith('focus-out');
    }
  }

  function onPointerDown(event: PointerEvent): void {
    // A press on the anchor is left to its click listener, which toggles: no close-then-reopen.
    if (isOutside(event.composedPath(), [panel, anchor])) closeWith('outside');
  }

  function onFocusIn(event: FocusEvent): void {
    if (isOutside(event.composedPath(), [panel, anchor])) closeWith('focus-out');
  }

  function onScroll(event: Event): void {
    // Scrolling inside a capped panel does not move it.
    if (isOutside(event.composedPath(), [panel])) scheduleReposition();
  }

  function open(): void {
    if (disposed || isOpenNow) return;
    isOpenNow = true;

    panel.dataset.motion = prefersReducedMotion() ? 'reduced' : 'full';
    panel.dataset.state = 'closed';
    panel.hidden = false;
    // place() reads layout, which also commits the closed style, so switching to "open" next runs
    // the entry transition instead of showing the final state at once.
    place();
    panel.dataset.state = 'open';
    anchor.setAttribute('aria-expanded', 'true');

    openListeners = new AbortController();
    const { signal } = openListeners;
    document.addEventListener('keydown', onKeyDown, { signal });
    document.addEventListener('pointerdown', onPointerDown, { capture: true, signal });
    document.addEventListener('focusin', onFocusIn, { signal });
    window.addEventListener('resize', scheduleReposition, { signal });
    window.addEventListener('scroll', onScroll, { capture: true, passive: true, signal });

    (tabbablesIn(panel)[0] ?? panel).focus({ preventScroll: true });
  }

  function toggle(): void {
    if (isOpenNow) closeWith('toggle');
    else open();
  }

  // Lives until dispose(), unlike the open-only listeners.
  const lifetime = new AbortController();
  anchor.addEventListener('click', toggle, { signal: lifetime.signal });

  return {
    open,
    close: () => closeWith('api'),
    toggle,
    isOpen: () => isOpenNow,
    reposition() {
      if (!isOpenNow) return;
      cancelReposition();
      place();
    },
    element: panel,
    dispose() {
      if (disposed) return;
      disposed = true;
      closeWith('dispose');
      lifetime.abort();
      panel.remove();
      for (const attribute of ANCHOR_ATTRIBUTES) anchor.removeAttribute(attribute);
    },
  };
}
