# Implementation Plan: custom-grid-camera-zoom

## Overview

This bugfix moves the built-in camera framing maths out of `src/render/scene/Canvas.ts` (which
needs WebGL and a DOM) into a new pure module, `src/render/scene/cameraFraming.ts`, then replaces
the single `max(w, h) / 16` multiplier with one that frames each axis by its own size, uses the
frame's shape, keeps every tile inside the frame in 3D Tilt, and never places the camera further
than today.

The work follows the bugfix order:

1. Extract today's framing into the pure module unchanged, so `solveFraming` starts out reproducing
   the bug (task 1).
2. Write the **exploration** property test against `solveFraming` and run it — it **fails** on the
   unfixed baseline, proving that rectangular grids and grids with a side over 16 cells are framed
   too far (task 2).
3. Write the **preservation** property tests and run them — they **pass** on the unfixed baseline,
   pinning 16x16, the non-dominant small grids, the lens and aim, the tile-inside guard and the
   reported viewport height (task 3).
4. Implement the fix in `cameraFraming.ts` and wire `Canvas.ts` (task 4).
5. Re-run the tests: the exploration property now passes and the preservation properties stay green
   (task 5).
6. Final checkpoint: type check, lint, tests, build, `git diff --check`, and a browser checklist for
   the parts that need a live WebGL context (task 6).

Every task edits only part A (`sendori`) paths: `src/render/scene/` and `tests/render/scene/`.
`src/ui/` (part B) and `src/core/share/` (part C) are not touched. The implementation language is
TypeScript (strict); tests use Vitest and fast-check, already in `devDependencies`. Property tests
live in `tests/render/scene/cameraFraming.prop.test.ts`, unit tests in
`tests/render/scene/cameraFraming.test.ts`, at least 100 iterations each, tagged
`Feature: custom-grid-camera-zoom, Property {n}: {title}`.

## Tasks

- [x] 1. Extract today's framing into a pure module (unfixed baseline)
  - [x] 1.1 Create `src/render/scene/cameraFraming.ts`
    - No Three.js and no DOM, mirroring `gridLayout.ts` / `altarViewport.ts` so it runs in Node
    - Declare the per-view framing numbers to match the constants in `Canvas.ts`: `B`
      (`BASE_HALF_EXTENT_3D = 11.05`, `BASE_HALF_EXTENT_2D = 11.4`), `baseFovDeg` (34 / 14),
      `tiltDeg` (30 / 0) and `aimDepthPerSigma` (`TARGET_Z_3D = 0.8` / 0), plus the tile heights
      used by the guard (`TILE_BASE_Y = -0.14`, `TILE_HEIGHT = 0.28`, bounce lift `0.14`)
    - Export `CameraView`, `ViewFraming`, `FramingResult`, `axisRatio(cells)` (= `rho(n)`), and
      `todayFraming(view, columns, rows, frameAspect)` using `sigma = max(columns, rows) / 16`
      exactly as today's `getBaseParams`, returning `distance`, `targetZ` and the visible
      half-extents (reuse `framingFov` from `altarViewport.ts` for the half-extents)
    - Add `solveFraming(view, columns, rows, frameAspect)` that, for now, returns the same result as
      `todayFraming` (the unfixed baseline the fix replaces in task 4.1)
    - _Clauses: 2.4, 3.1, 3.2, 3.3_

- [x] 2. Prove the bug with an exploration property test (expected to FAIL on the baseline)
  - [x] 2.1 Write the bug-condition property test in `tests/render/scene/cameraFraming.prop.test.ts`
    - **Property 1: Rectangular and large grids are framed closer than the old square-scaled
      framing** — **Validates: Requirements 1.1, 1.2, 1.3, 2.1, 2.2, 2.3, 2.4**
    - For views `{3d, 2d}`, `columns`/`rows` in `[8, 32]`, and an aspect arbitrary spanning
      `0.2..5` plus the named shapes 16:9, 9:16, 4:3, 0.6, 0.4, 1: when
      `max(columns, rows) > 16`, or `columns > rows` with aspect `> 1`, or `rows > columns` with
      aspect `< 1`, assert `solveFraming(...).distance` is strictly less than
      `todayFraming(...).distance`; otherwise assert the two distances are equal
    - Run it and confirm it FAILS now (the baseline `solveFraming` equals `todayFraming`), which
      proves the over-zoom bug; tag `Feature: custom-grid-camera-zoom, Property 1: ...`, 100+ runs
    - _Clauses: 1.1, 1.2, 1.3, 2.1, 2.2, 2.3, 2.4_

