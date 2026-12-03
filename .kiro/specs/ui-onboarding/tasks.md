# Implementation Plan: UI & Onboarding

## Overview

Build the pure logic first (pausable step, tempo/scale validation, share URL) with its tests, then wire it into the toolbar, `startApp`, and a start screen. Pure modules are tested in Vitest; DOM and frame-loop behavior is confirmed in a browser checkpoint. Every task keeps `tsc`, `npm run lint`, and `npm test` green. Only `src/ui/`, `tests/ui/`, and this spec folder are touched; `src/main.ts` and all other parts stay as they are.

Tasks marked with `*` are optional and may be skipped for the freeze. Task 1.9 (the share round-trip property test) is required.

## Tasks

- [x] 1. Pure playback and share logic with tests
  - [x] 1.1 Implement the pausable step wrapper
    - Create `src/ui/pausableStep.ts` with `createPausableStep(step: StepFunction): PausableStep`
    - Return `{ stepFn, setPaused, isPaused }`; `stepFn` closes over a `paused` flag
    - While paused, `stepFn(s)` returns `{ state: s, notes: [] }` without calling `step`; while running it returns `step(s)`
    - _Requirements: 2.2, 2.3_

  - [ ]* 1.2 Unit tests for the pausable step
    - Create `tests/ui/pausableStep.test.ts`
    - Test paused returns input state with empty notes, running returns `step(s)`, and `setPaused`/`isPaused` toggle correctly
    - _Requirements: 2.2, 2.3, 2.4_

  - [ ]* 1.3 Property tests for the pausable step
    - Create `tests/ui/pausableStep.prop.test.ts` using `stateArb()` and a spy `step`
    - **Property 1: Paused step is the identity with no notes** — **Validates: Requirements 2.2**
    - **Property 2: Running step passes through to the wrapped step** — **Validates: Requirements 2.3**
    - Run 100+ iterations each
    - _Requirements: 2.2, 2.3_

  - [x] 1.4 Implement tempo and scale validation
    - Create `src/ui/playbackSettings.ts` with `normalizeTempo(raw: number): number | null` and `isScaleId(value: unknown): value is ScaleId`
    - `normalizeTempo` returns `null` for non-finite input, otherwise rounds and clamps to `[TEMPO_MIN, TEMPO_MAX]`; import the bounds and `SCALE_IDS` from `src/core/model/index.js`
    - _Requirements: 3.2, 3.3, 4.2, 4.3_

  - [ ]* 1.5 Unit tests for validation
    - Create `tests/ui/playbackSettings.test.ts`
    - `normalizeTempo` on 20, 300, 119.6, 10, 500, NaN, Infinity, -Infinity; `isScaleId` on each member and on non-members
    - _Requirements: 3.2, 3.3, 4.2, 4.3_

  - [ ]* 1.6 Property tests for validation
    - Add to `tests/ui/playbackSettings.prop.test.ts`
    - **Property 3: Tempo normalization stays an integer within bounds** — **Validates: Requirements 3.2, 3.3**
    - **Property 4: Scale validation matches SCALE_IDS membership** — **Validates: Requirements 4.2, 4.3**
    - Run 100+ iterations each
    - _Requirements: 3.2, 3.3, 4.2, 4.3_

  - [x] 1.7 Implement the share URL builder
    - Create `src/ui/shareUrl.ts` with `buildShareUrl(baseUrl: string, state: State): string`
    - Strip any existing hash from `baseUrl`, then append `'#' + encodeState(state)`
    - _Requirements: 5.2_

  - [ ]* 1.8 Unit tests for the share URL builder
    - Create `tests/ui/shareUrl.test.ts`
    - Test a base URL with no hash, with an existing hash, and with a query string; assert the result is `base + '#' + encodeState(state)`
    - _Requirements: 5.2_

  - [x] 1.9 Property test for the share round trip (required)
    - Create `tests/ui/shareUrl.prop.test.ts` using `stateArb({ width: 16, height: 16 })` from `tests/core/model/arbitraries.ts` and an arbitrary base URL
    - **Property 5: Share link round-trips to an equal state** — **Validates: Requirements 8.1, 5.2**
    - Take the hash of `buildShareUrl(base, state)`, assert `resolveInitialState(hash).source === 'link'` and `.state` deep-equals the input; run 100+ iterations
    - _Requirements: 8.1, 5.2_

