# Design Document

## Overview

Altar Update reworks the TombsPad 3D HUD on `feature/altar-update` (off `experiment/spooky-3d-ui` at 887dd5f). It delivers five things: a reorganised HUD layout, a mixer drawn as four engraved tombstones, a Freecam camera mode, a custom Altar grid of 8–32 cells per side with a session Stash, and Share support for that grid. It also ports the note-timing fix `CreatureRenderer.update(state, next?)`.

Everything new lives in part B folders (`src/ui/`, `src/render/creatures/`), with tests under `tests/ui/`, `tests/render/creatures/`, `tests/core/critters/`. `src/render/scene/Canvas.ts` belongs to part A; criteria marked **[BLOCKED: Canvas.ts handoff]** need wiring there and wait for the PR #32 handoff. This design specifies the B-side modules in full and specifies the Canvas wiring as a minimal API request to A (see "Canvas.ts seam request").

Two pure modules carry the logic that must be correct under test:

- **Freecam_Module** (`src/ui/freecam.ts`): DOM-free and Three.js-free pose maths.
- **Grid_Module** (`src/ui/gridResize.ts`): the Grid_Size change and Stash rules.

The HUD and mixer are DOM/CSS work; the note-timing fix is a small change to an existing render class.

### Delivery order

1. **B UI** — HUD layout (`toolbar.ts`, `spookyHudStyles.ts`), engraved mixer (`dawMixer.ts`, `spookyHudStyles.ts`), note-timing fix (`CreatureRenderer.ts`).
2. **Pure modules** — `freecam.ts`, `gridResize.ts`, plus the `initialState.ts` range change, with unit and property tests.
3. **BLOCKED Canvas wiring** — applied in `startApp.ts` against the new Canvas API once PR #32 lands.

## Architecture

```
                        startApp.ts  (wiring, owns `state` + `stash`)
       ┌──────────────┬──────────────┬───────────────┬──────────────┐
       │              │              │               │              │
   toolbar.ts     dawMixer.ts    freecam.ts      gridResize.ts   initialState.ts
   (HUD layout)   (tombstones)   (pure pose)     (pure resize)   (range accept)
       │              │              │               │              │
  spookyHudStyles.ts (CSS)     CreatureRenderer.update(state,next?)
                                     │
                                [BLOCKED] Canvas.ts API:
                                setGridSize / setCameraPose / setPaintingEnabled
```

- `startApp.ts` stays the single owner of `state` and of a new in-memory `stash`. It calls the pure modules and pushes results to Canvas and the AudioEngine, exactly as it already does for painting and critter edits.
- The pure modules never touch the DOM, Three.js, `window`, or the clock. Canvas and the render loop consume their plain-data outputs.
- No existing wiring contract changes except the additions listed under the Canvas seam request; Requirement 10.3 keeps `Canvas.ts` byte-for-byte unchanged on the branch until the handoff.

## Components and Interfaces

### 1. Freecam_Module — `src/ui/freecam.ts`

Pure camera-pose maths. Angles are radians. All vectors/quaternions are plain records so the module imports neither Three.js nor the DOM (Requirement 5.1); `startApp`/Canvas convert to `THREE.Quaternion` at the seam.