- [x] 3. Preservation tests (must PASS on the unfixed baseline)
  - [x] 3.1 Append the preservation property tests to `tests/render/scene/cameraFraming.prop.test.ts`
    - **Property 2: The camera is never further than today** — **Validates: Requirements 2.4**:
      `solveFraming(...).distance <= todayFraming(...).distance` for every view/grid/aspect
    - **Property 3: 16x16 is unchanged** — **Validates: Requirements 3.1**: at
      `columns = rows = 16`, `solveFraming` equals `todayFraming` in distance, `targetZ`, field of
      view and visible half-extents, for every view and aspect
    - **Property 4: Non-dominant small grids are unchanged** — **Validates: Requirements 3.2**:
      for both sides in `[8, 16]` with the longer side not along the frame's longer direction
      (square grid, square frame, rows > columns in landscape, or columns > rows in portrait),
      `solveFraming` equals `todayFraming`
    - **Property 5: Only the camera distance changes** — **Validates: Requirements 3.3**: the
      field of view equals `framingFov(baseFov, aspect)` and is independent of grid size, the camera
      is centred (`x = 0`), and `targetZ / distance` equals its 16x16 value (`aimDepthPerSigma`
      divided by the 16x16 distance in 3D, `0` in 2D)
    - **Property 6: Every tile stays inside the frame** — **Validates: Requirements 3.4**: build a
      bare `THREE.PerspectiveCamera` from the framing result, orient it as `applyCameraPose` does
      (`position`, `up`, `lookAt(0, 0, targetZ)`), project the four plan corners
      `(+/- columns/2, y, +/- rows/2)` at `y` in `{-0.28, 0.14}` with `Vector3.project`, and assert
      every NDC coordinate is within `[-1, 1]` (small tolerance); include narrow portrait aspects so
      the 3D corner guard is exercised (for example 11x32 at aspect 0.4)
    - **Property 7: The reported viewport world height matches the framing** — **Validates:
      Requirements 3.10**: `2 * solveFraming(...).visibleHalfHeight` equals
      `2 * distance * tan(framingFov(baseFov, aspect) / 2)` for every view/grid/aspect
    - Run them and confirm all PASS on the baseline; tag each
      `Feature: custom-grid-camera-zoom, Property {n}: {title}`, 100+ runs
    - _Clauses: 2.4, 3.1, 3.2, 3.3, 3.4, 3.10_

  - [ ]* 3.2 Write example unit tests in `tests/render/scene/cameraFraming.test.ts`
    - 16x16 in 3D Tilt gives distance about 36.14 and camera y about 31.30; 2D gives distance about
      92.85
    - the reference margin holds for `n > 16`: `axisRatio(n) * B - n / 2 == B - 8` at `n = 17, 24,
      32` in both views
    - 11x32 at aspect 0.4 in 3D: the guard multiplier exceeds the axis multiplier, so `solveFraming`
      comes out further in than the axis targets alone would (about `sigma = 0.715`)
    - _Clauses: 3.1, 2.3, 3.4_