- [x] 2. Build the start screen overlay module
  - Create `src/ui/startScreen.ts` with `mountStartScreen(container, options): StartScreenHandle`
  - Full-window overlay in the toolbar style: title, one-line explanation, three steps (paint, place a critter, press Start), and a native Start `<button>`
  - Set initial focus on the Start button; a single `start()` routine (called by click, Enter, and Escape) invokes `options.onStart()` then removes the overlay and its listeners
  - Add the overlay's CSS to the toolbar's injected `<style>` block
  - _Requirements: 1.1, 1.2, 1.5, 1.6, 9.4_

- [x] 3. Add playback and share controls to the toolbar
  - Extend `src/ui/toolbar.ts`: change `connect` to accept a `ToolbarPlayback` and add `focusFirstControl()` and `syncPlayback()`
  - Add a Play/Pause `<button>` with `aria-pressed`, a tempo group (`−` button, `<input type="number" min="20" max="300" step="5">`, `+` button), a scale `<select>` built from `SCALE_IDS`, and a Share `<button>`, styled like the existing groups
  - Wire each control to `playback` and call `syncPlayback()` after a change so the shown tempo/scale/pressed state is re-read from the getters
  - _Requirements: 2.1, 3.1, 3.5, 4.1, 4.5, 5.1, 9.1, 9.2, 9.3_

- [x] 4. Integrate controls, holds, and the start screen in startApp
  - Edit `src/ui/startApp.ts`: build `createPausableStep(step)` and install its `stepFn` through the existing `setStepFn` wrapper
  - Build the `ToolbarPlayback` object (pause via `pausable.setPaused` + one `creatures.interpolate(1)` snap; tempo via `normalizeTempo`; scale via `isScaleId`; share via `buildShareUrl` + `history.replaceState` + a clipboard copy with a selectable-field fallback and a "Link copied" message) and pass it to `toolbar.connect`
  - Replace the one-frame hold with the combined hold: hold interpolation at 1 while `paused`, or until `stepsTaken` changes after the beat phase wraps; otherwise interpolate at the current phase
  - Mount the start screen (its `onStart` calls `startAudio()` inside the gesture and `toolbar.focusFirstControl()`), remove the old `AUDIO_HINT` and its one-shot `pointerdown` listener, and add `window.addEventListener('hashchange', () => location.reload())`
  - _Requirements: 1.3, 1.4, 1.7, 2.4, 2.5, 2.6, 3.4, 4.4, 5.3, 5.4, 5.5, 5.6, 6.1, 7.1, 7.2, 7.3_

- [x] 5. Checkpoint - core onboarding and controls
  - Run `npm test`, `npm run lint`, and the type check; confirm Properties 1-5 pass
  - Browser check: start screen (click, Enter, Escape; focus on Start then toolbar; no leftover hint), play/pause stops/resumes with no backward slide, tempo and scale change the sound, Share copies a link and shows "Link copied", pasting a new share link reloads to it
  - Ensure all tests pass, ask the user if questions arise.

- [x]* 6. Add control tooltips
  - Edit `src/ui/toolbar.ts` to set a `title` and a matching `aria-label` on each new control (Play/Pause, tempo buttons and input, scale select, Share), using no external library
  - _Requirements: 10.1_

- [x]* 7. Add example paintings
  - Create `src/ui/examplePaintings.ts` with `getExamplePaintings()` returning two or three presets built from `createInitialState()` and `withCell`
  - Add a small preset picker to the toolbar and load a chosen preset in `startApp` through the same routine that applies `resolveInitialState`'s result at load
  - Add `tests/ui/examplePaintings.test.ts` asserting each preset is a valid 16x16 State with the expected cells and critters
  - _Requirements: 11.1, 11.2_

- [~] 8. Final checkpoint - build and browser pass
  - Run `npm run build` (type check plus production build), `npm run lint`, and `npm test`
  - Full browser pass including keyboard-only operation, visible focus, `aria-pressed` on the toggle, and the clipboard-unavailable fallback (selectable field)
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional and can be skipped for the freeze; Task 1.9 is required by the spec constraints.
- Pure logic (Tasks 1.1, 1.4, 1.7) carries all property tests; DOM and frame-loop behavior (Tasks 2, 3, 4) is verified in the browser checkpoints.
- Each task references specific requirement clauses for traceability.
- Only `src/ui/`, `tests/ui/`, and `.kiro/specs/ui-onboarding/` are modified; `src/main.ts` and every other part stay unchanged.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1", "1.4", "1.7", "2", "3"] },
    { "id": 1, "tasks": ["1.2", "1.3", "1.5", "1.6", "1.8", "1.9"] },
    { "id": 2, "tasks": ["4"] },
    { "id": 3, "tasks": ["5"] },
    { "id": 4, "tasks": ["6"] },
    { "id": 5, "tasks": ["7"] },
    { "id": 6, "tasks": ["8"] }
  ]
}
```