```typescript
/** Plain 3D vector; world axes are x right, y up, z toward the viewer (Three.js convention). */
export interface Vec3 {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/** Plain quaternion (x, y, z, w), unit length. */
export interface Quat {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly w: number;
}

/** A camera pose. `roll` is always 0 on every value this module returns (Requirement 5.2). */
export interface FreecamPose {
  readonly position: Vec3;
  /** Rotation about world up (+y), radians. */
  readonly yaw: number;
  /** Rotation about the local right axis, radians, strictly in (-PI/2, PI/2) (Requirement 5.4). */
  readonly pitch: number;
  /** Always 0 on returned poses. */
  readonly roll: number;
}

/** One frame of input. Movement flags are held keys; look deltas come from a middle-drag. */
export interface FreecamInput {
  readonly forward: boolean; // W: along the full view direction
  readonly back: boolean; // S: opposite the view direction
  readonly strafeLeft: boolean; // A: along the local strafe (right) axis, negative
  readonly strafeRight: boolean; // D: positive strafe
  readonly up: boolean; // Q: +world up
  readonly down: boolean; // E: -world up
  readonly rollLeft: boolean; // Z
  readonly rollRight: boolean; // C
  /** Yaw change from middle-drag, radians (dx * look sensitivity), applied this frame. */
  readonly yawDelta: number;
  /** Pitch change from middle-drag, radians (dy * look sensitivity), applied this frame. */
  readonly pitchDelta: number;
}

/** Axis-aligned world box the camera position is clamped into (Requirement 5.3). */
export interface Bounds3 {
  readonly min: Vec3;
  readonly max: Vec3;
}

/**
 * The Graveyard_Bounds: the plinth is 19.5 wide and the lanterns sit at +/-8.9, so this box
 * surrounds the whole graveyard with headroom. Tunable with part A at the handoff; the module
 * exports it so Canvas and the tests share one source of truth.
 */
export const GRAVEYARD_BOUNDS: Bounds3;

/** Metres per second of travel and radians per second of key-roll, for `step`. */
export const FREECAM_MOVE_SPEED: number;

/**
 * Advance one frame. Returns a new pose:
 *  - forward/back translate along the full view direction (yaw + pitch), W positive.
 *  - strafeLeft/right translate along the local horizontal right axis (yaw only).
 *  - up/down translate along world +y/-y.
 *  - yawDelta adds to yaw; pitchDelta adds to pitch, then pitch is clamped to
 *    (-PI/2 + EPS, PI/2 - EPS) (Requirement 5.4).
 *  - rollLeft/right are accepted but the returned pose always has roll 0, so the horizon stays
 *    level (Requirement 5.2); roll never accumulates.
 *  - the new position is clamped componentwise into `bounds` (Requirement 5.3).
 * No collision checks against scene geometry (Requirement 5.5). Reads no DOM/Three.js
 * (Requirement 5.1). Pure: `pose` and `input` are only read.
 */
export function step(
  pose: FreecamPose,
  input: FreecamInput,
  dt: number,
  bounds?: Bounds3, // defaults to GRAVEYARD_BOUNDS
): FreecamPose;

/**
 * The Front_View pose for an Altar `gridSize` cells per side: pitched 30 degrees down, yaw 0,
 * roll 0, positioned in front of and above the Altar so the whole grid is framed. Returned when
 * the user leaves Freecam (Requirement 6.2). Position is inside GRAVEYARD_BOUNDS.
 */
export function frontViewPose(gridSize: number): FreecamPose;

/**
 * Build a unit look quaternion from a pose, Euler order YXZ (yaw about y, then pitch about x,
 * then roll about z). Returned as a plain Quat for the Canvas seam to adopt as the camera
 * quaternion. With roll 0 the camera stays level.
 */
export function poseToCameraQuaternion(pose: FreecamPose): Quat;

/**
 * Recover a pose (yaw, pitch, roll 0) and position from a plain camera snapshot, so entering
 * Freecam from the current camera does not jump. `quaternion` is decomposed with the YXZ order
 * used by `poseToCameraQuaternion`; the recovered pitch is clamped to the open pitch range.
 */
export function poseFromCamera(snapshot: { position: Vec3; quaternion: Quat }): FreecamPose;
```

Design notes:

- `step` composes a frame-local move vector, scales by `FREECAM_MOVE_SPEED * dt`, adds to position, then clamps. Direction vectors come from yaw/pitch with plain trig, no Three.js.
- Pitch clamp uses a small `EPS` (e.g. `1e-4`) so the range is strictly open, satisfying "strictly between -90 and 90".
- `frontViewPose` places the camera at `z = +distance`, `y = distance * sin(30deg)` style framing scaled to `gridSize`; the exact distance mirrors Canvas's `getBaseParams` intent but is computed independently (the module cannot read Canvas). Part A maps the pose onto its own camera at the seam.

### 2. Grid_Module — `src/ui/gridResize.ts`

Pure Grid_Size change with the Stash. No DOM, no clock. Rebuilds a valid `State` at the new size and returns the updated Stash.