- [x] 4. Implement the fix
  - [x] 4.1 Implement `solveFraming` axis-and-guard maths in `src/render/scene/cameraFraming.ts`
    - Replace the baseline body with `sigma = min(todayScale, max(sigmaAxis, sigmaGuard))`, where
      `todayScale = max(columns, rows) / 16`,
      `sigmaAxis = max(axisRatio(columns) / max(a, 1), axisRatio(rows) * min(a, 1))`, and
      `sigmaGuard` is the closed-form corner guard from design.md (per corner point: the max of the
      left/right, top and bottom frame-edge bounds, clamped to `>= 0`, over the four plan corners at
      `y` in `{-0.28, 0.14}`)
    - Return `distance = B * sigma / tan(baseFov / 2)`, `targetZ = aimDepthPerSigma * sigma`, and the
      visible half-extents from `framingFov`; keep `todayFraming` as-is for the tests
    - _Clauses: 2.1, 2.2, 2.3, 2.4, 3.4_

  - [x] 4.2 Wire `src/render/scene/Canvas.ts` to the module
    - `getBaseParams(mode, aspect)`: add the `aspect` parameter and compute from
      `solveFraming(mode, gridWidth, gridHeight, aspect)` instead of `gridFramingScale`; return its
      `distance`, `targetZ`, `baseFov` and half-extents
    - add a module-level `let frameAspect = 1;`; `frameCamera(width, height)` sets
      `frameAspect = width / height` before setting `camera.fov`/`camera.aspect`, then calls
      `applyCameraPose(cameraMode)` so a resize or altar-viewport change re-frames the built-in
      camera; the existing `if (!camera || cameraPoseOverridden) return;` guard in `applyCameraPose`
      keeps a held pose untouched with only fov and aspect following
    - `applyCameraPose(mode)` reads `frameAspect` and passes it to `getBaseParams`
    - `getViewportWorldHeight()` returns
      `2 * solveFraming(cameraMode, gridWidth, gridHeight, frameAspect).visibleHalfHeight`
    - leave `camera.far` (`CAMERA_FAR * max(1, gridFramingScale(w, h))`) and the fog density in
      `spookyStage.ts` unchanged — both stay keyed to the longer side and remain safe because the
      fix only moves the camera closer
    - _Clauses: 2.1, 2.2, 2.3, 2.4, 2.5, 3.3, 3.9, 3.10, 3.11, 3.12_

- [x] 5. Checkpoint — re-run the framing tests
  - Run the framing tests and confirm Property 1 (exploration) now PASSES and Properties 2-7
    (preservation) still PASS
  - Ensure all tests pass, ask the user if questions arise.

- [x] 6. Final checkpoint
  - Run `npx tsc --noEmit`, `npm run lint`, `npm test`, `npm run build`, and `git diff --check`, and
    confirm each is clean
  - Confirm every changed path is in part A (`src/render/scene/`, `tests/render/scene/`): no
    `src/ui/` or `src/core/share/` edits
  - Browser checklist (needs a live WebGL context, so it is not automatable in Node): for sizes
    8x8, 16x16, 32x32, 32x8, 8x32 and 11x32, in both a landscape and a portrait window and in both
    3D Tilt and 2D Top, confirm the grid fills the frame per design.md and no tile is cut off;
    confirm Freecam enter and leave do not jump; confirm resizing the window re-frames the grid
    while a held Freecam pose stays put
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional. Task 3.2 (example unit tests) is optional; the exploration
  property (2.1) and the preservation properties (3.1) are required — they are the proof this
  bugfix rests on.
- The bugfix sequence depends on `solveFraming` reproducing today's framing in task 1.1, so the
  exploration test in 2.1 fails before the fix and passes after it. Do not implement the axis/guard
  maths (task 4.1) before the exploration and preservation tests exist and have been run on the
  baseline.
- All property tests go in `tests/render/scene/cameraFraming.prop.test.ts` and unit tests in
  `tests/render/scene/cameraFraming.test.ts`, following the repo's one-file-per-source convention.
- `frontViewPose` in `src/ui/freecam.ts` (part B) frames Freecam's seed pose by the longer side much
  like today's Canvas did; it is overwritten by the live camera on Freecam entry, so it needs no
  change here. Aligning it with the new framing is a follow-up for part B (see design.md "Out of
  scope / follow-up").
- The `test-after-task` and `related-tests-on-save` hooks run the type check and the related tests
  automatically; expect the exploration property to report a failure until task 4 lands.
- These tasks run as a linear sequence (1.1 → 2.1 → 3.1/3.2 → 4.1 → 4.2 → 5 → 6). The order
  matters: 2.1 and 3.1 both append to `cameraFraming.prop.test.ts` and must run after 1.1 creates
  the module; 4.1 rewrites `solveFraming` only after the tests exist; 4.2 edits `Canvas.ts` after
  4.1 settles the module's signature.
