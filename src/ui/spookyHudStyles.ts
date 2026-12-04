// Slate headstones and the controls surrounding the playable altar.

import { createSlateGrain, SLATE_GRAIN_SIZE } from '../render/scene/slateGrain.js';
import stoneUrl from './assets/stone.svg?url';

const STYLE_ID = 'tp-toolbar-style';
const FONT_ROOT = `${import.meta.env.BASE_URL}fonts/`;
const ICON_ROOT = `${import.meta.env.BASE_URL}ui/icons/`;

// Slow dark mottling under a fine light grain, so the bars read as worn stone instead of flat paint.
const STONE_NOISE_SVG =
  "<svg xmlns='http://www.w3.org/2000/svg' width='220' height='220'>" +
  "<filter id='m'><feTurbulence type='fractalNoise' baseFrequency='0.022 0.05' numOctaves='4' seed='7' stitchTiles='stitch'/>" +
  "<feColorMatrix values='0 0 0 0 0.04 0 0 0 0 0.03 0 0 0 0 0.05 0 0 0 0.5 -0.14'/></filter>" +
  "<filter id='g'><feTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='2' stitchTiles='stitch'/>" +
  "<feColorMatrix values='0 0 0 0 0.86 0 0 0 0 0.79 0 0 0 0 0.72 0 0 0 0.11 0'/></filter>" +
  "<rect width='100%' height='100%' filter='url(#m)'/><rect width='100%' height='100%' filter='url(#g)'/></svg>";
const STONE_NOISE = `url("data:image/svg+xml,${encodeURIComponent(STONE_NOISE_SVG)}")`;