```typescript
import type { Cell, Critter, State } from '../core/model/index.js';

/** One painted cell that fell outside the Active_Field, kept at its original coordinates. */
export interface StashedCell {
  readonly x: number;
  readonly y: number;
  readonly cell: Cell;
}

/** In-memory overflow from shrinks. Cells and critters keyed by original coordinates. */
export interface Stash {
  readonly cells: ReadonlyArray<StashedCell>;
  readonly critters: ReadonlyArray<Critter>;
}

/** Empty Stash, for a fresh tab or after a Demo/blank/link/example load (Requirement 7.7). */
export const EMPTY_STASH: Stash;

/** Smallest and largest Grid_Size per side (Requirement 7.1, 7.2). */
export const GRID_SIZE_MIN = 8;
export const GRID_SIZE_MAX = 32;

/** Clamp a raw width/height to GRID_SIZE_MIN..GRID_SIZE_MAX; non-integers round toward the range. */
export function clampGridSize(value: number): number;

/**
 * Compute the result of resizing `state`'s Altar to `w` x `h`, merging with `stash`.
 *
 * `w` and `h` are clamped to 8..32 (Requirement 7.2). The returned `state` has a grid of the
 * clamped size whose cells come from, in priority order:
 *   1. the current Active_Field cell at (x, y) when it is painted (colorIndex != null);
 *   2. otherwise the Stash cell at (x, y) that now fits (Requirement 7.4);
 *   3. otherwise an empty cell.
 * Critters inside the new size are kept (current first, then stashed critters that now fit at
 * their original coordinates); critters outside go to the returned Stash (Requirement 7.3).
 *
 * The returned `stash` is the merge of the incoming Stash with everything that fell outside the
 * new size on a shrink, minus everything restored into the Active_Field on a grow. Items keep
 * their original coordinates, so a shrink-then-grow restores them exactly.
 *
 * `nextCritterId`, `scaleId`, `tempo`, `seed`, and `version` are carried over unchanged, so ids
 * stay unique and below `nextCritterId`. The returned `state` passes `isValidState`
 * (Requirement 7.5). Pure: `state` and `stash` are only read.
 */
export function resizeGrid(
  state: State,
  stash: Stash,
  w: number,
  h: number,
): { readonly state: State; readonly stash: Stash };
```

Design notes:

- Rebuild with `createInitialState({ width, height, scaleId, tempo, seed })` then `withCell` for each painted cell that fits, so the grid is valid by construction.
- Critter filter: `critters.filter(c => inBounds(c.position, w, h))` for the Active_Field; the complement, plus stashed critters that still do not fit, becomes the next Stash. Respect `MAX_CRITTERS` when restoring (drop extras back to Stash rather than exceed the cap).
- Stash merge is keyed by `(x, y)`: when the same coordinate appears in both the incoming Stash and a new shrink overflow, the Active_Field value that was just pushed out wins (it is the most recent truth for that cell).
- The module does not clear the Stash itself; `startApp` passes `EMPTY_STASH` on Demo/blank/link/example (Requirement 7.7).

### 3. Note timing — `src/render/creatures/CreatureRenderer.ts`

Add an optional second argument to `update` (Requirement 4.1–4.3). Signature:

```typescript
/**
 * Sync meshes to `state`, optionally aiming them at `next`.
 *  - update(state): draw each critter at its `state` cell — currentPosition and targetPosition
 *    both the `state` cell (Requirement 4.2). Existing behaviour.
 *  - update(state, next): for each id in `next`, set currentPosition to that id's `state` cell
 *    (or the `next` cell when the id is new) and targetPosition to the `next` cell, so
 *    interpolate(0..1) walks it from where it stood to where the note sounds (Requirement 4.1).
 *  - an id present only in `next` starts and stays at its `next` cell (Requirement 4.3).
 * Meshes for ids absent from the argument that defines the live set are removed, as today.
 */
update(state: State, next?: State): void;
```

Implementation: build `currentById` from `state.critters` and `targetById` from `(next ?? state).critters`. For each target critter, `currentPosition = gridToWorld(currentById.get(id)?.position ?? target.position)` and `targetPosition = gridToWorld(target.position)`. The existing remove/add/heading logic is unchanged apart from reading the target set. This keeps the one-argument calls in `startApp` working untouched; the BLOCKED Canvas step path later passes `next` (Requirement 4.4).

### 4. HUD layout — `src/ui/toolbar.ts` + `src/ui/spookyHudStyles.ts`

The HUD keeps its three-row grid (`tp-top-row` / `tp-stage` / `tp-bottom-wrap`). Changes:

