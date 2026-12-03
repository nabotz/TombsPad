# Implementation Plan: Altar Update

## Overview

The work runs in the binding order set for the Friday 10:00 WIB video. First the note-timing fix, then the HUD layout, then the engraved mixer, followed by a browser checkpoint with screenshots. After that come the pure Freecam and grid modules with their tests. The Canvas wiring waits for the PR #32 handoff, and the Freecam and grid controls are wired after it.

Every task stays in part B files (`src/ui/`, `src/render/creatures/`, `tests/ui/`, `tests/render/creatures/`). `src/render/scene/Canvas.ts` belongs to part A (`sendori`) and is never edited by these tasks. The tasks marked **[BLOCKED: PR #32 handoff]** call the Canvas API from the "Canvas.ts seam request" in `design.md` (`setGridSize`, `setCameraPose`, `setPaintingEnabled`). They start only after part A merges PR #32 into `feature/altar-update`. The `initialState.ts` range change is **[GATED]** behind task 6.1. Otherwise an 8–32 share link would load into a Canvas that can only draw 16×16.

Every task keeps `npm run lint`, `npm test` and `npm run build` green. Tasks marked with `*` are optional. Tasks 5.4, 5.5, 5.11 and 5.18 are required property tests.

## Tasks

- [x] 1. Note-timing fix
  - [x] 1.1 Add the optional `next` argument to `CreatureRenderer.update`
    - Edit `src/render/creatures/CreatureRenderer.ts`: change the signature to `update(state: State, next?: State): void`
    - Build `currentById` from `state.critters` and the live set from `(next ?? state).critters`
    - For each live critter, set `currentPosition` to the world position of its `state` cell (or its `next` cell when the id is not in `state`) and `targetPosition` to its live cell
    - Keep the remove, add and heading logic and read the live set for all of it, so the existing one-argument calls behave as before
    - _Requirements: 4.1, 4.2, 4.3_

  - [ ]* 1.2 Unit tests for `update(state, next?)`
    - Create `tests/render/creatures/CreatureRenderer.update.test.ts` against a bare `THREE.Scene` in Node
    - Cover: one argument draws at the `state` cell, two arguments walk from `state` to `next` (`interpolate(0)` and `interpolate(1)`), an id only in `next` starts and stays at its `next` cell, and an id dropped from the live set is removed
    - _Requirements: 4.1, 4.2, 4.3_

  - [ ]* 1.3 Property test for note-timing arrival
    - Create `tests/render/creatures/CreatureRenderer.update.prop.test.ts` using `stateArb` from `tests/core/model/arbitraries.ts`
    - **Property 1: Note-timing arrival** — **Validates: Requirements 4.1, 4.2, 4.3**
    - Run 100+ iterations; tag `Feature: altar-update, Property 1: Note-timing arrival`
    - _Requirements: 4.1, 4.2, 4.3_

  - [x] 1.4 Wire the step path in `startApp`
    - Edit `src/ui/startApp.ts`: in the `setStepFn` callback, call `creatures.update(s, result.state)` so each critter walks from its cell before the step to the cell where its note sounds
    - Leave the one-argument `creatures.update(state)` calls at load, placement, removal and Inspector edits unchanged
    - _Requirements: 4.1, 3.1_

- [x] 2. HUD layout
  - [x] 2.1 Header with a `More` disclosure on phones
    - Edit `src/ui/toolbar.ts`: add a `More` `<button>` with `aria-controls` pointing at the existing `projectGroup` and `aria-expanded` toggled on click
    - Keep `projectGroup` as the one node set built once; do not duplicate any control, so `syncDawUI` and all handlers keep one set of references
    - Give the button a `title` and matching `aria-label`
    - _Requirements: 1.4, 1.6, 3.1_

  - [x] 2.2 Header, `More` panel and Status_Line CSS
    - Edit `src/ui/spookyHudStyles.ts`: under a `max-width` media query, show the `More` button and position `projectGroup` as an absolutely positioned sheet under the header, shown only when `More` has `aria-expanded="true"`; on desktop hide `More` and keep the cluster inline
    - Make `.tp-toast` one 18 px line: `height: 18px; line-height: 18px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis`
    - _Requirements: 1.1, 1.4, 1.6_

  - [x] 2.3 Edit rack with a camera cluster and the mixer
    - Edit `src/ui/toolbar.ts`: add a right-hand rack to `tp-dock` holding a camera cluster (`tp-camera-controls`) and the mixer element; the paint, erase, critter, undo, rune and critter-option controls stay on the left
    - Move the existing `View` toggle into the camera cluster; the Freecam and grid controls are added to this cluster in task 7.1
    - Keep every handler and tooltip as at 887dd5f
    - _Requirements: 1.6, 3.1_

  - [x] 2.4 Dock grid, mobile sizing and touch targets
    - Edit `src/ui/spookyHudStyles.ts`: set the dock to `grid-template-columns: auto minmax(0, 1fr) auto` with the rack in the third column on desktop
    - Tune the overlay `grid-template-rows` so that at 390×844 with the mixer open the mixer is `clamp(285px, …, 300px)` tall and the Stage floor stays at 303 px or more
    - Extend the `min-height: 44px` rule under the 540 px breakpoint to `More` and the camera cluster so each hit area is at least 44×44 px; reuse `--tp-text` on `--tp-face` for new text
    - _Requirements: 1.2, 1.3, 1.4, 1.5, 1.6_

  - [x] 2.5 Toast without the accent line
    - Edit `src/ui/spookyHudStyles.ts`: change `.tp-toast` to `box-shadow: 0 2px 5px #100b1480;`, dropping the `inset 0 1px #f2dccc26` top-lip highlight
    - Leave `.tp-audio-status` and its shadow unchanged
    - _Requirements: 1.1, 1.5_

- [x] 3. Engraved four-tombstone mixer and the 390 px picker/rail
  - [x] 3.1 Engraved Cinzel titles
    - Edit `src/ui/spookyHudStyles.ts`: style `.tp-ch-title` with `var(--tp-display)`, a dark cut fill (`#1b1620`), a 1 px lower-lip `text-shadow` mixed from `--tp-ch-accent`, and a `::before` radial accent glow behind the text (`pointer-events: none`)
    - Keep the arched `clip-path: shape(...)` on `.tp-ch-strip::before/::after` and the per-channel `--tp-ch-accent` values
    - _Requirements: 2.1, 2.2_

  - [x] 3.2 Vertical fader attribute for older Firefox
    - Edit `src/ui/dawMixer.ts`: in `makeRangeControl(..., vertical = true)`, set `orient="vertical"` next to the existing `aria-orientation="vertical"`
    - Keep the four strips in the order ghost, pumpkin, bat, spider, with the same controls, AudioEngine setters and tooltips as at 887dd5f
    - _Requirements: 2.1, 2.3, 2.4, 2.5_

  - [x] 3.3 Cross-browser vertical fader CSS
    - Edit `src/ui/spookyHudStyles.ts`: give `.tp-ch-fader input` `writing-mode: vertical-lr; direction: rtl; appearance: none`, with an `@supports not (writing-mode: vertical-lr)` fallback to `slider-vertical`
    - Keep the custom `::-webkit-slider-thumb` / `::-moz-range-thumb` cap
    - _Requirements: 2.3_

  - [x] 3.4 Channel picker synced to the rail
    - Edit `src/ui/dawMixer.ts`: add a picker with one button per channel above the rail, built from the existing channel refs, each with a `title` and `aria-label`
    - Mark the most visible tombstone with an `IntersectionObserver` (root = rail, threshold about 0.6) and a `scrollLeft` / column-width fallback, including when `IntersectionObserver` is missing; set `aria-current="true"` on the matching button and `"false"` on the others
    - On click call `strip.scrollIntoView({ inline: 'start', behavior })` with `'auto'` under `prefers-reduced-motion`; a failed scroll is a no-op
    - The picker reads no channel settings and writes none, so opening or closing the mixer keeps all four channels unchanged
    - _Requirements: 1.4, 1.6, 2.1, 2.6_

  - [x] 3.5 390 px rail and picker CSS
    - Edit `src/ui/spookyHudStyles.ts`: under the 849 px breakpoint make the mixer a horizontal rail with `scroll-snap-type: inline mandatory`, `.tp-ch-strip { scroll-snap-align: start }` and column width `clamp(220px, 79%, 315px)`, with no horizontal page scroll at 390 px
    - Style the picker buttons at 44×44 px or more with HUD contrast tokens; hide the picker on desktop
    - _Requirements: 1.2, 1.4, 1.5, 1.6_

- [x] 4. Checkpoint - user browser pass and screenshots
  - Run `npm run lint`, `npm test` and `npm run build` in `TombsPad/`
  - The user checks desktop and 390×844 in the browser: Status_Line 18 px on one line, mixer 285–300 px with a Stage of 303 px or more, 44×44 px targets, no horizontal scroll, `More` open and closed, the four engraved tombstones in order, the picker following the rail, and the flat toast
  - The user checks the regression list: Play, Pause, painting, critter placement, Inspector, Undo, examples, Share, Demo confirm then hash write, and critters arriving on the beat of their note
  - The user takes the screenshots for the video
  - Ensure all tests pass, ask the user if questions arise.

- [ ] 5. Pure Freecam and grid modules with tests
  - [x] 5.1 Freecam types and `step`
    - Create `src/ui/freecam.ts` with `Vec3`, `Quat`, `FreecamPose`, `FreecamInput`, `Bounds3`, `GRAVEYARD_BOUNDS`, `FREECAM_MOVE_SPEED` and `step(pose, input, dt, bounds = GRAVEYARD_BOUNDS)`
    - W/S move along the full view direction, A/D along the horizontal right axis, Q/E along world y; add `yawDelta`/`pitchDelta`, clamp pitch to `(-PI/2 + EPS, PI/2 - EPS)`, return roll 0, clamp position componentwise into `bounds`
    - Treat non-finite `dt` as 0; no collision checks; no DOM, Three.js, `window` or clock
    - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.5_

  - [x] 5.2 Front view and camera conversions
    - Add `frontViewPose(gridSize)` (yaw 0, roll 0, pitch 30° down, position inside `GRAVEYARD_BOUNDS`, framed for `gridSize`), `poseToCameraQuaternion(pose)` (Euler order YXZ) and `poseFromCamera(snapshot)` (pitch clamped to the open range) to `src/ui/freecam.ts`
    - _Requirements: 6.2, 5.4_

  - [ ]* 5.3 Unit tests for Freecam
    - Create `tests/ui/freecam.test.ts`: `frontViewPose` at 8, 16 and 32; W moves along the view direction; Q/E move along world y; roll keys leave roll 0; NaN `dt` leaves the pose unchanged; `poseFromCamera` recovers yaw and pitch from `poseToCameraQuaternion`
    - _Requirements: 5.1, 5.2, 5.3, 5.4, 6.2_

  - [x] 5.4 Property test for Freecam bounds (required)
    - Create `tests/ui/freecam.prop.test.ts` with arbitraries for `FreecamPose` (including out-of-bounds positions and any roll), `FreecamInput` (including extreme look deltas), `dt` and `Bounds3`
    - **Property 3: Freecam stays in the graveyard** — **Validates: Requirements 5.3**
    - Run 100+ iterations; tag `Feature: altar-update, Property 3: Freecam stays in the graveyard`
    - _Requirements: 5.3, 10.2_

  - [x] 5.5 Property test for Freecam pitch (required)
    - Add to `tests/ui/freecam.prop.test.ts`
    - **Property 4: Freecam pitch is clamped** — **Validates: Requirements 5.4**
    - Run 100+ iterations; tag `Feature: altar-update, Property 4: Freecam pitch is clamped`
    - _Requirements: 5.4, 10.2_

  - [ ]* 5.6 Property test for a level horizon
    - Add to `tests/ui/freecam.prop.test.ts`
    - **Property 2: Freecam keeps the horizon level** — **Validates: Requirements 5.2**
    - _Requirements: 5.2_

  - [ ]* 5.7 Property test for the front view
    - Add to `tests/ui/freecam.prop.test.ts`
    - **Property 5: Freecam front view** — **Validates: Requirements 6.2**
    - _Requirements: 6.2_

  - [x] 5.8 Grid types, constants and `clampGridSize`
    - Create `src/ui/gridResize.ts` with `StashedCell`, `Stash`, `EMPTY_STASH`, `GRID_SIZE_MIN = 8`, `GRID_SIZE_MAX = 32` and `clampGridSize(value)` (round, then clamp to 8–32)
    - _Requirements: 7.1, 7.2_

  - [x] 5.9 Implement `resizeGrid`
    - Add `resizeGrid(state, stash, w, h)` to `src/ui/gridResize.ts`, following the priority order and Stash merge rules in `design.md` §2
    - Rebuild through `createInitialState` and `withCell`; carry `nextCritterId`, `scaleId`, `tempo`, `seed` and `version` over; keep restored critters within `MAX_CRITTERS` and leave the extras in the Stash
    - Pure: `state` and `stash` are only read; the module never clears the Stash itself
    - _Requirements: 7.2, 7.3, 7.4, 7.5_

  - [ ]* 5.10 Unit tests for the Grid_Module
    - Create `tests/ui/gridResize.test.ts`: `clampGridSize` at 7, 8, 32, 33 and a non-integer; a shrink that moves a known cell and critter into the Stash; a grow that brings them back; a restore capped by `MAX_CRITTERS`
    - _Requirements: 7.2, 7.3, 7.4, 7.5_

  - [x] 5.11 Property test for shrink then grow (required)
    - Create `tests/ui/gridResize.prop.test.ts` using `stateArb` at sizes 9–32 and a smaller target size in 8–(A−1)
    - **Property 7: Shrink then grow restores the Active_Field** — **Validates: Requirements 7.3, 7.4**
    - Run 100+ iterations; tag `Feature: altar-update, Property 7: Shrink then grow restores the Active_Field`
    - _Requirements: 7.3, 7.4, 10.2_

  - [ ]* 5.12 Property test for the grid size range
    - Add to `tests/ui/gridResize.prop.test.ts`
    - **Property 6: Grid size is always in range** — **Validates: Requirements 7.1, 7.2**
    - _Requirements: 7.1, 7.2_

  - [ ]* 5.13 Property test for a valid resized state
    - Add to `tests/ui/gridResize.prop.test.ts`
    - **Property 8: Resize yields a valid state** — **Validates: Requirements 7.5**
    - _Requirements: 7.5_

  - [x] 5.14 Let `CreatureRenderer` follow the grid size
    - Edit `src/render/creatures/CreatureRenderer.ts`: add `setGridSize(size: { width: number; height: number }): void` that updates the size used by `gridToWorld` and moves every mesh to its cell at the new size
    - Not named in `design.md`; needed so critters line up with an Altar drawn at 8–32 in task 6.1
    - _Requirements: 7.9, 9.4_

  - [ ]* 5.15 Unit test for `CreatureRenderer.setGridSize`
    - Create `tests/render/creatures/CreatureRenderer.gridSize.test.ts`: after `setGridSize`, each mesh sits at the centred world position for its cell on the new grid
    - _Requirements: 7.9, 9.4_

  - [x] 5.16 **[GATED: start after task 6.1]** Accept 8–32 share links in `initialState.ts`
    - Edit `src/ui/initialState.ts`: replace the fixed 16×16 gate with the `GRID_SIZE_MIN`–`GRID_SIZE_MAX` check from `design.md` §6, with the reason `grid is {w}x{h}, outside the supported 8-32 range`
    - In the same task, update `tests/ui/initialState.test.ts`: the 8×8 case now expects source `link` and the decoded state, so `npm test` stays green
    - _Requirements: 9.2, 9.3_

  - [x]* 5.17 Unit tests for out-of-range links
    - Add to `tests/ui/initialState.test.ts`: 32×32 loads as `link`; 7×7 and 33×33 return source `new`, a 16×16 state and the new range reason
    - _Requirements: 9.2, 9.3_

  - [x] 5.18 **[GATED: start after task 5.16]** Property test for share round-trip at custom sizes (required)
    - Done in `tests/ui/initialState.test.ts` instead, because `tests/ui/initialState.prop.test.ts` is not in the ownership handoff to `sendori`
    - Create `tests/ui/initialState.prop.test.ts` using `stateArb` at widths and heights in 8–32
    - **Property 9: Share round-trips custom grids** — **Validates: Requirements 9.1, 9.2**
    - Assert `decodeState(encodeState(state))` equals the state and `resolveInitialState('#' + encodeState(state))` returns it with source `link`; run 100+ iterations; tag `Feature: altar-update, Property 9: Share round-trips custom grids`
    - _Requirements: 9.1, 9.2_

  - [ ]* 5.19 Property test for out-of-range links
    - Add to `tests/ui/initialState.prop.test.ts`
    - **Property 10: Out-of-range links start a new altar** — **Validates: Requirements 9.3**
    - _Requirements: 9.3_

- [x] 6. **[BLOCKED: PR #32 handoff]** Canvas seam wiring in `startApp`
  - Start only after PR #32 is merged into `feature/altar-update` and `initCanvas` exposes `setGridSize`, `setCameraPose` and `setPaintingEnabled` as in the design's seam request. Until then `Canvas.ts` stays unchanged (Requirement 10.3). These tasks edit `src/ui/startApp.ts` only and never `Canvas.ts`.

  - [x] 6.1 **[BLOCKED: PR #32 handoff]** Draw the Altar at the loaded grid size
    - Edit `src/ui/startApp.ts`: before the first `canvas.restoreState`, call `canvas.setGridSize(state.grid.width, state.grid.height)` and `creatures.setGridSize(...)`
    - Add `let stash: Stash = EMPTY_STASH` next to `state`; in `loadState` (Demo, examples) and the Start blank path, call both `setGridSize` methods when the size differs and reset `stash` to `EMPTY_STASH`
    - _Requirements: 9.4, 7.6, 7.7, 10.3_

  - [x] 6.2 **[BLOCKED: PR #32 handoff]** Add the grid-size apply path
    - Edit `src/ui/startApp.ts`: add `applyGridSize(w, h)` that calls `resizeGrid(state, stash, w, h)`, stores the new `state` and `stash`, calls `canvas.setGridSize` (which clears Canvas's undo stack), `canvas.restoreState`, `creatures.setGridSize`, `setGameState` and `creatures.update`
    - Close the Inspector with `popover.focusCritter(null)` when its critter moved to the Stash; do not push the resize onto the Undo_History
    - _Requirements: 7.3, 7.4, 7.8, 7.9, 8.1, 8.2, 8.3_

  - [x] 6.3 **[BLOCKED: PR #32 handoff]** Enter and leave Freecam
    - Edit `src/ui/startApp.ts`: add `enterFreecam()` (pose from `poseFromCamera` of the current camera, `canvas.setPaintingEnabled(false)`) and `leaveFreecam()` (`canvas.setCameraPose(null)` to restore the Front_View, `canvas.setPaintingEnabled(true)`, pose reset to `frontViewPose(gridSize)`)
    - Neither helper touches `state`, the critters or the Undo_History
    - _Requirements: 6.2, 6.3, 6.4_

  - [x] 6.4 **[BLOCKED: PR #32 handoff]** Freecam input and per-frame pose
    - Edit `src/ui/startApp.ts`: track held W/A/S/D/Q/E/Z/C keys (ignored while focus is in an input, select or textarea; cleared on `blur`) and middle-drag deltas on `renderer.domElement` (suppress middle-click autoscroll)
    - In the render loop, while Freecam is active, call `step(pose, input, dt)` and `canvas.setCameraPose({ position, quaternion: poseToCameraQuaternion(pose) })`
    - _Requirements: 5.5, 5.6, 6.4_

  - [x] 6.5 **[BLOCKED: PR #32 handoff]** Confirm the step render path passes `next`
    - If PR #32 adds a Canvas step-render callback, pass the next state to `creatures.update(state, next)` from the `startApp` side of that callback; if it does not, task 1.4 already covers this, so record that in the handoff summary
    - _Requirements: 4.4_

- [x] 7. Wire the Freecam and grid controls
  - Also merged the Demo button into Examples here (the demo groove is the first entry; the Demo button is gone), per the team lead's comment on PR #33.
  - [x] 7.1 Freecam button and grid inputs in the toolbar
    - Edit `src/ui/toolbar.ts`: add a Freecam toggle `<button>` (`aria-pressed`, `title`, `aria-label`) and labelled width and height `<input type="number" min="8" max="32" step="1">` to the camera cluster from task 2.3
    - Extend the toolbar connect API with `onFreecamToggle`, `onGridSizeChange(w, h)`, `syncFreecam(active)` and `syncGridSize(w, h)`
    - _Requirements: 6.1, 7.1, 1.4_

  - [x] 7.2 Styles for the new controls
    - Edit `src/ui/spookyHudStyles.ts`: give the Freecam button and grid inputs 44×44 px hit areas, the HUD contrast tokens and a pressed state, and keep the camera cluster inside 390 px
    - _Requirements: 1.4, 1.5, 1.6_

  - [x] 7.3 Connect the Freecam button and the Esc key
    - Edit `src/ui/startApp.ts`: the Freecam button calls `enterFreecam` or `leaveFreecam` and `toolbar.syncFreecam`; Esc calls `leaveFreecam` only while Freecam is active and the start card is not visible
    - _Requirements: 6.1, 6.2, 6.3, 6.4_

  - [x] 7.4 Connect the grid inputs
    - Edit `src/ui/startApp.ts`: on `change`, pass the values through `clampGridSize` to `applyGridSize`, then `toolbar.syncGridSize` with the clamped size; also sync after `loadState`, Start blank and the initial link load
    - Confirm Share and `writeShareHash` encode `state` (the Active_Field) and never the Stash
    - _Requirements: 7.1, 7.2, 9.1_

- [~] 8. Final checkpoint - validation and handoff summary
  - Run `npm run lint`, `npm test` and `npm run build` in `TombsPad/`; confirm required Properties 3, 4, 7 and 9 pass at 100+ iterations
  - Run `git log 887dd5f.. --format=%an -- src/render/scene/Canvas.ts` and confirm only part A's PR #32 commits touch `Canvas.ts`
  - Browser pass: Freecam enter, fly, Esc and button exit to the Front_View with no painting; grid at 8, 16 and 32, with shrink then grow restoring the work and Undo keeping the size; a custom-size Share link reloading at its size
  - Handoff summary for the PR: what shipped, which BLOCKED tasks are done or still waiting, the seam methods used, `GRAVEYARD_BOUNDS` to tune with part A, and the `View` toggle move from task 2.3
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional and can be skipped for the Friday video. Tasks 5.4, 5.5, 5.11 and 5.18 are required property tests.
- Section 6 is blocked on the PR #32 handoff from part A. Tasks 5.16 and 5.18 are gated behind task 6.1, so `initialState.ts` accepts 8–32 links only once Canvas can draw them.
- Section 7 waits for section 6 by request, so the Freecam button and grid inputs only appear when they can act on the scene.
- Task 5.14 (`CreatureRenderer.setGridSize`) fills a gap in `design.md`: the renderer takes its grid size once, in the constructor.
- Properties 9 and 10 go in a new `tests/ui/initialState.prop.test.ts`, following the repo's `.prop.test.ts` convention, while the unit cases stay in `tests/ui/initialState.test.ts`.
- DOM and CSS work (sections 2, 3 and 7) is checked by lint, build and the browser checkpoints, because Vitest runs in Node without jsdom.
- Tasks that write the same file are in different waves.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2", "1.3", "1.4"] },
    { "id": 2, "tasks": ["2.1", "2.2"] },
    { "id": 3, "tasks": ["2.3", "2.4"] },
    { "id": 4, "tasks": ["2.5"] },
    { "id": 5, "tasks": ["3.1", "3.2"] },
    { "id": 6, "tasks": ["3.3", "3.4"] },
    { "id": 7, "tasks": ["3.5"] },
    { "id": 8, "tasks": ["4"] },
    { "id": 9, "tasks": ["5.1", "5.8", "5.14"] },
    { "id": 10, "tasks": ["5.2", "5.4", "5.9", "5.15"] },
    { "id": 11, "tasks": ["5.3", "5.5", "5.10", "5.11"] },
    { "id": 12, "tasks": ["5.6", "5.12"] },
    { "id": 13, "tasks": ["5.7", "5.13"] },
    { "id": 14, "tasks": ["6.1"] },
    { "id": 15, "tasks": ["6.2", "5.16"] },
    { "id": 16, "tasks": ["6.3", "5.17", "5.18"] },
    { "id": 17, "tasks": ["6.4", "5.19"] },
    { "id": 18, "tasks": ["6.5"] },
    { "id": 19, "tasks": ["7.1", "7.2"] },
    { "id": 20, "tasks": ["7.3"] },
    { "id": 21, "tasks": ["7.4"] },
    { "id": 22, "tasks": ["8"] }
  ]
}
```
