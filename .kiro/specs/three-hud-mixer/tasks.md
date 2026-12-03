# Implementation Plan: Three HUD Mixer

## Overview

Three HUD Mixer ships **after the Friday 10:00 WIB video**. The video build uses DOM_HUD only. DOM_HUD stays the default at each viewport until that viewport's rollout gate passes, and it stays the fallback afterwards. Until then HUD_3D opens only with `?hud=3d`. The rollout flags in `src/ui/three/rollout.ts` start as `false`, and only the separate Desktop_Rollout_Step and Mobile_Rollout_Step PRs flip them (tasks 17 and 19).

The work runs in this order:

1. Handoff requests to other parts (comments only).
2. Pure modules with their property tests. They need nothing from other parts and run in Node without WebGL.
3. The 3D tombstone model, built so it can be unit-tested against bare Three.js objects without a GPU.
4. The Frame_Manager, the audio binding, the DOM Control_Overlay and the bootstrap.
5. The Stage 1 to 4 prototype gates, each with the stage's own build tasks before it.
6. Fallback and context loss.
7. The two rollout PRs, each behind its gate.

All new code goes in `src/ui/three/`, and all new tests go in `tests/ui/three/` (part B, `zenquessence`). Part B may also edit `src/render/effects/bloom.ts` if needed (task 7.1). These tasks never edit `src/render/scene/**`, `src/audio/**`, `src/core/model/**`, `src/core/share/**` or `.kiro/ownership.json`. Each change those files need is a handoff request (section 1, task 6.12), listed in the design's [Needs from other parts](design.md#needs-from-other-parts). The four Shared_UI_Files (`src/ui/startApp.ts`, `src/ui/toolbar.ts`, `src/ui/spookyHudStyles.ts`, `src/ui/initialState.ts`) belong to sendori until nabotz's Ownership_Map_Change returns them after PR #33 merges. Every task that edits one of them is marked **[BLOCKED: ownership.json return after #33 (H3)]**. Such a task may start earlier only with sendori's written agreement on the PR (Requirement 2.6). `spookyHudStyles.ts` and `initialState.ts` are not edited at all: HUD_3D styles go in its own `src/ui/three/overlayStyles.ts`.