**One node set, moved with CSS (Requirement 1.6, no duplicates).** The header's project cluster (`View`, `Demo`, `Examples`, `Share`, and the new `Freecam` and grid-size controls) stays a single `projectGroup` element built once. Desktop shows it inline in the header. On phones a `More` disclosure button (`aria-controls`, `aria-expanded`) reveals the same cluster inside a dropped panel. The panel is the cluster's normal place in the DOM; CSS keyed off the `More` button's `aria-expanded` and a `max-width` media query positions it as an absolutely-positioned sheet under the header and hides it when collapsed. No control is duplicated; only its CSS box moves, so wiring and `syncDawUI` keep one set of references.

**Status_Line (Requirement 1.1).** The toast/status line renders as one 18 px-high line (`height: 18px; line-height: 18px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis`).

**Edit rack with camera + mixer on the right (Requirement 6.1).** The bottom dock (`tp-dock`) gains a right-hand rack: a camera cluster (the `Freecam` toggle button, the grid-size width/height number inputs, and the existing `View` toggle when moved here) above or beside the mixer, with the mixer occupying the rest of the rack. The toolbar (paint/erase/critter/undo/runes/critter-options) stays on the left. Grid template: `grid-template-columns: auto minmax(0,1fr) auto`, the rack in the third column on desktop.

**Mobile sizing (Requirements 1.2, 1.3).** On a 390x844 Mobile_Viewport with the mixer open, the overlay rows resolve to: Status_Line + header, a Stage of at least 303 px, and a mixer of 285–300 px. The existing `grid-template-rows: auto minmax(...) auto` is tuned so the mixer rail is `clamp(285px, ..., 300px)` tall and the Stage `minmax` floor keeps >=303 px.

**Touch targets and contrast (Requirements 1.4, 1.5).** Keep the existing `min-height: 44px` rule under the 540 px breakpoint and extend it to the new Freecam/More/grid controls; ensure 44x44 hit areas. HUD text keeps >=4.5:1 against the slate (ivory/`--tp-text` on `--tp-face`); the new controls reuse those tokens.

**Toast without the accent line (Requirement 1 polish).** Remove the top inset highlight from `.tp-toast` so it reads as a flat plate:

```css
.tp-toast {
  /* was: box-shadow: inset 0 1px #f2dccc26, 0 2px 5px #100b1480; */
  box-shadow: 0 2px 5px #100b1480; /* drop the inset top-lip highlight */
}
```

`.tp-audio-status` keeps its own shadow (only the toast loses the line).

Regression (Requirement 3): Play/Pause, paint/erase, critter placement, Inspector, Undo, Examples, Share, and the Demo confirm-then-write-hash flow keep their existing handlers and tooltips; the layout change only re-homes nodes and adds the Freecam and grid controls.

### 5. Engraved tombstone mixer — `src/ui/dawMixer.ts` + CSS

The DOM already renders four `article.tp-ch-strip` channels in order ghost, pumpkin, bat, spider, each with the preset selector, audition, Mute, Solo, octave, volume fader and reverb send, driven through the same AudioEngine setters (Requirements 2.1, 2.3, 2.4, 2.5, 2.6). This design keeps that structure and the handlers; it specifies the engraved look and the mobile rail.

**Arched tombstone shape (Requirement 2.1 look).** Keep the existing `clip-path: shape(...)` arched profile on `.tp-ch-strip::before/::after`, backed by the shared slate grain (`var(--tp-grain)`) and the slate gradient. The `::before` is the lit stone edge, `::after` the inset engraved face. This is the single source of the tombstone silhouette; no SVG is needed (the CSS `shape()` already matches the 3D headstone profile in `spookyStage.ts`).

**Engraved Cinzel title (Requirement 2.2).** `.tp-ch-title` renders the channel name in `var(--tp-display)` (Cinzel 600). The engraving technique, in CSS only:

```css
.tp-ch-title {
  position: relative;
  font-family: var(--tp-display);
  /* 1. dark interior: the glyph fill is a near-black cut, not the accent. */
  color: #1b1620;
  /* 2. lower-lip highlight: a 1px light shadow below sells the bevel of a chiselled cut. */
  text-shadow: 0 1px 0 color-mix(in srgb, var(--tp-ch-accent) 55%, #fff6e6);
}
.tp-ch-title::before {
  /* 3. soft radial light behind the text, in the channel accent, so the cut reads as lit. */
  content: '';
  position: absolute;
  inset: -6px -10px;
  z-index: -1;
  background: radial-gradient(60% 70% at 50% 45%, color-mix(in srgb, var(--tp-ch-accent) 38%, transparent), transparent 75%);
  pointer-events: none;
}
```

