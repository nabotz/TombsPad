// Control_Overlay styles for HUD_3D. Every rule is scoped under `body.tp-hud3d`, so DOM_HUD
// (spookyHudStyles.ts, dawMixer.ts, toolbar.ts) keeps its class names and look unchanged.
//
// Fonts: no @font-face here. 'Source Sans 3' and 'Cinzel' come from the @font-face rules that
// spookyHudStyles.ts already registers from `public/fonts/`, so no font is requested from another
// origin (Requirement 11.1, 11.2).
//
// Tokens: `--tp-ui` is set on `.tp-root`, the other `--tp-*` tokens on `.tp-hud-overlay`. Each var()
// carries the spookyHudStyles value as a fallback, so the overlay keeps its contrast even if it is
// mounted outside those elements.

const STYLE_ID = 'tp-hud3d-style';

/** Body class that turns HUD_3D on. hud3d.ts adds it on start and removes it on fallback. */
export const HUD3D_CLASS = 'tp-hud3d';
/** Mixer_Area reserve element: a DOM box that reserves the screen space the UI_Scene draws into. */
export const MIXER_RESERVE_CLASS = 'tp-h3-mixer-reserve';
/** Host for the Control_Overlay controls; fills its Layout_Area and passes clicks through. */
export const OVERLAY_HOST_CLASS = 'tp-h3-overlay';
/** One semantic control (`button`, `input[type="range"]`, `select`) placed over a Mesh_Control. */
export const OVERLAY_CONTROL_CLASS = 'tp-h3-control';
/** Control label or value readout (Source Sans 3, 12 px or more, 4.5:1 or more). */
export const OVERLAY_LABEL_CLASS = 'tp-h3-label';

/**
 * Custom properties overlay.ts sets inline on each control: the projected Mesh_Control rect from
 * `projectAnchor`, in CSS px relative to the overlay host. The stylesheet centres the hit area on
 * that rect and grows it to at least 44 x 44 px, so the hit area follows the projected point and
 * may be larger than the mesh (Requirement 15.11, 17.2).
 */
export const OVERLAY_RECT_VARS = {
  x: '--tp-h3-x',
  y: '--tp-h3-y',
  w: '--tp-h3-w',
  h: '--tp-h3-h',
} as const;

/**
 * Custom property hud3d.ts sets inline on the shared WebGL canvas: how far, in CSS px, the HUD
 * overlay (`.tp-hud-overlay`) reaches below the bottom of the stage. The canvas grows by it, so it
 * covers the stage and the bottom dock and the Mixer_Area lies inside it (task 13.4).
 */
export const CANVAS_BELOW_VAR = '--tp-h3-canvas-below';

const B = `body.${HUD3D_CLASS}`;
const V = OVERLAY_RECT_VARS;

// Token values from spookyHudStyles.ts, used as var() fallbacks.
const TEXT = 'var(--tp-text, #eee9e1)';
const STONE_LABEL = 'var(--tp-mixer-label, #e0cdb7)';
const STONE_TEXT = 'var(--tp-mixer-text, #e1d3c1)';
const FACE = 'var(--tp-face, #302a32)';
const INSET = 'var(--tp-inset, #201c24)';
const AMBER = 'var(--tp-amber, #e6b885)';
const UI_FONT = "var(--tp-ui, 'Source Sans 3', system-ui, sans-serif)";