Repo state at writing: local `feature/altar-update` HEAD `cd6a31a` (Canvas seams `setGridSize`, `setCameraPose`, `setPaintingEnabled`), with origin one commit ahead at `87eed7b` (sendori's `startApp` wiring for grid size and Freecam, and 8–32 share links). Pull `87eed7b` before task 8.1.

Every task keeps `npm run lint`, `npm test`, `npm run build` and `git diff --check` green. Tasks marked with `*` are optional. Tasks 2.2, 2.6, 3.2 and 4.2 are required property tests, and task 15.2 is a required lifecycle test (Requirement 19.7).

## Handoff record

One line per Needs_List entry (Requirement 24.3). Tasks 1.1–1.6 and 6.12 update the status on their line.

- H1 · `src/render/scene/Canvas.ts` · Frame_Manager seam (`setRenderManager`, `setAltarViewport`; `getDrawingBufferSize` not needed) plus `onContextLost`/`onContextRestored`, in the Frame_Manager_Canvas_PR after PR #33 and the Rune_Palette_Update · sendori · Posted https://github.com/nabotz/TombsPad/pull/33#issuecomment-7384579473 (2026-12-03)
- H2 · `src/audio/` · `onChannelSettingsChange(listener): () => void` per Requirement 26 · sendori · Agreed by sendori in https://github.com/nabotz/TombsPad/pull/33#issuecomment-7383508584 (2026-12-03); no new comment needed; HUD_3D uses the temporary re-read adapter until it lands (task 13.1)
- H3 · `.kiro/ownership.json` · Ownership_Map_Change returning the four Shared_UI_Files to part B after PR #33 · nabotz · Agreed (chat, 2026-12-03); recorded https://github.com/nabotz/TombsPad/pull/33#issuecomment-7384901326
- H4 · `.kiro/specs/three-hud-mixer/tombspad-engraved-mixer.html` · commit the Design_Reference before stage 1 · nabotz · Agreed (chat, 2026-12-03); recorded in https://github.com/nabotz/TombsPad/pull/33#issuecomment-7384901326; commit pending
- H5 · `src/ui/toolbar.ts`, `src/ui/startApp.ts` · agree who edits which part of the Grid Pattern wiring after the files return · sendori ↔ zenquessence · Posted https://github.com/nabotz/TombsPad/pull/33#issuecomment-7385019912 (2026-12-03)
- H6 · Reference_Phone Device_Record · model, RAM, Android and Chrome versions; least powerful phone wins · team · Posted in https://github.com/nabotz/TombsPad/pull/33#issuecomment-7385019912 (2026-12-03); device details pending
- H7 · `src/render/scene/runePalette.ts` · new note-glow mask export, only if task 6.8 finds one is needed · sendori · Provided as `drawRuneMask(path)` in PR #35 (2026-12-03); switch `runeGlyphs.ts` to it once #35 merges (task 6.8 had chosen drawRune alpha)

## Tasks

- [x] 1. Handoff requests to other parts
  - Each sub-task only posts a PR comment (for example `gh pr comment 33 --body-file <file>`) tagging the owner and linking to the matching row of [Needs from other parts](design.md#needs-from-other-parts), then updates its line in the Handoff record above with the comment link and the date. No sub-task edits the owner's files.

  - [x] 1.1 Post handoff H1: Canvas frame-manager seam and context loss (sendori)
    - Comment on PR #33. Tag `@sendori` and link the `Canvas.ts` row of the Needs_List and the design's "Canvas.ts seam request" table
    - List the members that move to the Frame_Manager (renderer `setSize`, `setViewport`/`setScissor`, the `render` call, resize handling) and the members that stay working (`getSceneHandles`, `setRenderOverride`, `setCameraPose`, `setPaintingEnabled`, `setGridSize`, `onResize`, `getViewportWorldHeight`)
    - State that `TILT_DEG` and the Freecam pose conventions stay unchanged, and that the PR is opened after PR #33 and the Rune_Palette_Update, as its own PR
    - Ask whether the Canvas raycast needs the Altar_Area rectangle once the shared canvas also covers the Mixer_Area (Requirements 5.6–5.8; see Notes)
    - Edit only `.kiro/specs/three-hud-mixer/tasks.md` (line H1)
    - _Requirements: 24.1, 24.2, 24.3, 24.4, 2.4, 2.5, 2.10, 3.1, 3.2, 3.3, 3.4, 3.6, 3.7, 3.8_

  - [x] 1.2 Post handoff H2: Settings_Subscription in `src/audio/` (sendori)
    - Comment on the relevant PR. Tag `@sendori` and link the `src/audio/` row and design section "Audio binding"
    - Quote the `ChannelSettingsChange` union and the Requirement 26 contract: synchronous, fires only on real change, catches throwing listeners, `kind: 'all'` exactly once after a reset or a Mixer_Preset_Import
    - Edit only `tasks.md` (line H2)
    - _Requirements: 24.1, 24.2, 24.3, 24.4, 2.3, 26.1, 26.2, 26.3, 26.4, 26.5, 26.6, 26.7, 26.8, 26.9_

  - [x] 1.3 Post handoff H3: Ownership_Map_Change (nabotz)
    - Comment on PR #33. Tag `@nabotz` and link the `.kiro/ownership.json` row: return `startApp.ts`, `toolbar.ts`, `spookyHudStyles.ts`, `initialState.ts` and `tests/ui/initialState.test.ts` to part B after #33 merges
    - Edit only `tasks.md` (line H3)
    - _Requirements: 24.1, 24.2, 24.3, 24.4, 2.6, 2.8_

  - [x] 1.4 Post handoff H4: Design_Reference commit (nabotz)
    - Comment tagging `@nabotz`. Ask for `tombspad-engraved-mixer.html` at `.kiro/specs/three-hud-mixer/` and the commit hash, and note that stage 1 cannot start without it
    - Edit only `tasks.md` (line H4)
    - _Requirements: 24.1, 24.2, 24.3, 23.14_

  - [x] 1.5 Post handoff H5: Grid Pattern wiring coordination (sendori)
    - Comment tagging `@sendori`. Propose who edits which part of `toolbar.ts` and `startApp.ts` once they return to part B (Open Question 3), and list the HUD_3D hooks planned in tasks 8.1, 11.4, 11.9 and 13.4 so the edits do not collide
    - Edit only `tasks.md` (line H5)
    - _Requirements: 24.1, 24.2, 24.3, 2.6_

  - [x] 1.6 Post handoff H6: Reference_Phone Device_Record (team)
    - Comment tagging `@sendori` and the other members. Ask for the exact model, RAM, Android version and Chrome version of each available Android phone, and state that the least powerful one becomes the Reference_Phone (Open Question 2)
    - Edit only `tasks.md` (line H6)
    - _Requirements: 24.1, 24.2, 24.3, 21.6, 23.19_

- [x] 2. Pure layout math
  - [x] 2.1 Implement `viewportScissor`
    - Create `src/ui/three/viewport.ts` with `Rect`, `BufferRect` and `viewportScissor(area, clip, dpr, maxDpr = 2)` as in the design's "Pure modules"
    - The viewport encodes the full area. The scissor is area ∩ clip, so it always lies inside the viewport. Cap dpr at `maxDpr`. A clip that misses the area, or non-finite input, gives a zero-area scissor
    - Import neither the DOM nor `THREE.WebGLRenderer`
    - _Requirements: 4.3, 4.4, 4.7, 4.8, 4.9, 22.1_

  - [x] 2.2 Property test: scissor inside the viewport (required)
    - Create `tests/ui/three/viewport.prop.test.ts` using fast-check over area rectangles, clip rectangles (including disjoint and partial) and dpr values (including above 2)
    - **Property 1: Scissor lies inside the viewport**
    - **Validates: Requirements 4.8, 4.9**
    - Run 100+ iterations; tag `Feature: three-hud-mixer, Property 1: Scissor lies inside the viewport`

  - [ ]* 2.3 Property test: projection from the full area
    - Add to `tests/ui/three/viewport.prop.test.ts`
    - **Property 2: Projection comes from the full area, clipping only moves the scissor**
    - **Validates: Requirements 4.3, 4.4, 5.8**
    - Run 100+ iterations; tag `Feature: three-hud-mixer, Property 2: Projection comes from the full area, clipping only moves the scissor`

  - [ ]* 2.4 Unit tests for `viewportScissor`
    - Create `tests/ui/three/viewport.test.ts`: fully off-screen clip gives a zero-area scissor; dpr 3 is capped to 2; an area scrolled half off screen keeps its viewport and halves its scissor
    - _Requirements: 4.4, 4.7, 6.5, 6.6_

  - [x] 2.5 Implement the fader mapping
    - Create `src/ui/three/faderMap.ts` with `levelToHandle(level, travel)` (0 at the bottom, `travel` at the top, level clamped to [0, 1]) and `handleToLevel(offset, travel)`
    - _Requirements: 9.2, 9.4, 22.1_

  - [x] 2.6 Property test: fader round trip (required)
    - Create `tests/ui/three/faderMap.prop.test.ts` over integer percents 0..100 and travels > 0
    - **Property 3: Fader level ↔ handle round-trip**
    - **Validates: Requirements 9.4, 9.5**
    - Run 100+ iterations; tag `Feature: three-hud-mixer, Property 3: Fader level ↔ handle round-trip`

  - [ ]* 2.7 Unit tests for the fader mapping
    - Create `tests/ui/three/faderMap.test.ts`: 0 %, 50 % and 100 % at travel 60 and 300; out-of-range levels clamp
    - _Requirements: 9.2, 9.4_

  - [x] 2.8 Implement the overlay projection
    - Create `src/ui/three/overlayProject.ts` with `OrthoParams`, `Anchor3` and `projectAnchor(anchor, area, cam, size?)` as in the design
    - Add `isAnchorInFrustum(anchor, cam)` so the overlay can hide a control whose anchor is outside the frustum (design "Error Handling")
    - _Requirements: 17.4, 17.5, 22.1_

  - [ ]* 2.9 Property test: overlay projection inside the area
    - Create `tests/ui/three/overlayProject.prop.test.ts` over anchors inside the frustum and area rectangles
    - **Property 4: Overlay projection stays inside the Layout_Area**
    - **Validates: Requirements 17.4, 17.5**
    - Run 100+ iterations; tag `Feature: three-hud-mixer, Property 4: Overlay projection stays inside the Layout_Area`

  - [ ]* 2.10 Unit tests for the overlay projection
    - Create `tests/ui/three/overlayProject.test.ts`: frustum centre maps to the area centre; corners map to area corners; an anchor outside the frustum is reported by `isAnchorInFrustum`
    - _Requirements: 17.4, 17.5_

- [x] 3. Pure status, mode and timing modules
  - [x] 3.1 Implement the status text
    - Create `src/ui/three/channelStatus.ts` with `ChannelStatus` and `statusText(muted, solo, anySolo)`, mirroring the `state` mapping in `syncChannelUI` of `src/ui/dawMixer.ts` (read only)
    - _Requirements: 22.2, 12.6, 12.7, 12.8, 12.9, 18.4_

  - [x] 3.2 Property test: status mapping matches `syncChannelUI` (required)
    - Create `tests/ui/three/channelStatus.prop.test.ts` with a reference mapping copied from `syncChannelUI` in `dawMixer.ts`, over all `muted`/`solo`/`anySolo` combinations
    - **Property 5: Status text matches the DOM mixer mapping**
    - **Validates: Requirements 22.2, 22.3, 22.4, 12.6, 12.7, 12.8, 12.9, 18.4**
    - Run 100+ iterations; tag `Feature: three-hud-mixer, Property 5: Status text matches the DOM mixer mapping`

  - [ ]* 3.3 Unit tests for the status text
    - Create `tests/ui/three/channelStatus.test.ts`: all 8 boolean combinations, including Mute and Solo both on giving `Muted`
    - _Requirements: 22.2, 18.4_

  - [x] 3.4 Implement HUD view selection and the rollout flags
    - Create `src/ui/three/hudMode.ts` with `ViewportClass`, `RolloutState`, `hasHudParam(search)` (query string only, never the `#v1` hash), `DESKTOP_MIN_WIDTH = 850`, `viewportClass(widthCssPx)` (`>= 850` desktop, else mobile) and `resolveHudView(search, viewport, rollout)` as in the design
    - Create `src/ui/three/rollout.ts` exporting `DESKTOP_ROLLOUT_MERGED = false` and `MOBILE_ROLLOUT_MERGED = false`. Only tasks 17 and 19 change them
    - _Requirements: 1.2, 1.3, 1.9, 1.12, 1.13, 1.14, 22.1_

  - [ ]* 3.5 Property test: HUD view selection
    - Create `tests/ui/three/hudMode.prop.test.ts` over query strings (with and without `hud=3d`, with other params, with `hud=3d` only in the hash), both viewport classes and all rollout states
    - **Property 6: HUD view selection follows opt-in, viewport default and opt-out**
    - **Validates: Requirements 1.2, 1.3, 1.9, 1.12, 1.14**
    - Run 100+ iterations; tag `Feature: three-hud-mixer, Property 6: HUD view selection follows opt-in, viewport default and opt-out`

  - [ ]* 3.6 Unit tests for HUD view selection
    - Create `tests/ui/three/hudMode.test.ts`: width 849 is mobile and 850 desktop; 390 mobile and 1280 desktop; Desktop_Rollout_Step merged with Mobile_Rollout_Step unmerged keeps mobile on DOM_HUD; opt-out after rollout starts DOM_HUD
    - _Requirements: 1.2, 1.3, 1.9, 1.12_

  - [x] 3.7 Implement the Pin pulse timing
    - Create `src/ui/three/pinPulse.ts` with `PIN_PULSE_MS = 220` and `pinLevel(elapsedMs, reducedMotion, durationMs?)`: lit through the duration, resting after; reduced motion gives a step with no ramp over the same duration; durations outside 150–400 are clamped
    - _Requirements: 12.1, 12.5, 12.12, 20.7_

  - [ ]* 3.8 Property test: Pin pulse timing
    - Create `tests/ui/three/pinPulse.prop.test.ts`
    - **Property 7: Pin pulse timing and reduced motion**
    - **Validates: Requirements 12.1, 12.5, 12.12**
    - Run 100+ iterations; tag `Feature: three-hud-mixer, Property 7: Pin pulse timing and reduced motion`

  - [x] 3.9 Implement the button press motion
    - Create `src/ui/three/buttonPress.ts` with `PRESS_MS = 140` (inside 80–200), `pressOffset(elapsedMs, reducedMotion)` for momentary presses (Audition, Play/Pause), and `seatOffset(latched)` for latched seats (Mute, Solo, active tool). Reduced motion jumps to the end state with no animation
    - Not named in `design.md`. It gives the "Button seats" row of the Tombstone model a pure, testable timing source
    - _Requirements: 9.6, 9.7, 9.8, 9.9, 9.10, 13.3, 20.7_

  - [ ]* 3.10 Unit tests for the button press motion
    - Create `tests/ui/three/buttonPress.test.ts`: offset is 0 at rest, below 0 mid-press, back to 0 at `PRESS_MS`; reduced motion has no intermediate values; `PRESS_MS` is within 80–200
    - _Requirements: 9.8, 9.9, 9.10_

- [x] 4. Pure settings and gesture modules
  - [x] 4.1 Implement change coalescing
    - Create `src/ui/three/settingsTypes.ts` with a local `ChannelSettingsChange` union and `Unsubscribe` type that mirror the design. This is temporary until H2 lands and task 13.1 replaces it with a type-only import from `src/audio/`
    - Create `src/ui/three/settingsCoalesce.ts` with `Coalesced` and `coalesce(changes)` as in the design
    - _Requirements: 18.14, 18.15, 22.1_

  - [x] 4.2 Property test: coalescing and full re-read (required)
    - Create `tests/ui/three/settingsCoalesce.prop.test.ts` over batches of the three change kinds
    - **Property 8: Change coalescing and full re-read**
    - **Validates: Requirements 18.14, 18.15**
    - Assert the `fullReread`/`master`/channel-set rules, idempotence, and order independence; run 100+ iterations; tag `Feature: three-hud-mixer, Property 8: Change coalescing and full re-read`

  - [ ]* 4.3 Unit tests for coalescing
    - Create `tests/ui/three/settingsCoalesce.test.ts`: empty batch does no work; a single `all`; a mixed batch of channel and master changes
    - _Requirements: 18.14, 18.15_

  - [x] 4.4 Implement the per-frame visual state
    - Create `src/ui/three/visualState.ts` with `HudVisualState`, `buildVisualState(snapshot, transient, nowMs, reducedMotion, isKit)` and `visualStateEqual(a, b)`
    - Per channel: Level, `statusText` with `anySolo` from the snapshot, Mute/Solo seat state, Octave disabled for kit presets, focus/press from `transient`, and Pin level from `pinLevel`, forced to rest while the channel is muted or solo-suppressed
    - `snapshot` is the value of `getAllChannelSettings()` and is never stored past the call. `visualStateEqual` lets the scene skip unchanged frames
    - _Requirements: 18.2, 18.4, 18.6, 18.8, 12.3, 12.4, 21.4, 22.1_

  - [ ]* 4.5 Unit tests for the visual state
    - Create `tests/ui/three/visualState.test.ts`: muted channel shows `Muted` and no Pin light; a channel suppressed by another Solo shows `Other channel soloed` and no Pin light; kit preset disables Octave; equal inputs give `visualStateEqual` true
    - _Requirements: 12.3, 12.4, 12.8, 18.6, 21.4_

  - [x] 4.6 Implement the Rail gesture rules
    - Create `src/ui/three/railGesture.ts` with `classifyGesture(start, dx, dy)` returning `'fader-level' | 'rail-swipe' | 'page-scroll' | 'none'` (a vertical drag that starts on a fader is `fader-level`, a horizontal swipe that starts in the gap is `rail-swipe`, a vertical drag elsewhere is `page-scroll`), `neighbourChannel(current, direction)` and `focusSlotAfterSwitch(controlId)` (keep the same control position in the new tombstone)
    - Not named in `design.md`. It gives the "Mobile gestures" row of the DOM overlay layout table a pure, testable rule
    - _Requirements: 15.5, 15.6, 15.7, 15.8, 15.9, 22.1_

  - [ ]* 4.7 Unit tests for the Rail gesture rules
    - Create `tests/ui/three/railGesture.test.ts`: vertical drag on a fader never classifies as `rail-swipe`; gap swipe left and right pick the neighbours; neighbours stop at Ghost and Spider; focus slot stays the same id
    - _Requirements: 15.6, 15.7, 15.8_

  - [ ]* 4.8 Guard test for pure-module imports
    - Create `tests/ui/three/pureModules.test.ts`: read the sources of `viewport.ts`, `faderMap.ts`, `overlayProject.ts`, `channelStatus.ts`, `hudMode.ts`, `pinPulse.ts`, `buttonPress.ts`, `settingsCoalesce.ts`, `visualState.ts` and `railGesture.ts` and assert that none references `document`, `window` or `WebGLRenderer`
    - _Requirements: 22.1, 22.5_

- [x] 5. Checkpoint - pure modules
  - Run `npm run lint`, `npm test`, `npm run build` and `git diff --check` in `TombsPad/`; confirm required Properties 1, 3, 5 and 8 pass at 100+ iterations
  - Ensure all tests pass, ask the user if questions arise.

- [x] 6. Tombstone model (unit-testable without a GPU)
  - [x] 6.1 Shared stone material
    - Create `src/ui/three/stoneMaterial.ts`: one shared body `MeshStandardMaterial` (roughness ≥ 0.9) and a perimeter variant with higher-contrast grain, both using a `DataTexture` from `createSlateGrain()` imported unedited from `src/render/scene/slateGrain.ts`; the writing plane uses a finer grain repeat
    - `spookyStage.ts` does not export its stone colours, so define `0x3b3944`, `0x57535e` and `0x74717a` as constants here with a comment naming the source (see Notes)
    - Export `disposeStoneMaterials()`
    - _Requirements: 7.3, 8.1, 8.2, 8.3, 8.4, 8.5, 8.8_

  - [x] 6.2 Shared headstone geometry
    - Create `src/ui/three/tombstoneGeometry.ts`: a `THREE.Shape` with a flat base, straight sides, shoulders and a curved head, following the grave profile in `src/render/scene/spookyStage.ts` (read only). Extrude it with `ExtrudeGeometry` at depth > 0 and bevel ≤ 0.06 world units for the body and the plinth
    - Build each geometry once and return the same instance on every call; export a dispose function
    - _Requirements: 7.1, 7.2, 7.3_

  - [ ]* 6.3 Unit tests for geometry and material
    - Create `tests/ui/three/stoneModel.test.ts`: bevel ≤ 0.06 and depth > 0; flat base (min y equal across the base vertices); the same geometry and material instances for four requests; roughness ≥ 0.9; dispose calls `dispose` on each
    - _Requirements: 7.1, 7.2, 7.3, 8.1_

  - [x] 6.4 Tombstone_View
    - Create `src/ui/three/tombstone.ts` with `createTombstoneView(channel, layout)`: body and plinth meshes from tasks 6.1–6.2, fader slot (lip, inner walls, floor darker than the lip), handle placed by `levelToHandle`, Mute/Solo/Audition seats placed by `buttonPress`, Pin in the channel accent (Ghost `#b4c9e4`, Pumpkin `#e8aa70`, Bat `#8bc7bb`, Spider `#d49bac`), and contact-shadow planes at the base and the slot corners
    - Use one shared `TOMBSTONE_LAYOUT` constant so Instrument, Octave and Reverb sit at the same place on every tombstone and Mute, Solo and Audition sit at the base
    - The view has zero rotation on every axis. `applyState(channelView)` only moves and recolours existing meshes and allocates nothing. `dispose()` frees what this view created
    - _Requirements: 7.4, 7.5, 7.6, 7.7, 8.6, 9.1, 9.2, 9.6, 9.7, 9.11, 9.12, 21.3_

  - [ ]* 6.5 Unit tests for Tombstone_View
    - Create `tests/ui/three/tombstone.test.ts` against a bare `THREE.Scene`: handle at the bottom for Level 0 and the top for Level 1; Mute and Solo seats below rest while latched; Pin colour per channel; zero rotation; `applyState` creates no geometry, material or texture; `dispose` frees everything created
    - _Requirements: 7.5, 7.6, 7.7, 9.2, 9.6, 9.7, 21.3_

  - [x] 6.6 Engraving_Mask
    - Create `src/ui/three/engraving.ts`: `createEngravingMask(name, scale)` draws the name into a `CanvasTexture` in Cinzel 600 only after `document.fonts.load('600 …px Cinzel')` resolves. It uses the existing `@font-face` from the HUD styles, so no new font request. On rejection it draws in the serif fallback and logs exactly one warning per session
    - The mask feeds both `map` and `bumpMap`. The groove fill is darker than the writing plane, with a soft lower-lip highlight
    - Add the pure helpers `engravingCanvasSize(textHeightCssPx, dpr, zoom)`, which keeps strokes at 1 device px or more, and `fitLabel(text, maxWidth, measure)`, which cuts long preset names with an ellipsis
    - Expose `redraw(scale)` for DPR or zoom changes
    - _Requirements: 10.1, 10.2, 10.3, 10.4, 10.5, 10.6, 10.7, 11.1, 11.2, 14.3_

  - [ ]* 6.7 Unit tests for the engraving helpers
    - Create `tests/ui/three/engraving.test.ts`: `engravingCanvasSize` at dpr 1, 2 and zoom 2 keeps the minimum stroke ≥ 1 device px; `fitLabel` leaves short names alone and ends long names with `…`
    - _Requirements: 10.6, 14.3_

  - [x] 6.8 Rune glyphs
    - Create `src/ui/three/runeGlyphs.ts`: `runeGlyph(colorIndex)` returns `{ canvas, width, height, color }` from `drawRune(RUNES[colorIndex].path)` and `RUNES[colorIndex].color`, imported unedited from `src/render/scene/runePalette.ts`. Read the size from the returned canvas and use the canvas as drawn. Cache one `CanvasTexture` per index and dispose them on teardown
    - Keep no copy of rune paths or colours, and never read `name`
    - Decide whether a note-glow mask is needed beyond the returned canvas, and record the decision in the task 6.12 handoff
    - _Requirements: 25.1, 25.2, 25.3, 25.4, 25.5, 25.6, 25.7, 25.8, 25.9, 25.11_

  - [ ]* 6.9 Unit tests for rune glyphs
    - Create `tests/ui/three/runeGlyphs.test.ts` with `vi.mock` of `src/render/scene/runePalette.ts` returning fake canvases of a non-64 size and renamed entries: the glyph is chosen by index only; the size comes from the canvas; the colour comes from `RUNES[i].color`
    - _Requirements: 25.3, 25.4, 25.7, 25.9_

  - [x] 6.10 UI_Scene builder
    - Create `src/ui/three/uiScene.ts` with `createUiScene({ channels, viewport })` returning the design's `UiSceneHandle`: an `OrthographicCamera` facing the scene straight on, the UI_Scene's own lights (a soft key light along the direction of `x=-6, y=11, z=5` plus a low ambient, never the altar lights), and one Tombstone_View per entry in `channels`. `hud3d` passes `['pumpkin']` until stage 3
    - Implement `anchors()`, `applyVisualState(view)` (skip when `visualStateEqual` with the last state), `layout(viewport, visibleChannel)` and `dispose()`
    - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.8, 16.1, 16.3, 21.3, 21.4_

  - [ ]* 6.11 Unit tests for the UI_Scene
    - Create `tests/ui/three/uiScene.test.ts`: the scene holds only HUD objects and its own lights; the camera is orthographic with no rotation; a repeated equal visual state does no mesh update; anchors exist for every control of the Pumpkin tombstone
    - _Requirements: 6.2, 6.3, 6.8, 21.4_

  - [x] 6.12 Post handoff H7: note-glow mask (sendori, conditional)
    - Start after task 6.8. If a glow mask is needed, comment tagging `@sendori` and link the `runePalette.ts` row. Ask for a **new** export and no change to `drawRune`. If no mask is needed, post nothing
    - Edit only `tasks.md` (line H7), setting it to "Posted <link>" or "Not needed"
    - _Requirements: 25.10, 24.1, 24.2, 24.3_

- [x] 7. Frame_Manager, audio binding, Control_Overlay and bootstrap
  - [x] 7.1 Altar pass with bloom
    - Create `src/ui/three/altarPass.ts` with `renderAltarWithBloom(target, viewport)`. It wraps `setupBloom` from `src/render/effects/bloom.ts` with `DEFAULT_BLOOM` (`strength` 0.45, `radius` 0.32, `threshold` 0.83), renders into a target the size of the Altar_Area in buffer px, and composites into the altar viewport, with colour conversion and tone mapping applied once
    - Edit `src/render/effects/bloom.ts` (part B) only if `BloomSetup.setSize` cannot size an altar-only target. Keep `DEFAULT_BLOOM` and the existing callers unchanged
    - _Requirements: 5.1, 5.2, 5.3, 5.4_

  - [x] 7.2 Frame_Manager
    - Create `src/ui/three/FrameManager.ts` with `LayoutArea`, `FrameManagerDeps` and `createFrameManager(deps, areas)` as in the design. `deps.renderer` is typed as the subset of `WebGLRenderer` it calls, so tests can pass a fake
    - Add the option `ownsSize: boolean`. While it is `false` (the stage 1 prototype), the manager draws through `getSceneHandles().renderer` from inside `setRenderOverride` and never calls `setSize`. While it is `true` (task 13.4), `syncSizes()` updates the canvas size, every viewport and scissor, and the bloom target on container or DPR change before the next frame
    - Pass order: the altar pass clears colour and depth, then the bloom composite, then one UI pass per visible open UI area, clearing depth only. Skip closed or fully off-screen areas. Cap dpr at 2
    - Implement `altarViewportHeightBufferPx()`, `rebuildTargets()` and `dispose()`, with counters of created and disposed render targets for task 15.2
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7, 4.10, 5.5, 6.1, 6.5, 6.6, 21.5, 19.7_

  - [ ]* 7.3 Unit tests for the Frame_Manager
    - Create `tests/ui/three/FrameManager.test.ts` with a fake renderer recording calls: pass order; scissor set inside the viewport per pass; mixer pass skipped when closed or off screen; at most altar + composite + one pass per visible UI area; DPR 3 capped to 2; with `ownsSize` a DPR change resizes the bloom target before the next `renderFrame`
    - _Requirements: 4.5, 4.6, 4.7, 4.10, 6.5, 6.6, 21.5_

  - [x] 7.4 DOM Layout_Areas
    - Create `src/ui/three/layoutAreas.ts`: `createLayoutArea(id, element, clipElement?)` implementing `LayoutArea` with `fullRect()` from `getBoundingClientRect`, `visibleRect()` as the intersection with the window viewport and the optional clip ancestor (the Rail), or `null` when fully off screen, and `isOpen()`
    - Mark areas dirty from `ResizeObserver` and `scroll`; `dispose()` removes the observers and listeners
    - _Requirements: 4.3, 4.4, 4.5, 6.5, 6.6_

  - [x] 7.5 Audio binding with the temporary adapter
    - Create `src/ui/three/audioBinding.ts` with `createSettingsSource()` per the design. `snapshot()` always calls `getAllChannelSettings()`. Until H2 lands, `subscribe` returns a no-op unsubscribe
    - Add `createAudioActions(source, onChannelChange)` wrapping `setChannelPreset`, `setChannelVolume`, `setChannelMuted`, `setChannelSolo`, `setChannelOctave`, `setChannelReverbSend` and `previewInstrument` from `src/audio/AudioEngine.ts`, unedited. After each of its own setter calls it requests a re-read (temporary, Requirement 18.12). `setChannelPreset` also calls `onChannelChange`
    - Add `createRefreshQueue()`: listener notifications are only enqueued and folded with `coalesce` into one refresh in the next animation frame. The listener calls no setter
    - _Requirements: 18.1, 18.2, 18.5, 18.7, 18.8, 18.9, 18.12, 18.14, 18.15, 18.16, 2.3_

  - [ ]* 7.6 Unit tests for the audio binding
    - Create `tests/ui/three/audioBinding.test.ts` with `vi.mock` of `src/audio/AudioEngine.ts`: each action calls the matching setter once; a re-read follows each own setter call; Audition while muted calls `previewInstrument` and not `setChannelMuted`; three notifications in one frame give one refresh; the listener never calls a setter
    - _Requirements: 18.1, 18.5, 18.12, 18.14, 18.16_

  - [x] 7.7 Control_Overlay styles
    - Create `src/ui/three/overlayStyles.ts` that injects one stylesheet scoped under `body.tp-hud3d`, leaving `spookyHudStyles.ts` and the DOM_HUD class names unchanged. It covers the overlay host, absolutely positioned controls with hit areas of at least 44×44 px, a focus ring with 3:1 contrast or more using the HUD tokens, Source Sans 3 labels and status text at 12 px or more with 4.5:1 contrast, the Mixer_Area reserve element, and hiding the DOM mixer only while HUD_3D is active
    - Rely on the existing `@font-face` rules and request no font from another origin
    - _Requirements: 11.1, 11.2, 11.3, 11.4, 15.11, 17.2, 17.11, 19.4_

  - [x] 7.8 Control_Overlay
    - Create `src/ui/three/overlay.ts` with `createControlOverlay({ host, area, camera, actions, source })`. It creates semantic `button`, `input[type="range"]` and `select` elements from control descriptors keyed by the `MeshAnchor` ids
    - `position()` places each control with `projectAnchor`, and hides it with `isAnchorInFrustum`. It runs each frame before the draw
    - Accessible names follow the form `Pumpkin volume`. `aria-pressed` comes from the Audio_State. Disabled controls carry a `title` with the reason
    - Focus, blur, press and disabled changes are written into a `transient` record that `buildVisualState` reads. Overlay handlers never call Freecam or camera APIs
    - Stage 1 scope: the Pumpkin volume fader and Mute only; task 9.3 adds the rest
    - _Requirements: 17.1, 17.2, 17.3, 17.6, 17.7, 17.9, 17.10, 17.12, 16.4, 1.10_

  - [x] 7.9 HUD_3D bootstrap
    - Create `src/ui/three/hud3d.ts` with `startHud3d(options)` returning `Hud3dHandle | null`. It calls `resolveHudView(location.search, viewportClass(innerWidth), { desktopMerged, mobileMerged, optedOut })` using the flags from `rollout.ts`
    - When the result is DOM_HUD, return `null` without creating the UI_Scene, the Tombstone_Views or the Control_Overlay. When WebGL is unavailable, also return `null`, log once, and leave DOM_HUD untouched
    - Otherwise build `uiScene`, `layoutAreas`, `FrameManager` (`ownsSize: false`), the audio binding and the overlay, then add `tp-hud3d` to `body`
    - The handle exposes `frame(nowMs)`, which refreshes the queue, builds and applies the visual state, positions the overlay and renders through the Frame_Manager. It also exposes `pulse(type)`, `altarViewportHeightBufferPx()` and `teardown()`, which removes the class and disposes everything
    - Nothing here touches the Audio_State, the altar state or playback
    - _Requirements: 1.2, 1.3, 1.4, 1.5, 1.14, 19.1, 19.5, 19.6, 6.7, 18.9_

  - [ ]* 7.10 Unit tests for the bootstrap
    - Create `tests/ui/three/hud3d.test.ts` with injected factories and a fake `location`/`innerWidth`: without `?hud=3d` and with unmerged rollout, `startHud3d` returns `null` and calls no scene, view or overlay factory; with WebGL unavailable it returns `null`
    - _Requirements: 1.2, 1.4, 19.1_

  - [ ]* 7.11 Unit test: Share keeps `?hud=3d` and `#v1`
    - Create `tests/ui/three/shareQuery.test.ts`: `buildShareUrl` from `src/ui/shareUrl.ts` keeps `?hud=3d` in the query and writes a `#v1` hash that decodes to the same state
    - _Requirements: 1.13, 20.2_

- [ ] 8. Stage 1: one renderer, one Pumpkin tombstone and the altar viewport
  - [x] 8.1 **[BLOCKED: ownership.json return after #33 (H3); Design_Reference commit (H4)]** Hook HUD_3D into `startApp`
    - Requires `87eed7b` pulled. Edit `src/ui/startApp.ts` only. After the canvas and bloom setup, call `startHud3d` with `canvas.getSceneHandles()`, the bloom setup and `reducedMotion`. When it returns a handle, replace the `canvas.setRenderOverride(() => bloom.render())` call (around line 72) with one that calls `hud.frame`, so altar, composite and UI share the existing `requestAnimationFrame` loop (around line 457)
    - At the note call site that calls `toolbar.pulseChannel(note.critterType)` (around line 187), also call `hud?.pulse(note.critterType)`
    - When the handle is `null`, keep every existing line unchanged so the altar output is identical
    - May start before H3 lands only with sendori's written agreement on the PR (Requirement 2.6)
    - _Requirements: 1.4, 1.5, 6.7, 12.2, 23.1, 2.6, 3.5_

  - [~] 8.2 Stage 1 gate checkpoint
    - **[BLOCKED to start: Design_Reference commit (H4)]** (Requirement 23.14). **[BLOCKED to pass: sendori's Rune_Palette_Update merged]** (Requirement 23.17)
    - Run `npm run lint`, `npm test`, `npm run build` and `git diff --check`. Run `git log cd6a31a.. --format='%h %an' -- src/render/scene src/audio` and confirm no part B commit touches those folders
    - The user captures the Visual_Baseline from commit `9656fa6` (Play demo, default camera, mixer open) at a Desktop_Viewport and at 390×844, and names the commit and screenshots in `.kiro/specs/three-hud-mixer/verification-record.md`
    - With `?hud=3d`, the user compares framing, colour, bloom and Paint accuracy against the Visual_Baseline, and compares the rune glyphs and slot colours against the Rune_Palette_Update instead
    - The user checks that the Control_Overlay projection follows on window resize and page scroll
    - Screenshot comparison is only an aid; the user makes the final visual decision by hand and records the date and viewport. The agent does not report any visual check as passed
    - If a check fails, stay in stage 1 with DOM_HUD as the default (Requirement 23.12)
    - Ensure all tests pass, ask the user if questions arise.
    - _Requirements: 23.1, 23.2, 23.3, 23.12, 23.13, 23.14, 23.16, 23.17, 5.9, 22.6, 22.7, 22.8_

- [ ] 9. Stage 2: the Pumpkin tombstone complete and usable
  - [~] 9.1 Finish the tombstone face
    - Edit `src/ui/three/tombstone.ts`: apply the Engraving_Mask from task 6.6 to the face (`map` and `bumpMap`), add a focus-indicator mesh per control shown from `transient.focus`, and run momentary press motions from `pressOffset`
    - _Requirements: 10.3, 10.4, 10.5, 17.6, 17.7, 9.8, 9.10_

  - [~] 9.2 Slot travel and engraving scale in the UI_Scene
    - Edit `src/ui/three/uiScene.ts`: size the orthographic frustum from the Mixer_Area so the slot travel is at least 60 CSS px at 390×844. Call the engraving `redraw` when DPR or zoom changes (`matchMedia('(resolution: …)')`). Compute long-name ellipses with `fitLabel`
    - _Requirements: 9.3, 10.6, 10.7, 14.3_

  - [~] 9.3 Full Pumpkin controls in the overlay
    - Edit `src/ui/three/overlay.ts`: add the vertical volume range (`aria-orientation="vertical"`, `touch-action: none` so a vertical drag never scrolls the Rail), Mute, Solo, Audition, Instrument `select` (full names in the options, accessible name and `title`), Octave `select` (disabled with the dash placeholder and a `title` reason for kit presets) and Reverb range
    - Add a status line positioned at its anchor with `aria-live="polite"`. Reuse the DOM_HUD class names `.tomb`, `.tomb-title`, `.well`, `.chip` and `.playing` where the overlay mirrors those parts
    - _Requirements: 17.8, 17.9, 17.10, 17.12, 18.1, 18.5, 18.6, 18.7, 14.3, 14.4, 15.7, 12.6, 12.7, 12.8, 12.9, 12.10_

  - [~] 9.4 Connect transient state and per-frame visual state
    - Edit `src/ui/three/hud3d.ts`: build the visual state each frame from `source.snapshot()`, the overlay's `transient` record, `performance.now()` and `prefers-reduced-motion`, then call `uiScene.applyVisualState`. When nothing changed, skip the Tombstone_View update work
    - _Requirements: 18.2, 18.3, 18.8, 21.3, 21.4, 20.7_

  - [ ]* 9.5 Unit test for slot travel
    - Add to `tests/ui/three/uiScene.test.ts`: with a 390-wide Mixer_Area, the projected slot travel is at least 60 CSS px
    - _Requirements: 9.3_

- [~] 10. Stage 2 gate checkpoint
  - Run `npm run lint`, `npm test`, `npm run build` and `git diff --check`
  - The user checks at 390×844 with `?hud=3d`: the fader by finger, keyboard focus on every Pumpkin control, a long preset name (ellipsis on stone, full name in the menu and tooltip), the `Other channel soloed` status, and engraving readability at 200 % zoom
  - The user compares the stone, engraving and layout against the Design_Reference and records the result in `verification-record.md`. The agent does not report any visual check as passed
  - If a check fails, the other three tombstones do not copy the shape yet (Requirement 23.6)
  - Ensure all tests pass, ask the user if questions arise.
  - _Requirements: 23.4, 23.5, 23.6, 23.12, 23.15, 10.8, 17.11, 22.9_

- [ ] 11. Stage 3: four tombstones, transport, tool picker and the Rail
  - [~] 11.1 Control rack, transport and tool picker meshes
    - Create `src/ui/three/controlRack.ts`: rack, Play/Pause, tempo and scale controls, and the tool picker (Paint, Erase, Critter, Undo, and the eight Rune_Keys from `runeGlyphs`). They use the same bevel profile, stone material and light direction as the tombstones
    - The active tool seat sits pressed in via `seatOffset`. Play/Pause uses `pressOffset`. Expose anchors and `dispose()`
    - _Requirements: 13.1, 13.3, 8.7, 25.1, 25.3, 9.9_

  - [~] 11.2 Four tombstones and both layouts in the UI_Scene
    - Edit `src/ui/three/uiScene.ts`: accept the control rack from task 11.1. `layout('desktop')` places the four tombstones side by side with one base line, fader axis and button row. `layout('mobile', visibleChannel)` frames one full tombstone. Positions of every Mesh_Control do not depend on the World_Camera or the camera mode
    - _Requirements: 14.1, 14.2, 15.3, 16.1, 16.2, 16.3_

  - [ ]* 11.3 Unit tests for the rack and layouts
    - Create `tests/ui/three/controlRack.test.ts`, mocking `runePalette.ts`: the rune keys come from `RUNES` by index, and the active tool seat sits below rest. Add to `tests/ui/three/uiScene.test.ts`: the desktop layout shares one base line, fader axis and button row across the four views
    - _Requirements: 13.3, 14.2, 25.3_

  - [~] 11.4 Overlay for four channels, transport and tools
    - Edit `src/ui/three/overlay.ts`: create the Pumpkin control set for all four channels, plus transport and tool-picker controls. These call a `HudActions` interface defined here, with the same labels and tooltips as DOM_HUD and `aria-pressed` on the active tool
    - _Requirements: 13.2, 13.3, 17.1, 17.9, 1.10_

  - [~] 11.5 Mobile Rail
    - Create `src/ui/three/rail.ts`: the four named channel buttons (Ghost, Pumpkin, Bat, Spider) with `aria-current`, scroll-snap of the Mixer_Area to the visible channel, and gesture handling through `classifyGesture`. On a switch it keeps focus on the same control position via `focusSlotAfterSwitch`, and it reads and writes no channel setting
    - _Requirements: 15.3, 15.5, 15.6, 15.7, 15.8, 15.9, 15.13, 15.14_

  - [~] 11.6 Mobile Rail and Mixer_Area styles
    - Edit `src/ui/three/overlayStyles.ts`: below 850 px the open Mixer_Panel sits inline below the altar at 285–300 px high, with the Altar_Area at 303 px or more. Channel buttons are 44×44 px or more, and the page has no horizontal scroll at 390 px
    - _Requirements: 15.2, 15.4, 15.10, 15.11_

  - [~] 11.7 **[BLOCKED: ownership.json return after #33 (H3); Grid Pattern coordination (H5)]** Expose toolbar actions and the mixer state
    - Edit `src/ui/toolbar.ts` only: add to the `Toolbar` interface a `hudActions()` returning the existing Play/Pause, tempo, scale, tool and rune handlers as the `HudActions` shape from task 11.4, plus `isMixerOpen()` and `onMixerToggle(cb)`. Keep every existing handler, class name and ARIA unchanged
    - May start before H3 lands only with sendori's written agreement on the PR (Requirement 2.6)
    - _Requirements: 13.2, 15.1, 15.2, 19.4, 2.6_

  - [~] 11.8 Wire stage 3 into the bootstrap
    - Edit `src/ui/three/hud3d.ts`: pass all four channels and the control rack, mount the Rail below 850 px, take `HudActions` and the mixer open state from `options`, start the mixer closed below 850 px, and skip the Mixer_Area pass while it is closed
    - _Requirements: 14.1, 14.5, 15.1, 15.3, 6.5_

  - [~] 11.9 **[BLOCKED: ownership.json return after #33 (H3); Grid Pattern coordination (H5)]** Pass toolbar actions from `startApp`
    - Edit `src/ui/startApp.ts` only: pass `toolbar.hudActions()`, `toolbar.isMixerOpen` and `toolbar.onMixerToggle` into `startHud3d`
    - May start before H3 lands only with sendori's written agreement on the PR (Requirement 2.6)
    - _Requirements: 13.2, 15.1, 2.6_

- [~] 12. Stage 3 gate checkpoint
  - Run `npm run lint`, `npm test`, `npm run build` and `git diff --check`
  - The user checks at a Desktop_Viewport that the demo opens with four tombstones visible without scrolling
  - The user checks at 390×844 that the mixer starts closed and all four channels are reachable. They then run the Channel_Switch_Stress_Check (50 switches over all four channels, using buttons and swipes): `aria-current` names the visible channel after each switch, the Audio_State is unchanged (compare `getAllChannelSettings()` in the console before and after), and Paint, Erase and Undo still hit the right cells
  - The user compares the stone, engraving and layout against the Design_Reference and records the result in `verification-record.md`. The agent does not report any visual check as passed
  - Ensure all tests pass, ask the user if questions arise.
  - _Requirements: 23.7, 23.8, 23.15, 14.5, 15.12, 15.13, 15.14_

- [ ] 13. Stage 4: subscription, Pin pulse and renderer ownership
  - [~] 13.1 **[BLOCKED: Settings_Subscription in `src/audio/` (H2)]** Switch the adapter to the subscription
    - Edit `src/ui/three/audioBinding.ts` only: `subscribe` delegates to `onChannelSettingsChange`, subscribes when HUD_3D starts and unsubscribes on teardown, and stops the re-read after own setter calls. Replace the local types with a type-only import from `src/audio/` and delete `src/ui/three/settingsTypes.ts`, updating the imports in `settingsCoalesce.ts`
    - _Requirements: 18.3, 18.10, 18.11, 18.13, 26.1, 26.2_

  - [ ]* 13.2 Unit tests for the subscription path
    - Update `tests/ui/three/audioBinding.test.ts`: subscribe on start, unsubscribe on teardown; a `kind: 'all'` change re-reads every channel; a change from outside HUD_3D refreshes in the next frame
    - _Requirements: 18.3, 18.10, 18.11, 18.15_

  - [~] 13.3 Pin pulse and the renderer-ownership switch
    - Edit `src/ui/three/hud3d.ts`: `pulse(type)` stores the trigger time per channel, and the visual state reads it through `pinLevel`. Muted or solo-suppressed channels do not light, and reduced motion shows a static lit state for the same duration
    - Expose `frameManager` on the handle and add `takeRendererOwnership()`, which switches the Frame_Manager to `ownsSize: true`. Task 13.4 calls it
    - _Requirements: 12.1, 12.2, 12.3, 12.4, 12.5, 12.12, 4.2_

  - [~] 13.4 **[BLOCKED: Frame_Manager_Canvas_PR (H1); ownership.json return after #33 (H3)]** Let the Frame_Manager own the renderer
    - Edit `src/ui/startApp.ts` only: when HUD_3D is active, call `canvas.setRenderManager(hud.frameManager)` and then `hud.takeRendererOwnership()`
    - Feed `creatures.setParticlePixelsPerUnit` with `hud.altarViewportHeightBufferPx() / canvas.getViewportWorldHeight()`, replacing the canvas-height rule in `applyParticleScale` while HUD_3D is active
    - When HUD_3D is off, keep the existing path
    - _Requirements: 4.1, 4.2, 4.5, 4.6, 5.5, 6.7, 3.3_

- [~] 14. Stage 4 gate checkpoint
  - Run `npm run lint`, `npm test`, `npm run build` and `git diff --check`
  - The user checks with `?hud=3d` at both viewports: Demo confirm, Paint, Erase and Undo, critter placement and Inspector, Play/Pause with notes on the beat, 3D, 2D and Freecam with the HUD unchanged, Share (link keeps `?hud=3d` and reloads the same state), every audio control and every preset
  - The user checks that a change in the DOM_HUD mixer (and through a Mixer_Preset_Import where it exists) appears in HUD_3D before the next frame
  - On the Reference_Phone, the user checks that playback stays stable while dragging a fader and scrolling the Rail, and records the Device_Record in `verification-record.md`
  - Ensure all tests pass, ask the user if questions arise.
  - _Requirements: 23.9, 23.10, 23.11, 18.13, 20.1, 20.2, 20.3, 20.4, 20.5, 20.6, 20.8, 21.2_

- [ ] 15. Fallback, context loss and opt-out
  - [~] 15.1 **[BLOCKED: Frame_Manager_Canvas_PR (H1)]** Context loss and restore
    - Edit `src/ui/three/hud3d.ts`: register `canvas.onContextLost` and `canvas.onContextRestored`. On loss, stop HUD_3D drawing, remove `tp-hud3d` so DOM_HUD shows within 1 s, and keep the overlay out of the tab order. On restore, call `frameManager.rebuildTargets()` and rebuild the engraving and rune textures, then return to HUD_3D only if it was enabled before the loss
    - Unregister both listeners on teardown. Never touch the Audio_State, the altar state, playback, tempo, scale or Undo
    - _Requirements: 19.2, 19.3, 19.5, 19.6, 19.10, 1.8_

  - [~] 15.2 Lifecycle leak test (required by Requirement 19.7)
    - Create `tests/ui/three/lifecycle.test.ts` with a fake Canvas seam and fake renderer: 20 loss/restore cycles and a teardown leave created minus disposed render targets at 0 and registered listeners at 0
    - _Requirements: 19.7_

  - [~] 15.3 Opt-out control
    - Edit `src/ui/three/overlay.ts`: add a labelled "Classic HUD" button that calls an `onOptOut` callback
    - The design does not name an opt-out control. This task proposes one. Confirm it with the user before task 17 (see Notes)
    - _Requirements: 1.9, 17.9_

  - [~] 15.4 Opt-out persistence and switch
    - Edit `src/ui/three/hud3d.ts`: on `onOptOut`, store `tombspad:hud = dom` in `localStorage` (ignore storage errors), tear down HUD_3D and show DOM_HUD without changing any state. At start, read the stored value into `RolloutState.optedOut`
    - _Requirements: 1.9, 19.5, 19.6_

- [~] 16. Checkpoint - fallback and context loss
  - Run `npm run lint`, `npm test`, `npm run build` and `git diff --check`; confirm task 15.2 passes
  - In a browser, the user forces `loseContext()` and `restoreContext()` through the `WEBGL_lose_context` extension. DOM_HUD shows within 1 s with every control working, HUD_3D returns after restore, and `getAllChannelSettings()` is unchanged
  - On the Reference_Phone with HUD_3D and the demo loaded, the user backgrounds and reopens TombsPad. They record in `verification-record.md` the Device_Record, whether the context was lost, which view showed on return, and how long recovery took
  - Ensure all tests pass, ask the user if questions arise.
  - _Requirements: 19.2, 19.3, 19.8, 19.9, 19.10_

- [~] 17. **[BLOCKED: Stage 4 gate (task 14) and fallback checkpoint (task 16)]** Desktop_Rollout_Step
  - Its own PR. Edit `src/ui/three/rollout.ts` only: set `DESKTOP_ROLLOUT_MERGED = true`. Viewports at 850 px or wider then start in HUD_3D, while mobile stays on DOM_HUD
  - `resolveHudView` takes the rollout state as a parameter, so no test changes are needed
  - _Requirements: 1.6, 1.7, 1.8, 1.12, 1.14_

- [~] 18. Mobile_Gate checkpoint
  - Run `npm run lint`, `npm test`, `npm run build` and `git diff --check`
  - In a browser at 390×844, the user runs the Requirement 15 layout checks and the Channel_Switch_Stress_Check
  - On the Reference_Phone, the user checks that a vertical fader drag does not scroll the Rail, that a gap swipe moves to the neighbour, that playback stays stable while dragging and scrolling, and that the fader handle moves within 100 ms of the finger
  - The user makes the Frame_Pacing_Recording (60 s after a stated warm-up, demo playing, mixer open): the average is 30 fps or more, and 5 % of frames or fewer take over 50 ms
  - The user records everything with the Device_Record in `verification-record.md`. The agent does not report any device or visual check as passed
  - Ensure all tests pass, ask the user if questions arise.
  - _Requirements: 23.18, 23.19, 15.7, 15.8, 21.1, 21.2, 21.6, 21.7, 21.8, 21.9, 21.10_

- [~] 19. **[BLOCKED: Stage 4 gate (task 14) and Mobile_Gate (task 18)]** Mobile_Rollout_Step
  - Its own PR, separate from task 17. Edit `src/ui/three/rollout.ts` only: set `MOBILE_ROLLOUT_MERGED = true`
  - _Requirements: 1.11, 1.12, 1.8_

- [~] 20. Final checkpoint
  - Run `npm run lint`, `npm test`, `npm run build` and `git diff --check`; confirm Properties 1, 3, 5 and 8 and task 15.2 pass
  - Run `git log cd6a31a.. --format='%h %an' -- src/render/scene src/audio src/core/model src/core/share .kiro/ownership.json` and confirm no part B commit touches those paths
  - Confirm every line in the Handoff record has a final status
  - Ensure all tests pass, ask the user if questions arise.
  - _Requirements: 2.1, 2.2, 2.3, 2.5, 20.8, 24.3_

## Notes

- Tasks marked with `*` are optional. Required: property tests 2.2, 2.6, 3.2 and 4.2, and the lifecycle test 15.2.
- Blocked tasks and what they wait for:
  - H1: tasks 13.4 and 15.1.
  - H2: task 13.1.
  - H3: tasks 8.1, 11.7, 11.9 and 13.4.
  - H4: task 8.1 and the start of the Stage 1 gate.
  - H5: tasks 11.7 and 11.9.
  - sendori's Rune_Palette_Update: passing the Stage 1 gate.
  - The task 14 and 16 checkpoints: the rollout tasks.
- `spookyHudStyles.ts` and `initialState.ts` are never edited. HUD_3D styles live in `src/ui/three/overlayStyles.ts`, and the 8–32 share range already landed in `87eed7b`.
- **Raycast gap.** Once the shared canvas covers both the Altar_Area and the Mixer_Area, the Canvas raycast must map the pointer through the altar viewport (Requirements 5.6–5.8). The design's seam table does not list this. Task 1.1 raises it with sendori. If it needs a seam, it belongs in the Frame_Manager_Canvas_PR.
- **Stone colours.** `spookyStage.ts` exports only `STAGE_BACKGROUND`, so task 6.1 keeps its own copy of the three stone colours with a source comment. If sendori prefers an export, that is a new Needs_List entry.
- **Design gaps filled.** `buttonPress.ts` (3.9), `visualState.ts` (4.4), `railGesture.ts` (4.6), `layoutAreas.ts` (7.4), `overlayStyles.ts` (7.7), `rail.ts` (11.5), `controlRack.ts` (11.1) and `rollout.ts` (3.4) are not named in `design.md`. They hold behaviour the design describes. The opt-out control and its `localStorage` key (15.3, 15.4) are a proposal to confirm with the user before rollout.
- **Order versus the design's stage table.** Context-loss work (section 15) comes after the Stage 4 gate, as requested, and both rollout tasks wait for its checkpoint. The design lists fallback under stage 4 components.
- The Verification_Record lives in `.kiro/specs/three-hud-mixer/verification-record.md`, written by the user at each checkpoint.
- Tasks that write the same file are in different waves.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1", "2.1", "2.5", "2.8", "3.1", "3.4", "3.7", "3.9", "4.1", "4.6"] },
    { "id": 1, "tasks": ["1.2", "2.2", "2.4", "2.6", "2.7", "2.9", "2.10", "3.2", "3.3", "3.5", "3.6", "3.8", "3.10", "4.2", "4.3", "4.4", "4.7"] },
    { "id": 2, "tasks": ["1.3", "2.3", "4.5", "4.8"] },
    { "id": 3, "tasks": ["1.4"] },
    { "id": 4, "tasks": ["1.5"] },
    { "id": 5, "tasks": ["1.6"] },
    { "id": 6, "tasks": ["5"] },
    { "id": 7, "tasks": ["6.1", "6.2", "6.6", "6.8", "7.1", "7.4", "7.5", "7.7", "7.11"] },
    { "id": 8, "tasks": ["6.3", "6.4", "6.7", "6.9", "6.12", "7.2", "7.6", "7.8"] },
    { "id": 9, "tasks": ["6.5", "6.10", "7.3"] },
    { "id": 10, "tasks": ["6.11", "7.9"] },
    { "id": 11, "tasks": ["7.10"] },
    { "id": 12, "tasks": ["8.1"] },
    { "id": 13, "tasks": ["8.2"] },
    { "id": 14, "tasks": ["9.1", "9.3"] },
    { "id": 15, "tasks": ["9.2"] },
    { "id": 16, "tasks": ["9.4", "9.5"] },
    { "id": 17, "tasks": ["10"] },
    { "id": 18, "tasks": ["11.1", "11.4", "11.5", "11.6"] },
    { "id": 19, "tasks": ["11.2", "11.7"] },
    { "id": 20, "tasks": ["11.3", "11.8"] },
    { "id": 21, "tasks": ["11.9"] },
    { "id": 22, "tasks": ["12"] },
    { "id": 23, "tasks": ["13.1", "13.3"] },
    { "id": 24, "tasks": ["13.2", "13.4"] },
    { "id": 25, "tasks": ["14"] },
    { "id": 26, "tasks": ["15.1", "15.3"] },
    { "id": 27, "tasks": ["15.2", "15.4"] },
    { "id": 28, "tasks": ["16"] },
    { "id": 29, "tasks": ["17"] },
    { "id": 30, "tasks": ["18"] },
    { "id": 31, "tasks": ["19"] },
    { "id": 32, "tasks": ["20"] }
  ]
}
```