The accent colour per channel stays `--tp-ch-accent` (ghost `#b4c9e4`, pumpkin `#e8aa70`, bat `#8bc7bb`, spider `#d49bac`), so the title is "engraved text in the accent colour of that channel" via the radial glow and lip highlight while the cut itself stays dark. (The title remains a `<button>` for the inspect action; the engraving styles apply to it.)

**Vertical fader, cross-browser (Requirement 2.3 volume).** The Level control is a range made vertical with the modern property and a documented fallback:

```css
.tp-ch-fader input {
  writing-mode: vertical-lr; /* Chromium 121+, Firefox 120+ */
  direction: rtl;            /* low at bottom, high at top */
  appearance: none;          /* custom track + thumb below */
}
/* Older Firefox honours the orient attribute; set it in JS alongside aria-orientation. */
/* Older WebKit honours -webkit-appearance: slider-vertical as a fallback. */
@supports not (writing-mode: vertical-lr) {
  .tp-ch-fader input { -webkit-appearance: slider-vertical; appearance: slider-vertical; }
}
```

`makeRangeControl(..., vertical = true)` already sets `aria-orientation="vertical"`; it also sets the `orient="vertical"` attribute for older Firefox. The custom `::-webkit-slider-thumb` / `::-moz-range-thumb` ceramic cap stays.

**Status line (Requirement 2 feedback).** Each channel keeps its `.tp-ch-status` live region (`aria-live="polite"`) reporting Muted / Solo / "Other channel soloed" / ready, driven by `syncChannelUI`.

**390 px rail with scroll-snap + synced picker (Requirement 1.6, 1.2).** Under the 849 px breakpoint the mixer is a horizontal rail: `scroll-snap-type: inline mandatory`, each `.tp-ch-strip` `scroll-snap-align: start`, column width `clamp(220px, 79%, 315px)` so one tombstone fits a 390 px viewport with no horizontal page scroll. A new picker (four dot/tab buttons, one per channel) sits above the rail:

- An `IntersectionObserver` on the rail (root = the scroll container, `threshold` ~0.6) marks the most-visible tombstone; a scroll-position fallback (`scrollLeft` / column width) covers browsers that fire the observer coarsely. The matching picker button gets `aria-current="true"` (others `"false"`).
- Clicking a picker button calls `strip.scrollIntoView({ inline: 'start', behavior: 'smooth' })`, respecting `prefers-reduced-motion` (`'auto'` when reduced).

The picker lives in `dawMixer.ts` so it shares the channel refs, and is hidden on desktop (grid view) with a media query.

### 6. initialState range — `src/ui/initialState.ts`

Replace the fixed 16x16 gate with the 8–32 range (Requirements 9.2, 9.3). This is a B file, so no handoff is needed.

```typescript
import { GRID_SIZE_MIN, GRID_SIZE_MAX } from './gridResize.js';

export function resolveInitialState(hash: string): InitialState {
  const decoded = decodeState(hash);
  if (!decoded.ok) {
    return { state: createInitialState(), source: 'new', reason: decoded.reason };
  }
  const { width, height } = decoded.state.grid;
  const inRange = (n: number): boolean => n >= GRID_SIZE_MIN && n <= GRID_SIZE_MAX;
  if (!inRange(width) || !inRange(height)) {
    return {
      state: createInitialState(),
      source: 'new',
      reason: `grid is ${width}x${height}, outside the supported ${GRID_SIZE_MIN}-${GRID_SIZE_MAX} range`,
    };
  }
  return { state: decoded.state, source: 'link' };
}
```

Share already encodes width/height (`buildShareUrl` → `encodeState`), so Share round-trips any 8–32 grid with no change (Requirement 9.1). The `initialState.test.ts` expectation for the old "expected 16x16" message updates to the new range message.

## Canvas.ts seam request (BLOCKED: Canvas.ts handoff)