const CSS = `
/*
 * DOM mixer while HUD_3D is active: display:none, not visibility:hidden. The design has the
 * Control_Overlay replace the DOM mixer for keyboard, touch and screen readers (it keeps the
 * mixer's names, ARIA and handlers), so leaving #tp-mixer in the accessibility tree would announce
 * every control twice ("Pumpkin volume" x 2). visibility:hidden would also drop it from that tree
 * but keep its layout box, reserving the mixer's height a second time next to the Mixer_Area
 * reserve. Only #tp-mixer is hidden; .tp-dock-rack stays because it also holds the camera controls.
 * The element and its listeners stay mounted, so the fallback to DOM_HUD is a class removal.
 */
${B} #tp-mixer {
  display: none;
}

/*
 * Shared WebGL canvas (task 13.4): one canvas over the stage and the bottom dock, so the
 * Frame_Manager can draw the UI_Scene into the Mixer_Area. The Frame_Manager sizes the drawing
 * buffer from this CSS box (setSize with updateStyle false), so these rules are the canvas size;
 * !important beats the inline width/height Canvas.ts wrote before it handed the renderer over.
 * The stage stays the containing block (its toast, share field and popover keep their places) but
 * stops clipping, so the canvas can reach into the dock. Absolute positioning keeps the canvas out
 * of the stage's flow, so the stage's ResizeObserver never sees the canvas grow.
 *
 * Stacking: the canvas sits at z-index 0. The stage's own layers (toast and share field z 2,
 * popover z 3, start card z 4) stay above it. The dock's background is not positioned and paints
 * under the canvas; the dock's controls are raised to z-index 1 so they paint and take pointer
 * events above it. The Mixer_Area reserve comes after the canvas in the tree and contains paint,
 * so its overlay host paints above it too. Where nothing is above it the canvas gets the pointer:
 * on the altar that is a paint stroke, outside the altar viewport Canvas.ts ignores it.
 */
${B} .tp-stage {
  overflow: visible;
}

${B} .tp-stage > canvas {
  position: absolute;
  top: 0;
  left: 0;
  z-index: 0;
  width: 100% !important;
  height: calc(100% + var(${CANVAS_BELOW_VAR}, 0px)) !important;
  pointer-events: auto;
}

${B} .tp-dock > .tp-toolbar,
${B} .tp-dock-rack > .tp-camera-controls {
  position: relative;
  z-index: 1;
}

/* Keep the edit controls in one compact band and align the stone row with the altar. */
${B} .tp-hud-overlay .tp-dock {
  grid-template-columns: minmax(0, 1fr);
  background: #282a23;
}

${B} .tp-hud-overlay .tp-dock > :is(.tp-toolbar, .tp-dock-rack) {
  grid-column: 1;
  grid-row: auto;
}

${B} .tp-hud-overlay .tp-dock-rack {
  grid-template-columns: minmax(0, 1fr);
}

${B} .tp-hud-overlay .tp-dock-rack > .tp-camera-controls {
  grid-column: 1;
  grid-row: 1;
  flex-direction: row;
  flex-wrap: wrap;
  padding: 5px var(--tp-gutter);
}

@media (min-width: 1200px) {
  ${B} .tp-hud-overlay .tp-dock > .tp-toolbar {
    flex-direction: row;
    flex-wrap: wrap;
    justify-content: center;
    gap: 10px 22px;
    padding: 8px var(--tp-gutter);
    background: var(--tp-stone-tex) 0 30% / 384px, #38362e;
    background-blend-mode: multiply;
    box-shadow: inset 0 -1px #1a1b17;
  }

  ${B} .tp-hud-overlay .tp-dock > .tp-toolbar > .tp-group {
    display: flex;
    padding: 3px;
    gap: 6px;
    background: transparent;
    border: 0;
    box-shadow: none;
  }

  ${B} .tp-hud-overlay .tp-panel-foot {
    margin: 0;
  }

  ${B} .tp-hud-overlay .tp-hint {
    display: none;
  }
}

/* The UI scene paints in the field below the mobile channel selector. */
${B} .${MIXER_RESERVE_CLASS} {
  min-width: 0;
  grid-row: 2;
  grid-column: 1;
}

${B} .tp-h3-field {
  position: relative;
  height: clamp(296px, 36vh, 346px);
  overflow: hidden;
  contain: layout paint;
}

${B} .tp-h3-picker {
  display: none;
}

/* The toolbar owns the mixer disclosure in the preview. */
${B} #tp-mixer[hidden] + .${MIXER_RESERVE_CLASS},
${B} .${MIXER_RESERVE_CLASS}[hidden] {
  display: none;
}

@media (max-width: 849px) {
  ${B} .tp-h3-field {
    height: 322px;
    touch-action: pan-y;
  }

  ${B} .tp-h3-picker {
    position: relative;
    z-index: 1;
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 4px;
    padding: 4px 12px 0;
    background: #282a23;
  }

  ${B} .tp-hud-overlay .tp-h3-picker button {
    min-height: 44px;
    padding: 0 3px;
    border: 0;
    border-radius: 4px;
    color: ${TEXT};
    background: #35342e;
    box-shadow: inset 0 1px #82758545, inset 0 -2px #17131c;
    font: 600 14px/1 ${UI_FONT};
  }

  ${B} .tp-hud-overlay .tp-h3-picker button[aria-pressed='true'] {
    color: ${AMBER};
    background: #413e32;
    box-shadow: inset 0 2px #17131c;
  }
}

/* If the body class goes before teardown removes the overlay, keep stray controls off the page. */
body:not(.${HUD3D_CLASS}) .${MIXER_RESERVE_CLASS} {
  display: none;
}

/* Overlay host: covers its Layout_Area; only the controls take pointer events. */
${B} .${OVERLAY_HOST_CLASS} {
  --tp-h3-caption-line: 16px;
  --tp-h3-caption-gap: 7px;
  --tp-h3-level-heading-offset: 48px;
  --tp-h3-level-value-gap: 17px;
  position: absolute;
  inset: 0;
  z-index: 1;
  pointer-events: none;
  font: 400 13px/1.35 ${UI_FONT};
  color: ${TEXT};
}

${B} .${OVERLAY_HOST_CLASS} [hidden] {
  display: none;
}

/*
 * Controls: transparent hit areas over their Mesh_Control (the mesh is the visual face). The box is
 * centred on the projected rect and never smaller than 44 x 44 px. Specificity (0,3,1) and up beats
 * the DOM_HUD button/select/chip rules, which top out at (0,3,0).
 */
${B} .${OVERLAY_HOST_CLASS} .${OVERLAY_CONTROL_CLASS} {
  position: absolute;
  left: calc(var(${V.x}, 0px) + var(${V.w}, 0px) / 2);
  top: calc(var(${V.y}, 0px) + var(${V.h}, 0px) / 2);
  width: max(44px, var(${V.w}, 0px));
  height: max(44px, var(${V.h}, 0px));
  min-width: 44px;
  min-height: 44px;
  translate: -50% -50%;
  margin: 0;
  padding: 0;
  box-sizing: border-box;
  pointer-events: auto;
  appearance: none;
  font: 400 13px/1 ${UI_FONT};
  color: transparent;
  background: transparent;
  border: 0;
  border-radius: 6px;
  box-shadow: none;
  outline: none;
  transition: none;
  filter: none;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}

${B} .${OVERLAY_HOST_CLASS} .${OVERLAY_CONTROL_CLASS}:is(:hover, :active, [aria-pressed='true']) {
  color: transparent;
  background: transparent;
  border: 0;
  box-shadow: none;
  translate: -50% -50%;
}

${B} .${OVERLAY_HOST_CLASS} .${OVERLAY_CONTROL_CLASS}:disabled {
  cursor: default;
}

/* Warm text with a narrow shadow edge follows the stone and inset controls. */
${B} .${OVERLAY_HOST_CLASS} button.${OVERLAY_CONTROL_CLASS}:not(.tp-h3-title),
${B} .${OVERLAY_HOST_CLASS} select.${OVERLAY_CONTROL_CLASS},
${B} .${OVERLAY_HOST_CLASS} select.${OVERLAY_CONTROL_CLASS}:is(:hover, :active) {
  color: ${STONE_TEXT};
  font-weight: 600;
  text-shadow: 0 -1px #1c15119c, 0 1px #1c15115c;
}

${B} .${OVERLAY_HOST_CLASS} select.${OVERLAY_CONTROL_CLASS}.tp-h3-octave {
  padding-inline-end: 21px;
  text-align: right;
  text-align-last: right;
}

${B} .${OVERLAY_HOST_CLASS} button.${OVERLAY_CONTROL_CLASS}[aria-pressed='true'] {
  color: ${AMBER};
}

${B} .${OVERLAY_HOST_CLASS} select.${OVERLAY_CONTROL_CLASS} {
  padding-inline: 8px 17px;
  text-align: left;
  text-overflow: ellipsis;
}

${B} .${OVERLAY_HOST_CLASS} select.${OVERLAY_CONTROL_CLASS}:disabled {
  color: ${STONE_LABEL};
}

${B} .${OVERLAY_HOST_CLASS} select.${OVERLAY_CONTROL_CLASS} :is(option, optgroup) {
  color: ${TEXT};
  background-color: ${FACE};
  font: 400 14px/1.35 ${UI_FONT};
}

/* Native thumb centres run between the same world-space endpoints as the mesh handles. */
${B} .${OVERLAY_HOST_CLASS} input[type='range'].${OVERLAY_CONTROL_CLASS} {
  touch-action: none;
}

${B} .${OVERLAY_HOST_CLASS} .tp-h3-volume {
  height: calc(var(${V.h}, 0px) + 44px);
  writing-mode: vertical-lr;
  direction: rtl;
}

${B} .${OVERLAY_HOST_CLASS} .tp-h3-reverb {
  width: calc(var(${V.w}, 0px) + 44px);
}

@supports not (writing-mode: vertical-lr) {
  ${B} .${OVERLAY_HOST_CLASS} .tp-h3-volume {
    direction: ltr;
    appearance: slider-vertical;
  }
}

${B} .${OVERLAY_HOST_CLASS} input.${OVERLAY_CONTROL_CLASS}::-webkit-slider-runnable-track {
  background: transparent;
  box-shadow: none;
}

${B} .${OVERLAY_HOST_CLASS} input.${OVERLAY_CONTROL_CLASS}::-moz-range-track {
  background: transparent;
  box-shadow: none;
}

${B} .${OVERLAY_HOST_CLASS} input[type='range'].${OVERLAY_CONTROL_CLASS}::-webkit-slider-thumb {
  appearance: none;
  width: 44px;
  height: 44px;
  background: transparent;
  border: 0;
}

${B} .${OVERLAY_HOST_CLASS} input[type='range'].${OVERLAY_CONTROL_CLASS}::-moz-range-thumb {
  width: 44px;
  height: 44px;
  background: transparent;
  border: 0;
}

/*
 * Focus ring (Requirement 17.11): dark / amber / dark rings, 2 px each, drawn with box-shadow. Amber
 * #e6b885 against the lightest stone #74717a is only 2.64:1, so the amber ring always sits between two
 * --tp-inset #201c24 rings: amber vs #201c24 = 9.23:1, and the outer #201c24 ring vs the stone tones
 * #3b3944 / #57535e / #74717a gives a dark edge on any background. The transparent outline becomes
 * visible in forced-colors mode.
 */
${B} .${OVERLAY_HOST_CLASS} .${OVERLAY_CONTROL_CLASS}:focus-visible {
  outline: 2px solid transparent;
  outline-offset: 2px;
  box-shadow: 0 0 0 2px ${INSET}, 0 0 0 4px ${AMBER}, 0 0 0 6px ${INSET};
}

/* Caption gaps are measured from each projected control, including at different camera fits. */
${B} .${OVERLAY_HOST_CLASS} .${OVERLAY_LABEL_CLASS} {
  position: absolute;
  display: flex;
  justify-content: space-between;
  top: calc(var(${V.y}, 0px) - var(--tp-h3-caption-line) - var(--tp-h3-caption-gap));
  left: var(${V.x}, 0px);
  width: var(${V.w}, 0px);
  max-width: 100%;
  white-space: nowrap;
  color: ${STONE_LABEL};
  font: 550 13px/var(--tp-h3-caption-line) ${UI_FONT};
  text-shadow: 0 -1px #221a16b3, 0 1px #c3a68424;
  font-variant-numeric: tabular-nums;
  pointer-events: none;
}

${B} .${OVERLAY_HOST_CLASS} :is(.tp-h3-volume-label, .tp-h3-reverb-label) > span:last-child {
  color: ${STONE_TEXT};
  font-weight: 650;
}

${B} .${OVERLAY_HOST_CLASS} .tp-h3-instrument-label::after,
${B} .${OVERLAY_HOST_CLASS} .tp-h3-octave-label::after {
  content: '';
  position: absolute;
  width: 5px;
  height: 5px;
  border-right: 1px solid currentColor;
  border-bottom: 1px solid currentColor;
  right: 8px;
  top: calc(var(--tp-h3-caption-line) + var(--tp-h3-caption-gap) + var(${V.h}, 0px) / 2 - 3px);
  transform: rotate(45deg);
}

${B} .${OVERLAY_HOST_CLASS} .tp-h3-octave-label {
  top: calc(var(${V.y}, 0px) + var(${V.h}, 0px) / 2 - var(--tp-h3-caption-line) / 2);
}

${B} .${OVERLAY_HOST_CLASS} .tp-h3-octave-label::after {
  top: 4px;
}

${B} .${OVERLAY_HOST_CLASS} .tp-h3-volume-label {
  top: calc(var(${V.y}, 0px) - var(--tp-h3-level-heading-offset));
  height: calc(var(${V.h}, 0px) + var(--tp-h3-level-heading-offset) + var(--tp-h3-level-value-gap) + var(--tp-h3-caption-line));
  flex-direction: column;
  align-items: center;
}

${B} .${OVERLAY_HOST_CLASS} .tp-h3-reverb-label {
  --tp-h3-caption-gap: 9px;
  gap: 3px;
}

${B} .${OVERLAY_HOST_CLASS} .tp-h3-title-label {
  top: calc(var(${V.y}, 0px) + var(${V.h}, 0px) - 11px);
  justify-content: center;
  color: ${AMBER};
  font-size: 12px;
  line-height: 14px;
}

@media (min-width: 850px) and (max-width: 1050px) {
  ${B} .${OVERLAY_HOST_CLASS} .${OVERLAY_LABEL_CLASS},
  ${B} .${OVERLAY_HOST_CLASS} select.${OVERLAY_CONTROL_CLASS} {
    font-size: 12px;
  }
}

${B} .${OVERLAY_HOST_CLASS} .${OVERLAY_LABEL_CLASS}[hidden] {
  display: none;
}
`;

/** Inject the HUD_3D stylesheet once. Does nothing at import time; safe to call repeatedly. */
export function injectHud3dStyles(): void {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = CSS;
  document.head.appendChild(style);
}

/**
 * Remove the HUD_3D stylesheet (teardown, context loss). Every rule is scoped under
 * `body.tp-hud3d`, so DOM_HUD looks the same with or without it.
 */
export function removeHud3dStyles(): void {
  document.getElementById(STYLE_ID)?.remove();
}