const CSS = `
@font-face {
  font-family: 'Cinzel';
  src: url('${FONT_ROOT}cinzel/cinzel-latin-600-normal.woff2') format('woff2');
  font-style: normal;
  font-weight: 600;
  font-display: swap;
}

@font-face {
  font-family: 'Source Sans 3';
  src: url('${FONT_ROOT}source-sans-3/source-sans-3-latin-wght-normal.woff2') format('woff2');
  font-style: normal;
  font-weight: 200 900;
  font-display: swap;
}

*,
*::before,
*::after {
  box-sizing: border-box;
}

.tp-root {
  --tp-ui: 'Source Sans 3', system-ui, sans-serif;
  margin: 0;
  height: 100vh;
  height: 100dvh;
  color-scheme: dark;
  color: #eee9e1;
  background: #131218;
  font: 13px/1.35 var(--tp-ui);
}

.tp-hud-overlay {
  --tp-face: #302a32;
  --tp-inset: #201c24;
  --tp-edge: #615761;
  --tp-rim: #ded0c536;
  --tp-text: #eee9e1;
  --tp-muted: #bfb9c4;
  --tp-amber: #e6b885;
  --tp-ivory: #efe1ce;
  --tp-mixer-label: #e0cdb7;
  --tp-mixer-text: #e1d3c1;
  --tp-display: 'Cinzel', serif;
  --tp-gutter: clamp(12px, 2.8vw, 40px);
  --tp-slate: linear-gradient(157deg, #3e343cdc, #26212aee 48%, #1c1722f4), var(--tp-grain) center / 96px;
  --tp-housing: inset 0 1px 0 var(--tp-rim), inset 0 -4px 0 #19151e, 0 4px 10px #08060b73;
  --tp-cap: linear-gradient(155deg, #fff5ec19, transparent 60%, #08060c3b);
  --tp-cap-shadow: inset 0 1px #f2e1d330, inset 0 -2px #16111c8c, 0 2px 2px #0b09116e;
  --tp-well: inset 0 2px 4px #0b0817b3, inset 0 -1px #e4cfca2b;
  --tp-ceramic: linear-gradient(#f7e7cf, #e6cfb3 75%, #c9ab8e);
  height: 100%;
  display: grid;
  grid-template-rows: auto minmax(290px, 1fr) auto;
}

.tp-hud-overlay [hidden] {
  display: none;
}

.tp-stage {
  position: relative;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
  background: #13131a;
}

.tp-stage canvas {
  touch-action: none;
}

.tp-top-row,
.tp-bottom-wrap {
  background: var(--tp-slate) var(--tp-face);
}

/* Top bar: warm charcoal stone with a lit lower lip over the Stage. */
.tp-top-row {
  position: relative;
  z-index: 1;
  background:
    ${STONE_NOISE} 0 0 / 220px,
    linear-gradient(#38302fd9, #27222ae6 55%, #1d1a1ff0),
    var(--tp-grain) center / 96px,
    #29242a;
  box-shadow: inset 0 1px #f4e3d41a, inset 0 -1px #75645f8c, inset 0 -3px #141017, 0 5px 12px #05040899;
}

.tp-bottom-wrap {
  background: linear-gradient(#211b26, #16131c);
  box-shadow: 0 -3px 10px #0b0a0f66;
}

.tp-top-hud {
  max-width: 1280px;
  margin-inline: auto;
  display: grid;
  grid-template-columns: minmax(max-content, 1fr) auto minmax(max-content, 1fr);
  align-items: center;
  gap: 8px 22px;
  padding: 11px var(--tp-gutter);
}

/* Cinzel sets the lower case as small caps; a soft ember glow sits behind the cut. */
.tp-brand {
  margin: 0;
  font: 600 32px/1 var(--tp-display);
  letter-spacing: 0.02em;
  color: #f3dcc3;
  text-shadow: 0 -1px #1a131e, 0 2px 2px #0d0a10, 0 0 12px #ff9a4a59, 0 0 3px #ffc58a40;
}

.tp-transport,
.tp-project-controls,
.tp-primary-tools,
.tp-group {
  display: flex;
  align-items: center;
  gap: 6px;
}

.tp-transport {
  grid-column: 2;
  grid-row: 1;
  gap: 12px;
}

.tp-project-controls {
  grid-column: 3;
  grid-row: 1;
  justify-self: end;
}

/* Desktop and tablet: the project cluster stays inline, so the More disclosure is hidden. */
.tp-hud-overlay .tp-more {
  display: none;
}

.tp-hud-overlay :is(button, select) {
  min-height: 32px;
  min-width: 0;
  font: inherit;
  color: inherit;
  background-color: #38303a;
  background-image: var(--tp-cap);
  border: 1px solid var(--tp-edge);
  border-radius: 4px;
  padding: 4px 9px;
  cursor: pointer;
  box-shadow: var(--tp-cap-shadow);
  transition: background-color 150ms ease-out, border-color 150ms ease-out, translate 120ms ease-out, box-shadow 120ms ease-out;
}

.tp-hud-overlay :is(button, select):hover {
  border-color: #897884;
  background-color: #49404b;
}

.tp-hud-overlay select {
  background-color: #27222b;
  background-image: linear-gradient(#100d193b, transparent 85%);
  box-shadow: var(--tp-well);
}

/* Top bar keys: slightly taller, warm stone caps; selects sit as dark wells. */
.tp-top-hud :is(button, select) {
  min-height: 34px;
  color: var(--tp-ivory);
}

.tp-top-hud button {
  background-color: #3a3135;
  border-color: #6a5b5e;
}

.tp-top-hud select {
  background-color: #211c21;
  border-color: #5e5054;
}

@media (hover: hover) and (pointer: fine) {
  .tp-hud-overlay button:not(:disabled):hover {
    translate: 0 -1px;
  }
}

.tp-hud-overlay button:not(:disabled):active {
  translate: 0 1px;
  box-shadow: var(--tp-well);
}

@media (prefers-reduced-motion: reduce) {
  .tp-hud-overlay :is(button, select) {
    transition: none;
  }

  .tp-hud-overlay button:not(:disabled):is(:hover, :active) {
    translate: none;
  }
}

.tp-hud-overlay :is(button, select, input):focus-visible {
  outline: 2px solid var(--tp-amber);
  outline-offset: 2px;
}

.tp-hud-overlay button[aria-pressed='true'] {
  background-color: #594235;
  color: #f8dab8;
  border-color: #9c7c61;
  box-shadow: var(--tp-well);
}

.tp-hud-overlay :is(.tp-play-btn, .tp-primary-cta) {
  color: #231914;
  background: var(--tp-ceramic);
  border-color: #d5bda4;
  box-shadow: inset 0 1px #fff5df, inset 0 -2px #775a4866, 0 2px 2px #110b0e8c;
  font-weight: 650;
}

.tp-hud-overlay :is(.tp-play-btn, .tp-primary-cta):hover {
  background: linear-gradient(#fff2df, #edd8bd 75%, #cfb197);
}

/* Play/Pause: the one lit amber key in the top bar. */
.tp-hud-overlay .tp-play-btn {
  display: inline-flex;
  justify-content: center;
  align-items: center;
  gap: 7px;
  min-width: 84px;
  color: #2a1609;
  background: linear-gradient(#f8bd72, #e9984a 55%, #cf7a33);
  border-color: #f6c88c;
  box-shadow: inset 0 1px #ffe6c2, inset 0 -2px #8d4a1a66, 0 0 12px #f29a4a40, 0 2px 2px #0b0811b3;
}

.tp-hud-overlay .tp-play-btn:hover {
  background: linear-gradient(#ffc983, #f0a356 55%, #d8853b);
  border-color: #ffd49c;
}

.tp-play-btn[data-playing='true']::before {
  content: '';
  width: 9px;
  height: 10px;
  border-inline: 3px solid currentColor;
}

.tp-play-btn[data-playing='false']::before {
  content: '';
  width: 8px;
  height: 10px;
  background: currentColor;
  clip-path: polygon(0 0, 100% 50%, 0 100%);
}

.tp-tempo,
.tp-range-wrap {
  display: flex;
  align-items: center;
  gap: 8px;
}

.tp-tempo-display {
  display: flex;
  align-items: center;
  gap: 5px;
  padding: 3px 0;
  color: #c9b3a2;
  font: 600 11px/1.1 var(--tp-ui);
  font-variant-numeric: tabular-nums;
}

.tp-bpm-val {
  color: #f3dcc3;
  font-size: 17px;
  font-weight: 650;
  font-variant-numeric: tabular-nums;
}

/* Beat LED: a banked ember between beats, flaring on each beat. */
.tp-beat-led {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #c06a2a;
  box-shadow: inset 0 -1px 2px #4a1f0a, 0 0 0 1px #151018, 0 0 5px #e8873a66;
}

.tp-beat-led[data-pulse='on'] {
  background: #ffb45e;
  box-shadow: inset 0 1px #ffe3bd, 0 0 0 1px #151018, 0 0 9px #ff9d45cc;
}

.tp-label {
  color: var(--tp-muted);
  font-size: 11px;
}

.tp-hud-overlay input[type='range'] {
  margin: 0;
  min-width: 0;
  accent-color: var(--tp-ivory);
  cursor: pointer;
}

.tp-hud-overlay :is(.tp-tempo, .tp-range-wrap, .tp-ch-settings) input[type='range'] {
  appearance: none;
  height: 16px;
  background: linear-gradient(#17121c 0 2px, #685965 2px 3px, #b0a29f64 3px 4px) center / 100% 4px no-repeat;
}

.tp-hud-overlay :is(.tp-tempo, .tp-range-wrap, .tp-ch-settings) input::-webkit-slider-thumb {
  appearance: none;
  width: 9px;
  height: 12px;
  border-radius: 2px;
  background: var(--tp-ceramic);
  box-shadow: 0 1px 2px #120e1b;
}

.tp-hud-overlay :is(.tp-tempo, .tp-range-wrap, .tp-ch-settings) input::-moz-range-thumb {
  width: 9px;
  height: 12px;
  border: 0;
  border-radius: 2px;
  background: var(--tp-ceramic);
  box-shadow: 0 1px 2px #120e1b;
}

.tp-tempo input {
  width: 60px;
}

.tp-range-wrap input {
  width: 64px;
}

.tp-hud-overlay .tp-scale {
  max-width: 154px;
}

.tp-hud-overlay .tp-templates {
  max-width: 150px;
}

/* aria-pressed only carries Play/Pause state; keep the ceramic cap instead of the pressed look. */
.tp-hud-overlay .tp-play-btn[aria-pressed='true'] {
  color: #2a1609;
  background-color: #e9984a;
  border-color: #f6c88c;
  box-shadow: inset 0 1px #ffe6c2, inset 0 -2px #8d4a1a66, 0 0 12px #f29a4a40, 0 2px 2px #0b0811b3;
}

/* Share (last key of the project cluster): amber outline on dark stone. */
.tp-project-controls > button:last-of-type {
  color: #f4b878;
  background-color: #2c2422;
  border-color: #c4844a;
  box-shadow: inset 0 1px #ffd9a81a, inset 0 0 8px #f09a4a1f, 0 2px 2px #0b0811b3;
}

.tp-project-controls > button:last-of-type:hover {
  color: #ffc98c;
  background-color: #3a2c26;
  border-color: #e0a060;
}

.tp-toast,
.tp-audio-status {
  position: absolute;
  z-index: 2;
  top: 10px;
  max-width: calc(100% - 24px);
  padding: 7px 10px;
  color: var(--tp-ivory);
  background: linear-gradient(155deg, #342c35, var(--tp-inset));
  border-radius: 3px;
  box-shadow: inset 0 1px #f2dccc26, 0 2px 5px #100b1480;
  font-size: 12px;
  pointer-events: none;
}

/* Status_Line: exactly one 18 px line; long text is cut with an ellipsis. Flat: no top-lip highlight. */
.tp-toast {
  left: 12px;
  box-shadow: 0 2px 5px #100b1480;
  height: 18px;
  padding-block: 0;
  line-height: 18px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.tp-audio-status {
  right: 12px;
}

.tp-toast[data-tone='error'] {
  color: #ffc7bf;
}

.tp-toolbar {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: 6px 16px;
  padding: 8px var(--tp-gutter);
  background: var(--tp-slate) var(--tp-face);
  box-shadow: inset 0 1px #c2afa028, inset 0 -3px #17131c, 0 4px 8px #110e184d;
}

.tp-toolbar > .tp-group {
  gap: 7px;
}

/* Dock: edit controls on the left, the camera + mixer rack fills the rest of the width. */
.tp-dock {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
}

.tp-dock > .tp-toolbar {
  grid-column: 1;
  grid-row: 1;
}

.tp-dock-rack {
  grid-column: 2 / -1;
  grid-row: 1;
  min-width: 0;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  align-content: start;
}

.tp-camera-controls {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  align-items: center;
  gap: 6px;
  color: var(--tp-text);
}

/*
 * Grid size: an axis mark beside a number well cut into the stone, like the selects. Before the
 * 540 px block on purpose, so its 44 px camera-cluster rule wins on phones. Clicking the mark
 * focuses the field, so the label is part of the hit area.
 */
.tp-grid-field {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 5px;
  color: var(--tp-text);
  font: 600 12px/1 var(--tp-ui);
}

.tp-hud-overlay .tp-grid-field input {
  width: 52px;
  min-height: 32px;
  margin: 0;
  padding: 4px 2px 4px 8px;
  font: 600 13px/1 var(--tp-ui);
  font-variant-numeric: tabular-nums;
  color: var(--tp-text);
  background: linear-gradient(#1b161e, #251f28);
  border: 1px solid #5d4f5c;
  border-radius: 6px;
  box-shadow: inset 0 2px 5px #0b0810b3, inset 0 -1px #ffffff1f;
}

.tp-hud-overlay .tp-grid-field input:hover {
  border-color: #8f7d8a;
}

.tp-toolbar .tp-label {
  display: none;
}

.tp-primary-tools {
  gap: 6px 10px;
}

.tp-critter-options {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 12px;
}

/* Rune keys: drawRune's dark carving on matte stone tinted with the slot colour, so it reads. */
.tp-hud-overlay .tp-toolbar .tp-swatch {
  --tp-key-face: var(--tp-rune-cut) center / 80% no-repeat,
    linear-gradient(145deg, #ffffff38, transparent 51%, #160c1f66),
    color-mix(in srgb, var(--tp-rune) 58%, #877b70);
  --tp-key-depth: inset 0 1px 1px #ffe8cf66, inset 0 -3px #20122466, 0 2px 2px #110c16b3;
  display: grid;
  justify-items: center;
  align-content: center;
  gap: 3px;
  width: 28px;
  min-height: 44px;
  padding: 0;
  border: 0;
  color: var(--tp-text);
  background: transparent;
  box-shadow: none;
  font-size: 12px;
  font-weight: 600;
  line-height: 1;
}

.tp-toolbar .tp-swatch::before {
  content: '';
  width: 25px;
  height: 25px;
  border: 1px solid #19121d;
  border-radius: 3px;
  background: var(--tp-key-face);
  box-shadow: var(--tp-key-depth);
}

.tp-hud-overlay .tp-toolbar .tp-swatch:hover {
  filter: brightness(1.14);
}

.tp-hud-overlay .tp-toolbar button[aria-pressed='true']:not(.tp-swatch) {
  color: #f7c993;
  background-color: #2b2321;
  border-color: #e0a060;
  box-shadow: inset 0 0 8px #f09a4a2e, 0 0 8px #f09a4a40;
}

.tp-toolbar .tp-swatch[aria-pressed='true'] {
  outline: 2px solid var(--tp-text);
  outline-offset: 1px;
}

.tp-toolbar .tp-swatch[aria-pressed='true']:focus-visible {
  outline-offset: 3px;
  outline-color: var(--tp-amber);
}

.tp-mixer-tools {
  display: flex;
  gap: 6px;
  grid-column: 3;
  justify-self: end;
}

.tp-hud-overlay .tp-mixer-toggle {
  display: inline-flex;
  justify-content: center;
  align-items: center;
  gap: 8px;
  color: var(--tp-ivory);
  padding-inline: 12px;
}

.tp-hud-overlay .tp-mixer-toggle[aria-expanded='true'] {
  border-color: #877780;
  background-color: #473944;
  box-shadow: var(--tp-well);
}

.tp-mixer-toggle::after {
  content: '';
  width: 6px;
  height: 6px;
  border-right: 1px solid currentColor;
  border-bottom: 1px solid currentColor;
  transform: rotate(225deg);
}

.tp-mixer-toggle[aria-expanded='true']::after {
  transform: rotate(45deg);
}

/* Outer mixer box: picker row, then the rail. [hidden] (0,2,0) still beats this display. */
.tp-mixer {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
  padding: 9px var(--tp-gutter) 15px;
}

/* The four stones. Desktop: one row of four; under 849 px it becomes a scroll rail. */
.tp-ch-rail {
  flex: 1 1 auto;
  min-width: 0;
  min-height: 0;
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: clamp(10px, 1.4vw, 22px);
}

/* Channel picker: phones and tablets only. */
.tp-ch-picker {
  display: none;
}

.tp-ch-strip {
  --tp-stone-profile: shape(
    from 0 100%,
    vline to 56px,
    curve to 15% 34px with 0 44px / 6% 34px,
    curve to 50% 0 with 23% 13px / 35% 0,
    curve to 85% 34px with 65% 0 / 77% 13px,
    curve to 100% 56px with 94% 34px / 100% 44px,
    vline to 100%,
    close
  );
  position: relative;
  isolation: isolate;
  min-width: 0;
  --tp-stone-padding: clamp(12px, 1.35vw, 20px);
  padding: 17px calc(var(--tp-stone-padding) + 5px) 20px var(--tp-stone-padding);
  transition: filter 160ms ease-out;
}

.tp-ch-strip::before,
.tp-ch-strip::after {
  content: '';
  position: absolute;
  border-radius: 50% 50% 2px 2px / 56px 56px 2px 2px;
  clip-path: var(--tp-stone-profile);
  pointer-events: none;
}

.tp-ch-strip::before {
  z-index: -2;
  inset: 0;
  background:
    linear-gradient(180deg, transparent calc(100% - 10px), #17131cd4),
    linear-gradient(120deg, #aca09b, #73636d 33%, #4c404e 57%, #302635);
}

.tp-ch-strip::after {
  z-index: -1;
  inset: 2px 7px 9px 2px;
  background:
    radial-gradient(ellipse at 12% 14%, #e3b9942a, transparent 70%),
    linear-gradient(158deg, #4b424de5, #332d38f0 61%, #2c2630f0),
    var(--tp-grain) center / 94px #302b37;
  box-shadow: inset 1px 0 #bcaeb26b, inset -1px 0 #100a18ba, inset 0 -2px #201821;
}

.tp-ch-head {
  display: grid;
  justify-items: center;
  grid-template-rows: 4px auto 1rem;
  gap: 2px;
  min-width: 0;
  margin-bottom: 4px;
}

.tp-ch-head h2 {
  margin: 0;
  font: inherit;
}

.tp-ch-signal {
  width: 19px;
  height: 5px;
  border-radius: 3px;
  background: linear-gradient(#2015239c, transparent), var(--tp-ch-accent);
  box-shadow: 0 0 0 1px #241a27, inset 0 -1px #fff4e15e;
  opacity: 0.58;
}

.tp-ch-status {
  color: #ede5df;
  font-size: 10px;
  font-weight: 550;
  line-height: 1rem;
}

[data-state='muted'] .tp-ch-status {
  color: #ffb1a9;
}

[data-state='solo'] .tp-ch-status {
  color: #ffdb9b;
}

:is([data-state='muted'], [data-state='suppressed']) .tp-ch-signal {
  opacity: 0.18;
}

[data-state='solo'] .tp-ch-signal {
  opacity: 1;
}

/*
 * Carved title: stone-toned fill, a dark cut above and a lit lip below, so the letters read as cut
 * into the slab. The accent only tints the fill and adds a faint halo.
 */
.tp-hud-overlay .tp-ch-title {
  position: relative;
  min-height: 32px;
  padding: 0 8px;
  font: 600 clamp(20px, 2.05vw, 28px)/1 var(--tp-display);
  letter-spacing: 0.065em;
  color: color-mix(in srgb, var(--tp-ch-accent) 22%, #d6ccc8);
  text-shadow: 0 -1px 0 #0c090f, 0 1px 0 #ffffff38, 0 0 14px color-mix(in srgb, var(--tp-ch-accent) 28%, transparent);
  background: transparent;
  border-color: transparent;
  box-shadow: none;
}

.tp-hud-overlay .tp-ch-title:hover {
  color: color-mix(in srgb, var(--tp-ch-accent) 40%, #f0e8e4);
  background: transparent;
  border-color: transparent;
}

/* Muted: the whole card dims. Solo: it glows. The per-note flash needs a JS hook (see the PR notes). */
.tp-ch-strip[data-state='muted'] {
  filter: brightness(0.6) saturate(0.45);
}

.tp-ch-strip[data-state='solo'] {
  filter: drop-shadow(0 0 12px color-mix(in srgb, var(--tp-ch-accent) 55%, transparent));
}

.tp-ch-actions {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr)) minmax(0, 1.6fr);
  gap: 6px;
  margin-top: 8px;
}

.tp-hud-overlay .tp-ch-btn {
  min-height: 30px;
  padding: 0 3px;
  font-size: 11px;
  font-weight: 580;
  background-color: #3a303d;
  border-color: #685765;
}

.tp-hud-overlay .tp-ch-actions .tp-ch-btn:not([aria-pressed='true']) {
  color: var(--tp-mixer-text);
}

.tp-hud-overlay .tp-ch-btn:hover {
  border-color: #a08e96;
  background-color: #51424d;
}

.tp-ch-audition::before {
  content: '';
  display: inline-block;
  width: 6px;
  height: 8px;
  margin-right: 5px;
  background: var(--tp-ch-accent);
  clip-path: polygon(0 0, 100% 50%, 0 100%);
}

.tp-hud-overlay .tp-ch-mute[aria-pressed='true'] {
  background: linear-gradient(#efb2a8, #c77e72);
  border-color: #f6b9ae;
  color: #2f1314;
}

.tp-hud-overlay .tp-ch-solo[aria-pressed='true'] {
  background: linear-gradient(#f1d5a8, #c69861);
  border-color: #f4d7a2;
  color: #2a1d0e;
}

.tp-ch-body {
  display: grid;
  grid-template-columns: 42px minmax(0, 1fr);
  gap: 10px;
}

.tp-ch-settings {
  display: grid;
  align-content: space-between;
  gap: 4px;
  min-width: 0;
}

.tp-hud-overlay .tp-ch-select.well {
  width: 100%;
  min-height: 28px;
  padding-inline: 9px;
  color: var(--tp-mixer-text);
  font-size: 12px;
}

.tp-ch-octave,
.tp-ch-instrument {
  font-size: 11px;
  font-weight: 560;
  color: var(--tp-mixer-label);
  text-shadow: 0 1px 0 #0c090f99;
}

.tp-ch-instrument {
  display: grid;
  gap: 5px;
}

.tp-ch-octave {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}

.tp-hud-overlay .tp-ch-oct {
  min-height: 26px;
  padding: 2px 5px;
  color: var(--tp-mixer-text);
  font: 550 12px/1 var(--tp-ui);
  font-variant-numeric: tabular-nums;
}

.tp-hud-overlay .tp-ch-oct:disabled {
  color: var(--tp-muted);
  background-color: #2c2630;
  cursor: default;
}

.tp-ch-slider {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) 4ch;
  align-items: center;
  gap: 7px;
  color: var(--tp-mixer-label);
  font-size: 11px;
  font-weight: 560;
  text-shadow: 0 1px 0 #0c090f99;
}

.tp-ch-slider input {
  width: 100%;
}

.tp-ch-value {
  color: var(--tp-mixer-text);
  font: 600 11px/1.2 var(--tp-ui);
  font-variant-numeric: tabular-nums;
  text-align: right;
}

.tp-ch-fader {
  grid-template: auto 1fr auto / 1fr;
  gap: 5px;
  justify-items: center;
}

.tp-ch-fader input {
  align-self: stretch;
  writing-mode: vertical-lr;
  direction: rtl;
  appearance: none;
  width: 40px;
  height: 86px;
  touch-action: none;
  background:
    repeating-linear-gradient(to bottom, #94838d 0 1px, #231b27 1px 2px, transparent 2px 10px) left 3px center / 5px 81% no-repeat,
    repeating-linear-gradient(to bottom, #94838d 0 1px, #231b27 1px 2px, transparent 2px 10px) right 3px center / 5px 81% no-repeat,
    linear-gradient(90deg, #746371, #211522 16%, #100b16 65%, #a28a91) center / 9px 100% no-repeat;
  border: 0;
  --tp-fader-cap: linear-gradient(#ebd9c9 0 2px, #b3a0aa 2px 4px, #594753 4px 5px, var(--tp-ch-accent) 5px 7px, #a38e97 7px 10px, #5d4957 10px);
}

/*
 * Vertical fader: writing-mode turns the range upright (Chromium 121+, Firefox 120+, Safari 17.4+),
 * so height is the track length; direction: rtl puts the minimum at the bottom. No rotate() hack.
 * Older Firefox reads the orient="vertical" attribute set in dawMixer.ts; older WebKit falls back
 * to the native slider-vertical, which already runs bottom-to-top, so direction is reset there.
 */
@supports not (writing-mode: vertical-lr) {
  .tp-ch-fader input {
    direction: ltr;
    -webkit-appearance: slider-vertical;
    appearance: slider-vertical;
  }
}

.tp-ch-fader input::-webkit-slider-thumb {
  appearance: none;
  width: 25px;
  height: 13px;
  background: var(--tp-fader-cap);
  border: 1px solid #c4adb3;
  border-radius: 3px;
  box-shadow: 0 3px 3px #100a16b3;
}

.tp-ch-fader input::-moz-range-thumb {
  width: 23px;
  height: 11px;
  background: var(--tp-fader-cap);
  border: 1px solid #c4adb3;
  border-radius: 3px;
  box-shadow: 0 3px 3px #100a16b3;
}

.tp-popover {
  position: absolute;
  z-index: 3;
  width: 244px;
  padding: 8px 10px;
  display: flex;
  flex-direction: column;
  gap: 5px;
  background: var(--tp-slate) var(--tp-face);
  border: 1px solid var(--tp-edge);
  border-radius: 4px;
  box-shadow: var(--tp-housing);
}

.tp-popover-head,
.tp-popover-row,
.tp-popover-dirs {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 4px;
}

.tp-popover-title {
  font-weight: 650;
}

.tp-hud-overlay .tp-popover button {
  min-height: 26px;
  padding: 2px 6px;
}

.tp-welcome {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 4px 16px;
  padding: 4px var(--tp-gutter) 8px;
  color: var(--tp-muted);
}

.tp-welcome p {
  margin: 0;
  text-align: center;
}

.tp-start-actions {
  display: flex;
  gap: 8px;
}

@media (min-width: 1200px) and (max-height: 800px) {
  .tp-hud-overlay {
    grid-template-rows: auto minmax(210px, 1fr) auto;
  }
}

.tp-dialog {
  width: min(var(--tp-dialog-width, 664px), calc(100% - 24px));
  max-height: calc(100dvh - 24px);
  margin: auto;
  padding: 0;
  color: var(--tp-text);
  background: var(--tp-slate) var(--tp-face);
  border: 1px solid var(--tp-edge);
  border-radius: 6px;
  box-shadow: var(--tp-housing), 0 12px 32px #08060bd9;
  font-size: 15px;
  line-height: 1.45;
  overflow: auto;
  overscroll-behavior: contain;
}

.tp-dialog::backdrop {
  background: #0a0910bf;
}

.tp-dialog-header {
  position: sticky;
  top: 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 24px;
  background: var(--tp-slate) var(--tp-face);
  box-shadow: inset 0 -1px var(--tp-edge);
}

.tp-dialog-header h2 {
  margin: 0;
  color: var(--tp-ivory);
  font: 600 clamp(19px, 3vw, 25px)/1.2 var(--tp-display);
}

.tp-dialog-header button {
  min-width: 52px;
  min-height: 44px;
}

.tp-guide-body {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 24px;
  padding: 20px 24px 24px;
}

.tp-guide-body h3 {
  margin: 0 0 8px;
  color: var(--tp-amber);
  font-size: 17px;
  font-weight: 600;
}

.tp-guide-body :is(ol, dl) {
  margin: 0;
}

.tp-guide-body ol {
  padding-inline-start: 20px;
}

.tp-guide-body :is(li + li, dd + dt) {
  margin-block-start: 8px;
}

.tp-guide-body :is(dt, strong) {
  font-weight: 600;
}

.tp-guide-body dd {
  margin: 0;
  color: var(--tp-muted);
}

.tp-share-dialog {
  --tp-dialog-width: 520px;
}

.tp-share-body {
  display: grid;
  gap: 8px;
  padding: 20px 24px 16px;
}

.tp-share-body label {
  font-weight: 600;
}

.tp-share-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 8px;
}

.tp-share-row input {
  width: 100%;
  min-width: 0;
  padding: 8px 10px;
  font: inherit;
  font-size: 16px;
  color: var(--tp-ivory);
  background: var(--tp-inset);
  border: 1px solid var(--tp-edge);
  border-radius: 4px;
  box-shadow: var(--tp-well);
}

.tp-share-row button {
  min-height: 44px;
  white-space: nowrap;
}

.tp-share-status {
  min-height: 1.45em;
  margin: 0;
  color: var(--tp-muted);
}

.tp-preset-dialog {
  --tp-dialog-width: 520px;
}

.tp-preset-body {
  display: grid;
  gap: 8px;
  padding: 16px 24px 20px;
}

.tp-preset-body label {
  font-weight: 600;
}

.tp-preset-body input {
  width: 100%;
  min-width: 0;
  min-height: 44px;
  padding: 7px 9px;
  border: 1px solid var(--tp-edge);
  border-radius: 4px;
  color: var(--tp-text);
  background: var(--tp-inset);
  font: inherit;
  font-size: 16px;
}

.tp-preset-body button,
.tp-preset-body input::file-selector-button {
  min-height: 44px;
  justify-self: start;
}

.tp-preset-preview,
.tp-preset-export-option {
  display: grid;
  gap: 6px;
  padding: 12px;
  border-radius: 4px;
  background: var(--tp-inset);
}

.tp-preset-preview :is(h3, p, dl, dd),
.tp-preset-export-option p,
.tp-preset-status {
  margin: 0;
}

.tp-preset-preview h3 {
  color: var(--tp-ivory);
  font-size: 16px;
}

.tp-preset-preview dl {
  display: grid;
  grid-template-columns: auto 1fr;
  gap: 2px 16px;
}

.tp-preset-status {
  color: var(--tp-muted);
}

.tp-preset-status:empty {
  display: none;
}

.tp-notes-dialog {
  --tp-dialog-width: 600px;
}

.tp-notes-body {
  display: grid;
  gap: 12px;
  padding: 16px 24px 24px;
}

.tp-notes-channel {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.tp-notes-channel select {
  min-height: 44px;
  font-size: 16px;
}

.tp-notes-instrument {
  margin: 0;
  color: var(--tp-muted);
}

.tp-notes-list {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 4px 16px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.tp-notes-list li {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) minmax(auto, 48%);
  align-items: center;
  gap: 8px;
  min-height: 38px;
  padding: 5px 8px;
  border-radius: 4px;
  background: var(--tp-inset);
}

.tp-notes-symbol {
  width: 26px;
  height: 26px;
  border-radius: 3px;
  background:
    var(--tp-note-mask) center / 84% no-repeat,
    color-mix(in srgb, var(--tp-note-color) 56%, #655a50);
  box-shadow: var(--tp-cap-shadow);
}

.tp-notes-list strong {
  color: var(--tp-ivory);
  font-variant-numeric: tabular-nums;
  text-align: right;
}

@media (max-width: 580px) {
  .tp-dialog-header {
    padding-inline: 16px;
  }

  .tp-guide-body {
    grid-template-columns: 1fr;
    gap: 16px;
    padding: 16px;
  }

  .tp-share-body,
  .tp-notes-body,
  .tp-preset-body {
    padding-inline: 16px;
  }

  .tp-notes-list {
    grid-template-columns: 1fr;
  }
}

/* Desktop: a stone left panel holds the tools, the 4x2 rune keys and the Mixer toggle. */
@media (min-width: 1200px) {
  .tp-dock {
    grid-template-columns: clamp(280px, 19vw, 360px) minmax(0, 1fr);
  }

  .tp-hud-overlay .tp-toolbar {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 16px;
    padding: 16px 16px 14px;
    background:
      linear-gradient(160deg, #ffffff10, transparent 45%, #00000047),
      var(--tp-stone-tex) 0 0 / 384px,
      #615a6a;
    background-blend-mode: normal, multiply, normal;
    box-shadow: inset 0 0 0 1px #0d0a10, inset 1px 1px #ffffff14, inset 0 14px 22px #00000040, inset 0 -3px #141017, 4px 0 10px #0000004d;
  }

  .tp-primary-tools {
    flex-wrap: nowrap;
    justify-content: center;
  }

  .tp-hud-overlay .tp-toolbar > .tp-group {
    display: grid;
    grid-template-columns: repeat(4, 44px);
    gap: 12px 10px;
    justify-content: center;
  }

  .tp-hud-overlay .tp-toolbar .tp-swatch {
    width: 44px;
    height: 44px;
    min-height: 44px;
    gap: 0;
    /*
     * The approved preview's stone face, tinted with the slot colour under the carving. The dark
     * foot keeps the note label readable on the lighter stone.
     */
    background:
      linear-gradient(to top, #1b161cb3, transparent 38%),
      radial-gradient(circle at 50% 36%, color-mix(in srgb, var(--tp-rune) 46%, transparent), transparent 78%),
      linear-gradient(160deg, #877b70, #685c59 43%, #3e363d);
    border: 1px solid color-mix(in srgb, var(--tp-rune) 50%, #1a141c);
    border-radius: 8px;
    box-shadow: inset 0 1px #ffffff1f, inset 0 0 14px color-mix(in srgb, var(--tp-rune) 36%, transparent), 0 0 12px color-mix(in srgb, var(--tp-rune) 34%, transparent), 0 2px 3px #0b0811b3;
    text-shadow: 0 1px 2px #0d0a10;
  }

  /* The carving fills the top 30 px; its box's empty margin spaces it from the 12 px note label. */
  .tp-toolbar .tp-swatch::before {
    width: 30px;
    height: 30px;
    border: 0;
    background: var(--tp-rune-cut) center / 100% no-repeat;
    box-shadow: none;
  }

  .tp-hud-overlay .tp-toolbar .tp-swatch[aria-pressed='true'] {
    outline: 2px solid var(--tp-amber);
    outline-offset: 3px;
    box-shadow: inset 0 1px #ffffff1f, inset 0 0 14px color-mix(in srgb, var(--tp-rune) 44%, transparent), 0 0 16px color-mix(in srgb, var(--tp-rune) 50%, transparent), 0 2px 3px #0b0811b3;
  }

  .tp-hud-overlay .tp-mixer-toggle {
    min-width: 96px;
  }

  .tp-critter-options {
    flex-direction: column;
    align-items: center;
  }

  .tp-camera-controls {
    padding: 9px var(--tp-gutter) 0 16px;
  }

  .tp-dock-rack > .tp-mixer {
    padding-inline-start: 16px;
  }

  /* Stones keep a tombstone width on wide screens and sit centred in the rack. */
  .tp-ch-rail {
    grid-template-columns: repeat(4, minmax(0, 340px));
    justify-content: center;
  }

  .tp-hud-overlay .tp-ch-title {
    font-size: clamp(18px, 1.5vw, 22px);
  }
}


/* Narrower screens: the rack drops under the toolbar; the camera cluster is a column beside the mixer. */
@media (max-width: 1199px) {
  .tp-dock > .tp-toolbar {
    grid-column: 1 / -1;
  }

  .tp-dock-rack {
    grid-column: 1 / -1;
    grid-row: 2;
    grid-template-columns: minmax(0, 1fr) auto;
  }

  .tp-dock-rack > .tp-mixer {
    grid-column: 1;
    grid-row: 1;
    padding-inline-end: 8px;
  }

  .tp-camera-controls {
    grid-column: 2;
    grid-row: 1;
    flex-direction: column;
    flex-wrap: nowrap;
    align-items: stretch;
    padding: 9px var(--tp-gutter) 9px 0;
  }

  /*
   * Mixer closed: the cluster lies flat instead of standing as a column. 3D Tilt, Freecam and the
   * two grid fields need about 300 px at 390 px wide; wrapping keeps narrower screens unscrolled.
   */
  .tp-dock-rack:has(> .tp-mixer[hidden]) .tp-camera-controls {
    flex-direction: row;
    flex-wrap: wrap;
  }
}

@media (max-width: 1050px) {
  .tp-top-hud {
    grid-template-columns: auto 1fr;
    padding-block: 8px;
  }

  .tp-transport {
    grid-column: 1 / -1;
    grid-row: 2;
  }

  .tp-project-controls {
    grid-column: 2;
  }
}

@media (max-width: 849px) {
  /* The rail bleeds to the mixer edges, so the inline padding moves from the box to its rows. */
  .tp-mixer,
  .tp-dock-rack > .tp-mixer {
    padding-inline: 0;
  }

  .tp-ch-rail {
    grid-template-columns: none;
    grid-auto-flow: column;
    grid-auto-columns: clamp(220px, 79%, 315px);
    padding-inline: var(--tp-gutter) 8px;
    overflow-x: auto;
    overscroll-behavior-inline: contain;
    scroll-snap-type: inline mandatory;
    scroll-padding-inline: var(--tp-gutter) 8px;
    scrollbar-width: thin;
    scrollbar-color: #746b7b #17151e;
  }

  .tp-ch-strip {
    scroll-snap-align: start;
  }

  .tp-ch-picker {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 4px;
    padding-inline: var(--tp-gutter) 8px;
  }

  .tp-hud-overlay .tp-ch-pick {
    min-width: 44px;
    min-height: 44px;
    padding: 0 4px;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
    color: var(--tp-text);
    background-color: var(--tp-face);
    font-size: 12px;
    font-weight: 600;
  }

  /* Current stone: the channel accent as border and a 3 px underline; the amber focus ring stays. */
  .tp-hud-overlay .tp-ch-pick[aria-current='true'] {
    color: var(--tp-ivory);
    border-color: var(--tp-ch-accent);
    box-shadow: inset 0 -3px var(--tp-ch-accent), 0 0 6px color-mix(in srgb, var(--tp-ch-accent) 40%, transparent);
  }
}

@media (max-width: 640px) {
  .tp-toolbar {
    grid-template-columns: minmax(0, 1fr) auto;
  }

  .tp-toolbar > :is(.tp-group, .tp-critter-options) {
    grid-column: 1 / -1;
    grid-row: 2;
  }

  .tp-toolbar > .tp-group {
    display: grid;
    grid-template-columns: repeat(8, minmax(0, 1fr));
    gap: 3px;
  }

  .tp-hud-overlay .tp-toolbar .tp-swatch {
    width: 100%;
  }

  .tp-mixer-tools {
    grid-column: 2;
    grid-row: 1;
  }

  .tp-critter-options {
    gap: 4px 8px;
  }
}

@media (max-width: 540px) {
  /*
   * 390x844 budget with the mixer open: header 100 (4 + 44 + 4 + 44 + 4), toolbar 100 with runes or
   * 148 with critter options on two lines (4 + 44 + 4 + 92 + 4), rack = mixer 287 (34dvh, inside
   * 285-300) with the camera column beside it, so the Stage gets 357 or 309 px, never under 303.
   */
  .tp-hud-overlay {
    grid-template-rows: auto minmax(303px, 1fr) auto;
  }

  .tp-top-hud {
    padding-block: 4px;
    gap: 4px;
  }

  .tp-toolbar {
    padding-block: 4px;
    row-gap: 4px;
  }

  /* Eight rune keys share 366 px: no gap keeps each hit area 45.75 px wide. */
  .tp-toolbar > .tp-group {
    column-gap: 0;
  }

  /*
   * Mixer 285-300 px (border-box) = 4 + 44 picker + 4 gap + rail + 6, so the rail gets 227-242 px.
   * Compact stone = 6 + 44 head + 120 body + 4 + 44 actions + 6 = 224 px, 3 px under the minimum.
   */
  .tp-mixer {
    height: clamp(285px, 34vh, 300px);
    height: clamp(285px, 34dvh, 300px);
    padding-block: 4px 6px;
  }

  /* Phones navigate with the picker; an in-flow scrollbar would eat the rail's vertical budget. */
  .tp-ch-rail {
    scrollbar-width: none;
  }

  .tp-ch-rail::-webkit-scrollbar {
    display: none;
  }

  .tp-camera-controls {
    padding-block: 4px 6px;
  }

  .tp-ch-strip {
    padding-block: 6px;
  }

  /*
   * Head is one 44 px row: the status sits in the title's bottom 12 px (the title padding keeps the
   * glyph and glow above it), and the signal pip moves into the arch apex in the stone's top padding.
   * The status lets taps through, so the title keeps its full 44 px hit area.
   */
  .tp-ch-head {
    grid-template-rows: 44px;
    gap: 0;
    margin-bottom: 0;
  }

  .tp-ch-head > * {
    grid-area: 1 / 1;
  }

  .tp-ch-signal {
    position: absolute;
    top: 1px;
    left: 50%;
    translate: -50% 0;
  }

  .tp-ch-head .tp-ch-status {
    align-self: end;
    line-height: 12px;
    pointer-events: none;
  }

  .tp-hud-overlay .tp-ch-title {
    padding-bottom: 12px;
  }

  .tp-hud-overlay .tp-ch-title::before {
    inset: 2px -6px 14px;
  }

  /* Body 120 = settings 44 instrument + 44 octave + 28 reverb + 2 x 2 gap; the fader column is 118. */
  .tp-ch-settings {
    gap: 2px;
  }

  .tp-ch-actions {
    margin-top: 4px;
  }

  /* The select keeps its aria-label and tooltip; only the visible word goes. */
  .tp-ch-instrument {
    gap: 0;
    font-size: 0;
  }

  .tp-brand {
    font-size: 23px;
  }

  /* Lift the header above the Stage's toast (z 2) so the More sheet covers it; the start card (z 4) stays on top. */
  .tp-top-row {
    z-index: 3;
  }

  .tp-top-hud {
    position: relative;
  }

  .tp-hud-overlay .tp-more {
    display: inline-flex;
    justify-content: center;
    align-items: center;
    grid-column: 2;
    grid-row: 1;
    justify-self: end;
    min-width: 44px;
    min-height: 44px;
    color: var(--tp-ivory);
  }

  .tp-hud-overlay .tp-more[aria-expanded='true'] {
    border-color: #877780;
    background-color: #473944;
    box-shadow: var(--tp-well);
  }

  /* Phones: the same projectGroup node becomes a sheet under the header, shown only while More is open. */
  .tp-top-hud #tp-project-group {
    display: none;
    position: absolute;
    z-index: 1;
    grid-column: auto;
    grid-row: auto;
    top: 100%;
    left: 0;
    right: 0;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: 6px;
    padding: 8px var(--tp-gutter) 10px;
    color: var(--tp-text);
    background: var(--tp-slate) var(--tp-face);
    box-shadow: var(--tp-housing);
  }

  .tp-top-hud[data-more-open='true'] #tp-project-group {
    display: flex;
  }

  .tp-transport {
    display: grid;
    grid-template-columns: auto minmax(65px, 0.8fr) minmax(85px, 1.4fr) auto;
    gap: 6px;
  }

  .tp-hud-overlay :is(.tp-transport, .tp-project-controls, .tp-toolbar, .tp-start-actions) :is(button, select),
  .tp-hud-overlay :is(.tp-ch-btn, .tp-ch-select, .tp-ch-oct, .tp-ch-title, .tp-more) {
    min-height: 44px;
  }

  .tp-hud-overlay .tp-toolbar button,
  .tp-hud-overlay .tp-more {
    min-width: 44px;
  }

  .tp-hud-overlay .tp-camera-controls :is(button, select, input) {
    min-width: 44px;
    min-height: 44px;
  }

  /* iOS Safari zooms the page into a field under 16 px on focus; 52 px still fits "32". */
  .tp-hud-overlay .tp-grid-field input {
    font-size: 16px;
  }

  .tp-hud-overlay .tp-play-btn {
    min-width: 0;
    padding-inline: 7px;
  }

  .tp-tempo,
  .tp-range-wrap {
    flex-direction: column;
    gap: 2px;
  }

  .tp-tempo input,
  .tp-range-wrap input {
    width: 100%;
  }

  .tp-range-wrap {
    width: 48px;
  }

  .tp-tempo-display {
    padding: 0;
  }

  .tp-bpm-val {
    font-size: 15px;
  }

  .tp-project-controls {
    gap: 4px;
  }

  .tp-toolbar .tp-swatch[aria-pressed='true'] {
    outline: none;
  }

  .tp-toolbar .tp-swatch[aria-pressed='true']::before {
    outline: 2px solid var(--tp-text);
    outline-offset: 2px;
  }

  .tp-hud-overlay .tp-toolbar .tp-swatch:focus-visible {
    outline: 2px solid var(--tp-amber);
    outline-offset: 0;
  }

  .tp-ch-body {
    grid-template-columns: 44px minmax(0, 1fr);
  }

  .tp-ch-fader input {
    width: 44px;
    height: 84px;
  }

  .tp-hud-overlay .tp-ch-settings input[type='range'] {
    height: 28px;
  }

  .tp-audio-status {
    top: auto;
    bottom: 10px;
  }
}

@media (max-width: 370px) {
  .tp-toolbar,
  .tp-primary-tools,
  .tp-primary-tools .tp-group {
    gap: 4px;
  }

  .tp-hud-overlay .tp-toolbar :is(button, .tp-mixer-toggle),
  .tp-hud-overlay .tp-project-controls button {
    padding-inline: 6px;
  }
}

/* ---- Stone UI: slab cards, wells and chips ---- */
.tp-hud-overlay {
  --tp-muted: #d9d2db;
}

.tp-hud-overlay .tp-toolbar [hidden] {
  display: none;
}

/* Card face: the stone.svg relief multiplied over a mid-grey base, lit from the upper left. */
.tomb::after {
  background:
    linear-gradient(158deg, #ffffff14, transparent 42%, #0000004d),
    var(--tp-stone-tex) 0 0 / 384px,
    #615a6a;
  background-blend-mode: normal, multiply, normal;
  box-shadow: inset 1px 0 #cbbfd06b, inset -1px 0 #100a18ba, inset 0 1px #e6dbe83d, inset 0 -2px #201821;
}

/* The voice is sounding: dawMixer sets .playing for the length of the note flash. */
.tomb.playing {
  filter: drop-shadow(0 0 14px color-mix(in srgb, var(--tp-ch-accent) 70%, transparent));
}

/* Well: a recessed pocket for selects and control groups. */
.tp-hud-overlay .well {
  background: linear-gradient(#1b161e, #251f28);
  border: 1px solid #120e15;
  border-radius: 8px;
  box-shadow: inset 0 2px 5px #0b0810b3, inset 0 -1px #ffffff1f, 0 1px #ffffff14;
}

.tp-hud-overlay select.well {
  color: var(--tp-text);
  padding-inline: 8px;
}

.tp-ch-controls {
  padding: 8px 10px;
}

/* Chip: a small raised stone key (Mute, Solo, Audition, the left-panel tools). */
.tp-hud-overlay .chip,
.tp-hud-overlay .tp-toolbar button:not(.tp-swatch),
.tp-hud-overlay .tp-camera-controls button {
  color: #efe6e3;
  background: linear-gradient(#3d353f, #2a242c);
  border: 1px solid #5d4f5c;
  border-radius: 6px;
  box-shadow: inset 0 1px #ffffff26, inset 0 -2px #00000066, 0 2px 2px #0b0811b3;
}

.tp-hud-overlay .chip:hover,
.tp-hud-overlay .tp-toolbar button:not(.tp-swatch):hover,
.tp-hud-overlay .tp-camera-controls button:hover {
  background: linear-gradient(#4a404c, #342d37);
  border-color: #8f7d8a;
}

.tp-hud-overlay .tp-camera-controls button[aria-pressed='true'] {
  color: #f7c993;
  border-color: #e0a060;
  box-shadow: inset 0 0 8px #f09a4a2e, 0 0 8px #f09a4a40;
}

.tp-hint {
  display: none;
}

.tp-panel-foot {
  display: contents;
}

/* Phones and tablets: the instrument well and the controls dissolve into the compact body grid. */
@media (max-width: 849px) {
  .tp-ch-body {
    gap: 4px 10px;
    align-content: space-between;
  }

  .tp-ch-controls,
  .tp-ch-settings {
    display: contents;
  }

  .tp-ch-instrument {
    grid-column: 2;
    grid-row: 1;
  }

  .tp-ch-body .tp-ch-fader {
    grid-column: 1;
    grid-row: 1 / 4;
  }

  .tp-ch-octave {
    grid-column: 2;
    grid-row: 2;
  }

  .tp-ch-body .tp-ch-slider:not(.tp-ch-fader) {
    grid-column: 2;
    grid-row: 3;
  }
}

/* Desktop cards: icon, then a name plate, an instrument well, a controls well and the chip row. */
@media (min-width: 850px) {
  .tp-ch-head {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 6px;
    margin-bottom: 8px;
  }

  .tp-ch-head .tp-ch-signal {
    order: -1;
  }

  .tp-ch-head::before {
    content: '';
    width: 38px;
    height: 38px;
    background: color-mix(in srgb, var(--tp-ch-accent) 62%, #d9d0cc);
    -webkit-mask: var(--tp-ch-icon) center / contain no-repeat;
    mask: var(--tp-ch-icon) center / contain no-repeat;
    filter: drop-shadow(0 -1px 0 #0e0a12) drop-shadow(0 1px 0 #ffffff33);
  }

  .tomb[data-type='ghost'] {
    --tp-ch-icon: url('${ICON_ROOT}ghost.svg');
  }

  .tomb[data-type='pumpkin'] {
    --tp-ch-icon: url('${ICON_ROOT}pumpkin.svg');
  }

  .tomb[data-type='bat'] {
    --tp-ch-icon: url('${ICON_ROOT}bat.svg');
  }

  .tomb[data-type='spider'] {
    --tp-ch-icon: url('${ICON_ROOT}spider.svg');
  }

  /* Name plate: a recessed stone tablet under the icon. */
  .tp-hud-overlay .tomb-title {
    min-height: 34px;
    padding: 4px 22px;
    background:
      linear-gradient(#00000059, #0000002e),
      var(--tp-stone-tex) 0 0 / 384px,
      #4f4959;
    background-blend-mode: normal, multiply, normal;
    border: 1px solid #14101a;
    border-radius: 6px;
    box-shadow: inset 0 2px 4px #0000009e, 0 1px #ffffff26;
  }

  .tp-hud-overlay .tomb-title:hover {
    background:
      linear-gradient(#00000047, #00000024),
      var(--tp-stone-tex) 0 0 / 384px,
      #5a5367;
    background-blend-mode: normal, multiply, normal;
    border-color: #14101a;
  }

  .tp-ch-body {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .tp-ch-controls {
    display: grid;
    grid-template-columns: 42px minmax(0, 1fr);
    gap: 10px;
  }

  .tp-ch-settings {
    align-content: space-between;
  }
}

/* Left panel: the rune tray is a well, with the hint line and the bottom row under it. */
@media (min-width: 1200px) {
  .tp-hud-overlay .tp-toolbar > .tp-group {
    padding: 12px;
    background: linear-gradient(#1b161e, #251f28);
    border: 1px solid #120e15;
    border-radius: 10px;
    box-shadow: inset 0 2px 5px #0b0810b3, inset 0 -1px #ffffff1f, 0 1px #ffffff14;
  }

  .tp-hint {
    display: block;
    margin: 0;
    max-width: 100%;
    text-align: center;
    color: #e9e2e6;
    font: 500 12px/1.35 var(--tp-ui);
    text-shadow: 0 1px #0c090f99;
  }

  .tp-panel-foot {
    display: flex;
    justify-content: center;
    flex-wrap: wrap;
    gap: 8px;
    margin-top: auto;
  }
}
/*
 * Mixer closed (wide screens): the panel centres its controls in one band, and the camera cluster
 * (Freecam and the grid size) stands as a column at the band's right edge.
 */
@media (min-width: 1200px) {
  .tp-dock:has(.tp-mixer[hidden]) {
    grid-template-columns: minmax(0, 1fr) auto;
  }

  .tp-dock:has(.tp-mixer[hidden]) .tp-dock-rack {
    align-content: center;
  }

  .tp-dock:has(.tp-mixer[hidden]) .tp-camera-controls {
    flex-direction: column;
    align-items: stretch;
    padding: 12px var(--tp-gutter) 12px 16px;
  }

  .tp-hud-overlay .tp-dock:has(.tp-mixer[hidden]) .tp-toolbar {
    flex-direction: row;
    flex-wrap: wrap;
    justify-content: center;
    align-items: center;
    gap: 12px 36px;
    padding-block: 18px 14px;
  }

  .tp-hud-overlay .tp-dock:has(.tp-mixer[hidden]) .tp-toolbar > .tp-group {
    grid-template-columns: repeat(8, 44px);
  }

  .tp-dock:has(.tp-mixer[hidden]) .tp-critter-options {
    flex-direction: row;
    flex-wrap: wrap;
    justify-content: center;
  }

  .tp-dock:has(.tp-mixer[hidden]) .tp-panel-foot {
    margin-top: 0;
  }

  .tp-dock:has(.tp-mixer[hidden]) .tp-hint {
    order: 4;
    flex-basis: 100%;
  }
}`;

export function injectSpookyHudStyle(): void {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  const stone = document.createElement('canvas');
  stone.width = stone.height = SLATE_GRAIN_SIZE;
  const ctx = stone.getContext('2d');
  if (ctx) {
    const grain = new Uint8ClampedArray(createSlateGrain());
    ctx.putImageData(new ImageData(grain, SLATE_GRAIN_SIZE), 0, 0);
  }
  const texture = ctx ? `url("${stone.toDataURL()}")` : 'none';
  style.textContent = `.tp-hud-overlay { --tp-grain: ${texture}; --tp-stone-tex: url("${stoneUrl}"); }\n${CSS}`;
  document.head.appendChild(style);
}