These are the only changes B needs in `src/render/scene/Canvas.ts`, phrased as a small additive API for part A (PR #32). Each is additive and keeps the current defaults, so nothing existing breaks. `startApp.ts` (B-owned) does the calling.

1. **Variable grid size** — `setGridSize(width: number, height: number): void`.
   Rebuild the tile meshes, rune marks, mortar plane, raycast target array, and camera framing for a `width x height` grid instead of the hardcoded `GRID_SIZE = 16` (replace the constant with the current grid dimensions throughout `initCanvas`, `updateMeshColor`, `restoreState`, `tickEffects`, and the raycast cell map). Clear the undo stack as part of the rebuild. Serves Requirements 7.9, 9.4, and 8.1.

2. **Camera pose override for Freecam** — `setCameraPose(pose: { position: Vec3; quaternion: Quat } | null): void`.
   When `pose` is non-null, apply `position` and `quaternion` to the camera each time it is called and suspend the built-in `applyCameraPose`. When `null`, return to the current `cameraMode` pose (so leaving Freecam restores the Front_View; part A sets pitch 30 deg down / roll 0 to match `frontViewPose`). Serves Requirements 5.6, 6.3. `Vec3`/`Quat` are plain records (B passes the output of `poseToCameraQuaternion`).

3. **Input routing switch** — `setPaintingEnabled(enabled: boolean): void`.
   When `false`, the pointer handlers skip `raycastCell`/paint/erase and hide the hover outline, so Freecam drags never paint the Altar. Freecam's own middle-drag listeners are attached by B on `getSceneHandles().renderer.domElement` and feed `freecam.step`; Canvas only needs to stop painting while Freecam is active. Serves Requirement 6.4 (no change to cells/critters/undo from Freecam input).

4. **Undo clearing on resize** — folded into `setGridSize` (point 1): a grid-size change clears `undoStack`, exactly as `restoreState` already does, so Undo after a resize never restores a state of the old size. Serves Requirements 8.1, 8.2. Grid-size changes are therefore recorded outside Undo (Requirement 8.3) because `startApp` drives them without pushing to the stack.

Until the handoff, B ships points 1–3 of this list only as the pure modules and their `startApp` call sites guarded behind the Freecam toggle and grid controls, with `Canvas.ts` unchanged (Requirement 10.3).

## Data Models

- **FreecamPose / FreecamInput / Vec3 / Quat / Bounds3** — defined above; plain readonly records, radians, no external types.
- **Stash / StashedCell** — defined above; references `Cell` and `Critter` from the core model only.
- **State** — unchanged core model. `resizeGrid` produces a `State` whose `grid.width`/`grid.height` are in 8..32 and that passes `isValidState`.
- **Share payload** — unchanged `#v1` format, which already carries grid width/height.

## Error Handling

- **Freecam.step**: never throws on finite input; non-finite `dt` is treated as 0. Position clamp and pitch clamp guarantee bounded output. Roll is forced to 0.
- **resizeGrid**: clamps out-of-range `w`/`h` rather than throwing (Requirement 7.2); rebuilds through `createInitialState` + `withCell`, which validate, so a malformed input cell cannot produce an invalid Active_Field. If a stashed critter cannot be restored (would exceed `MAX_CRITTERS`), it stays in the Stash.
- **resolveInitialState**: decode failure keeps the existing reason path; an out-of-range grid returns source `new` with a reason naming the actual size and the 8–32 range (Requirement 9.3).
- **CreatureRenderer.update**: an id only in `next` is created at its `next` cell; an id only in `state` (dropped from the live set) is removed, as today. No throw on mismatched sets.
- **Mixer picker**: if `IntersectionObserver` is unavailable, fall back to the scroll-position computation; a failed `scrollIntoView` is a no-op.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — a formal statement about what the system should do. Properties bridge the human-readable spec and machine-verifiable guarantees.*

### Property 1: Note-timing arrival

*For any* pair of states `state` and `next` whose critters share ids at in-bounds cells, after `renderer.update(state, next)` then `renderer.interpolate(1)`, every critter mesh is at the world position of its cell in `next`; and for any critter id present only in `next`, the mesh is at its `next` cell from `interpolate(0)` onward. With no `next`, `update(state)` leaves every mesh at its `state` cell.

**Validates: Requirements 4.1, 4.2, 4.3**

### Property 2: Freecam keeps the horizon level

*For any* pose (including non-zero roll) and any input (including roll keys), the pose returned by `step` has `roll === 0`.

**Validates: Requirements 5.2**

### Property 3: Freecam stays in the graveyard

*For any* pose, any input, any `dt`, and any bounds, the position returned by `step` lies within those bounds on every axis.

**Validates: Requirements 5.3**

### Property 4: Freecam pitch is clamped

*For any* pose, input, and `dt`, the pitch returned by `step` is strictly between `-PI/2` and `PI/2`.

**Validates: Requirements 5.4**

### Property 5: Freecam front view

*For any* grid size in 8..32, `frontViewPose(gridSize)` returns `yaw === 0`, `roll === 0`, `pitch` equal to 30 degrees down, and a position inside the Graveyard_Bounds.

**Validates: Requirements 6.2**

### Property 6: Grid size is always in range

*For any* state, stash, and raw width/height, the state returned by `resizeGrid` has a grid whose width and height are integers in 8..32 equal to `clampGridSize` of the inputs.

**Validates: Requirements 7.1, 7.2**

### Property 7: Shrink then grow restores the Active_Field

*For any* state at size A and any target size B with 8 <= B < A, shrinking to B and then growing back to A restores every painted cell and every critter to its original coordinates, and the restored Active_Field equals the original Active_Field.

**Validates: Requirements 7.3, 7.4**

### Property 8: Resize yields a valid state

*For any* state, stash, and width/height, `isValidState(resizeGrid(state, stash, w, h).state)` is true.

**Validates: Requirements 7.5**

### Property 9: Share round-trips custom grids

*For any* Active_Field state with a grid size in 8..32, `decodeState(encodeState(state))` returns an equal state, and `resolveInitialState('#' + encodeState(state))` returns that state with source `link`.

**Validates: Requirements 9.1, 9.2**

### Property 10: Out-of-range links start a new altar

*For any* grid size that is valid for the core model but outside 8..32 (1..7 or 33..64), `resolveInitialState` of that link returns source `new` with a reason that names the grid size and the 8–32 range.

**Validates: Requirements 9.3**

## Testing Strategy

**Environment.** Vitest in the existing Node environment (`vite.config.ts` sets `environment: 'node'`); no jsdom. The pure modules (`freecam.ts`, `gridResize.ts`, `initialState.ts`) and `CreatureRenderer` are all exercisable in Node — Three.js runs headless, so `CreatureRenderer` can be tested against a bare `THREE.Scene` with no DOM. DOM-only surfaces (`toolbar.ts`, `dawMixer.ts`, CSS) are covered by `npm run lint`, `npm run build`, and manual review, not jsdom unit tests (Requirement 3.3).

**Dual approach.** Example/unit tests for specific behaviour and edge cases; property tests (fast-check, already a dev dependency) for universal properties. Minimum 100 iterations per property test. Each property test is tagged `Feature: altar-update, Property {n}: {title}` and references the property above.

**Test placement (Requirement 10.1, 10.2).** All under `zenquessence` folders:
- `tests/render/creatures/CreatureRenderer.update.test.ts` + `.prop.test.ts` — Property 1.
- `tests/ui/freecam.test.ts` + `tests/ui/freecam.prop.test.ts` — Properties 2–5.
- `tests/ui/gridResize.test.ts` + `tests/ui/gridResize.prop.test.ts` — Properties 6–8.
- `tests/ui/initialState.test.ts` (extend existing) — Properties 9–10; update the old 16x16 message expectation.

**Generators.** Reuse `tests/core/model/arbitraries.ts` (`stateArb`, `gridArb`, `critterArb`, `positionArb`) for states at custom sizes; add small arbitraries for `FreecamPose` (bounded position, pitch in the open range, arbitrary roll), `FreecamInput`, and `dt`. Freecam property generators deliberately include out-of-bounds start positions and extreme look deltas to exercise the clamps. Share and resolver properties use the existing `encodeState`/`decodeState` so no new encoder is written.

**Unit coverage.** Keep example tests focused: `frontViewPose` at 8/16/32; `clampGridSize` at 7/8/32/33 and a non-integer; a shrink that pushes a known cell and critter into the Stash and a grow that brings them back; an out-of-range (8x8-style but now accepted / 7x7 rejected) resolver case; `update(state)` with a removed id.
