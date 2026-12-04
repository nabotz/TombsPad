# Bugfix Design Document

## Overview

The built-in camera backs off too far for every grid that is not 16x16. Today the camera
distance is driven by one number, `gridFramingScale(w, h) = max(w, h) / 16` (in
`src/render/scene/gridLayout.ts`), which Canvas multiplies into both base half-extents in
`getBaseParams`. That number looks only at the grid's longer side and ignores the frame's shape,
so a rectangular grid is framed as if it were square and a side longer than 16 cells widens the
empty band in proportion to its length.

The fix replaces that single multiplier with one that frames each axis by its own size and uses
the frame's shape, while never placing the camera further away than today. Because `Canvas.ts`
needs a live WebGL context and a DOM, the framing maths move into a new pure module,
`src/render/scene/cameraFraming.ts` (no Three.js, no DOM), that Canvas calls from its pose code.
The pure module is unit- and property-testable in Node; the thin Canvas wiring that re-applies the
pose on a shape change is checked in the browser.

All edited files are in part A (`sendori`): `src/render/scene/` and `tests/render/scene/`. No part
B or part C file is touched. One related item in part B's `src/ui/freecam.ts` is called out as a
follow-up in "Out of scope / follow-up".

### Affected files

- `src/render/scene/cameraFraming.ts` — new pure framing module (part A).
- `src/render/scene/Canvas.ts` — calls the module from `getBaseParams`, `applyCameraPose`,
  `frameCamera`/`resize` and `getViewportWorldHeight` (part A).
- `tests/render/scene/cameraFraming.test.ts`, `tests/render/scene/cameraFraming.prop.test.ts` —
  new tests (part A).

## Glossary

- **Frame**: the area the altar is drawn into — the whole canvas, or the altar viewport rect while
  one is set. Its **aspect** `a` is `width / height`. `a >= 1` is landscape or square, `a < 1` is
  portrait.
- **Columns / rows**: a grid written `W x H` has `W` columns across the screen and `H` rows up the
  screen. In code these are `gridWidth` and `gridHeight`.
- **Visible half-width / half-height**: half the world distance the frame shows across and up,
  measured at the aim point, perpendicular to the view direction. One world unit is one cell.
- **Reference half-extent `B`**: the visible half-height of today's 16x16 framing in a square or
  landscape frame. `B = 11.05` in 3D Tilt (`BASE_HALF_EXTENT_3D`), `B = 11.4` in 2D Top
  (`BASE_HALF_EXTENT_2D`).
- **Reference margin**: `B - 8` — the empty band per side at 16x16. `3.05` cells in 3D Tilt,
  `3.4` cells in 2D Top.
- **Axis target `r(n)`** for a side of `n` cells: `B * n / 16` when `n <= 16`, and
  `B + (n - 16) / 2` when `n > 16`. `r(16) = B`.
- **Axis ratio `rho(n) = r(n) / B`**: `n / 16` when `n <= 16`, and `1 + (n - 16) / (2 * B)` when
  `n > 16`. Used so the module works in multiples of `B`.
- **Framing multiplier `sigma`**: the half-extent multiplier the camera framing uses. Today
  `sigma = gridFramingScale(w, h) = max(w, h) / 16`. The fix computes a smaller `sigma` for the
  affected grids. The camera half-extent is `B * sigma`, the distance is `B * sigma / tan(fov / 2)`
  and the aim-point depth is `z0 * sigma` (`z0 = TARGET_Z_3D = 0.8` in 3D, `0` in 2D).
- **Today's framing**: the framing on `origin/main` at `dcb4ad8`, i.e. `sigma = max(w, h) / 16`.
- **Aim point**: the world point the 3D camera looks at, `(0, 0, targetZ)`; its depth `targetZ`
  offsets the look point toward the near (bottom) edge.
- **Camera_Framing**: the new pure module `src/render/scene/cameraFraming.ts`.

## Bug Details

### Current behaviour

`getBaseParams(mode)` in `Canvas.ts` (around line 311):

```typescript
const scale = gridFramingScale(gridWidth, gridHeight); // = max(w, h) / 16
const baseHalfExtent = (mode === '3d' ? BASE_HALF_EXTENT_3D : BASE_HALF_EXTENT_2D) * scale;
const baseFov = mode === '3d' ? BASE_FOV_3D : BASE_FOV_2D;
const distance = baseHalfExtent / Math.tan(THREE.MathUtils.degToRad(baseFov / 2));
const targetZ = (mode === '3d' ? TARGET_Z_3D : TARGET_Z_2D) * scale;
```

`frameCamera(width, height)` (around line 989) then sets only the field of view and aspect from the
frame shape:

```typescript
camera.fov = framingFov(getBaseParams(cameraMode).baseFov, aspect);
camera.aspect = aspect;
```

So the distance is a function of the longer side alone. The frame's aspect changes only the field
of view, never the distance, and the shorter side never enters the computation.

The portrait field of view (`framingFov` in `altarViewport.ts`) widens the vertical fov for
`a < 1` so the horizontal extent stays what `baseFov` gives at `a = 1`. That means the visible
half-extents per unit `sigma` are:

- visible half-width `= B * sigma * max(a, 1)`
- visible half-height `= B * sigma / min(a, 1)`

### Formal bug condition

Let `s = max(w, h) / 16`. For a grid `w x h` (both in `[8, 32]`), a view and a frame aspect `a`,
define the smallest framing multiplier that still shows the whole grid:

```
sigma* = min( s, max( sigmaAxis, sigmaGuard ) )
```

(with `sigmaAxis` and `sigmaGuard` defined under "Expected behaviour"). Today always uses
`sigma = s`. The bug is every case where `sigma* < s` yet the camera still sits at `sigma = s`:

```
BUG  ⟺  sigma* < s
```

Numerically the affected set is exactly:

```
max(w, h) > 16                 (a side longer than 16 widens its band — clauses 1.3 / 2.3)
OR (w > h AND a > 1)           (more columns than rows in a landscape frame — clauses 1.1 / 2.1)
OR (h > w AND a < 1)           (more rows than columns in a portrait frame — clauses 1.2 / 2.2)
```

For the complement (a square grid, a square frame, or the longer side lying across the frame's
shorter direction, all with both sides `<= 16`) `sigma* = s`, so today is already correct
(clauses 3.1, 3.2).

## Expected Behavior

The camera uses `sigma = min(s, max(sigmaAxis, sigmaGuard))`, where:

**Axis multiplier (clauses 2.1, 2.2, 2.3, 2.4).** The smallest `sigma` whose visible half-width
reaches `r(columns)` and whose visible half-height reaches `r(rows)`:

```
visible half-width  >= r(w)  ⟺  B * sigma * max(a, 1) >= rho(w) * B  ⟺  sigma >= rho(w) / max(a, 1)
visible half-height >= r(h)  ⟺  B * sigma / min(a, 1) >= rho(h) * B  ⟺  sigma >= rho(h) * min(a, 1)

sigmaAxis = max( rho(w) / max(a, 1), rho(h) * min(a, 1) )
```

The axis whose constraint is binding is the one that "fills first"; the other side keeps its target
band. For `n > 16`, `r(n) = B + (n - 16) / 2`, so the empty band beside that side is
`r(n) - n / 2 = B - 8`, the reference margin, at every size up to 32 (clause 2.3).

**Guard multiplier (clause 3.4).** The axis targets alone can let the near corner tiles of a deep,
narrow grid in 3D Tilt cross the frame edge, because perspective draws the near edge larger (for
example 11x32 at aspect 0.4 overshoots the half-width by about 5%). The guard is the smallest
`sigma` that keeps every grid corner tile inside the frame.

Because the built-in camera position is `sigma` times a fixed unit pose and the view basis does not
depend on `sigma`, each corner point gives a closed-form lower bound on `sigma`. Let the unit view
basis be the forward direction `f`, the up direction `u`, the per-unit forward reach
`m16 = D16 + z0 * sin(tilt)` and `zc = z0 * cos(tilt)`, where `D16 = B / tan(fov / 2)` is the 16x16
distance and `tilt = TILT_DEG = 30deg` (2D uses `tilt = 0`, `z0 = 0`). For a corner point `p` with
`pf = p . f` and `pu = p . u`, the horizontal half-tangent `th = (a >= 1 ? tan(fov/2) * a : tan(fov/2))`
and vertical half-tangent `tv = (a >= 1 ? tan(fov/2) : tan(fov/2) / a)`:

```
sigmaGuard = max over all corner points p of max(
  (|p.x| / th - pf) / m16,        // left / right frame edge
  (pu - tv * pf) / (tv * m16 - zc),  // top frame edge
  (-pu - tv * pf) / (tv * m16 + zc)  // bottom frame edge
)
```

clamped to `>= 0`. The corner points are the four plan corners `(+/- w/2, y, +/- h/2)` taken at the
tile's vertical span under a bounce: `y = TILE_BASE_Y - TILE_HEIGHT / 2 = -0.28` (tile base) and
`y = TILE_BASE_Y + TILE_HEIGHT / 2 + 0.14 = 0.14` (top face at the bounce peak). In 2D Top there is
no perspective growth, so `sigmaGuard <= sigmaAxis` and the term never binds; the same formula is
evaluated and is simply not the maximum.

**Ceiling (clause 2.4).** `sigma = min(s, ...)` guarantees the camera is never further than today
for the same grid, view and frame shape.

Worked multipliers (3D Tilt, `s` is today's, `sigma` is the fix):

| Grid | Aspect | today `s` | `sigmaAxis` | `sigmaGuard` | `sigma` | fill today | fill fixed |
|---|---|---|---|---|---|---|---|
| 16x16 | 16:9 | 1.000 | 1.000 | 0.69 | 1.000 | 45% x 62% | 45% x 62% |
| 8x8 | 16:9 | 0.500 | 0.500 | 0.35 | 0.500 | 45% x 62% | 45% x 62% |
| 32x32 | 16:9 | 2.000 | 1.724 | 1.38 | 1.724 | 45% x 62% | 54% x 72% |
| 32x16 | 16:9 | 2.000 | 1.000 | 0.92 | 1.000 | 43% x 31% | 90% x 62% |
| 16x8 | 16:9 | 1.000 | 0.563 | 0.46 | 0.563 | 43% x 31% | 79% x 55% |
| 32x8 | 16:9 | 2.000 | 0.970 | 0.86 | 0.970 | 41% x 15% | 88% x 32% |
| 8x32 | 0.6 | 2.000 | 1.034 | 0.93 | 1.034 | 20% x 37% | 44% x 75% |
| 11x32 | 0.4 | 2.000 | 0.690 | **0.715** | 0.715 | 28% x 25% | ~99% x 76% |

At 11x32 / 0.4 the guard (0.715) exceeds the axis multiplier (0.690): without it the near corners
would sit about 5% past the frame edge; with it the worst corner lands exactly on the edge.

## Hypothesized Root Cause

`gridFramingScale` collapses the grid to its longer side and feeds the result into both base
half-extents in `getBaseParams`, and `frameCamera` only ever adjusts the field of view and aspect.
The distance therefore depends on `max(w, h)` alone and ignores both the shorter side and the frame
aspect. This was correct while the only shipped grid was 16x16 (and square multiples such as 8x8
and 32x32 fill the frame the same way), but it over-zooms as soon as the grid is rectangular or a
side passes 16 cells. The fix keeps `gridFramingScale` for the far plane and the fog (which must
stay keyed to the longer side) and introduces a separate, aspect-aware multiplier for the camera
distance.

## Fix Implementation

### 1. New pure module `src/render/scene/cameraFraming.ts`

No Three.js and no DOM, so it runs in Node and mirrors `gridLayout.ts` / `altarViewport.ts`. It
owns the framing constants that are purely mathematical and exports:

```typescript
export type CameraView = '3d' | '2d';

/** Fixed per-view framing numbers, matching the constants in Canvas.ts. */
export interface ViewFraming {
  readonly baseHalfExtent: number; // B
  readonly baseFovDeg: number;     // 34 (3d) / 14 (2d)
  readonly tiltDeg: number;        // 30 (3d) / 0 (2d)
  readonly aimDepthPerSigma: number; // z0: 0.8 (3d) / 0 (2d)
}

/** The result Canvas needs. All world units; one unit is one cell. */
export interface FramingResult {
  readonly sigma: number;             // the framing multiplier used
  readonly distance: number;          // camera distance along the view direction
  readonly targetZ: number;           // aim-point depth (z0 * sigma)
  readonly visibleHalfWidth: number;  // at the aim point
  readonly visibleHalfHeight: number; // at the aim point
}

/** rho(n) = r(n) / B. */
export function axisRatio(cells: number): number;

/** sigma = min(todayScale, max(sigmaAxis, sigmaGuard)); todayScale = max(w, h) / 16. */
export function solveFraming(
  view: CameraView,
  columns: number,
  rows: number,
  frameAspect: number,
): FramingResult;
```

`solveFraming` computes `todayScale`, `sigmaAxis` and `sigmaGuard` exactly as in "Expected
behaviour", takes `sigma = min(todayScale, max(sigmaAxis, sigmaGuard))`, then returns the derived
`distance = B * sigma / tan(baseFov / 2)`, `targetZ = z0 * sigma`, and the visible half-extents from
the framing field of view. The module re-exports a helper that reproduces **today's** framing
(`sigma = todayScale`) for the exploration test — see Testing Strategy — so the two live side by
side during the fix.

The guard projects the grid-corner points analytically (the closed form above). It takes the corner
heights from the tile constants it is given (`TILE_BASE_Y`, `TILE_HEIGHT`, bounce lift) passed in or
re-declared as module constants that equal Canvas's, so the maths stay in one place.

### 2. `Canvas.ts` wiring

- **`getBaseParams(mode, aspect)`**: add an `aspect` parameter. Replace the `gridFramingScale`
  block with `const framing = solveFraming(mode, gridWidth, gridHeight, aspect);` and return
  `framing.distance`, `framing.targetZ`, `baseFov` and the half-extents. The camera pose code is
  otherwise unchanged: `applyCameraPose` still builds the 3D tilt pose and the 2D top-down pose from
  `distance` and `targetZ`, so the viewing angle, lens and the aim-point offset ratio
  `targetZ / distance = z0 / D16` stay exactly as today (clause 3.3).
- **Current frame aspect**: keep a module-level `let frameAspect = 1;`. `frameCamera(width, height)`
  sets `frameAspect = width / height` before it sets `camera.fov` and `camera.aspect`.
- **`applyCameraPose(mode)`**: read `frameAspect` and pass it to `getBaseParams`. The existing early
  return `if (!camera || cameraPoseOverridden) return;` is kept, so a held pose is never moved
  (clause 3.9).
- **Re-pose on shape change (clauses 2.5, 3.12)**: at the end of `frameCamera`, after updating fov
  and aspect, call `applyCameraPose(cameraMode)`. Because `applyCameraPose` returns early while a
  pose is held, a resize or an altar-viewport change then moves the built-in camera to the new
  shape's framing, but leaves a held pose where it is with only fov and aspect following
  (clause 3.9). `setAltarViewport` and `resize` already route through `frameCamera`, so no other
  call site changes.
- **`getViewportWorldHeight()` (clause 3.10)**: derive from the same framing result,
  `return 2 * solveFraming(cameraMode, gridWidth, gridHeight, frameAspect).visibleHalfHeight;`, so
  the reported height always matches the pose's framing. (This equals `2 * distance * tan(fov / 2)`
  with the fix's distance, so critter particles keep their on-screen size.)
- **Far plane and fog (clause 3.11)**: unchanged. `camera.far` stays
  `CAMERA_FAR * max(1, gridFramingScale(w, h))` and the fog density in `spookyStage.ts` stays
  `0.006 / gridFramingScale(w, h)`. Both still key off the longer side. Since the fix only ever
  moves the camera closer than today (`sigma <= s`), the far plane sized for today's distance is
  always enough and nothing is clipped; fog is no denser than at 16x16.

### 3. What does not change

- Picking (`pointerToNdc`, the raycaster) re-derives from the live camera, so moving the camera in
  keeps hits exact (clause 3.5).
- `setAltarViewport` keeps framing for the rect's shape and ignoring an invalid rect; the only
  difference is that the rect's aspect now also drives the distance (clauses 3.6).
- Freecam enter reads the live camera (`poseFromCamera`) and leave calls `setCameraPose(null)`,
  which re-applies the built-in framing. Both follow the new pose automatically with no Freecam
  edit (clauses 3.7, 3.8).
- Share links store no camera state and are untouched (clause 3.13).

## Needs from other parts

None. Every edit is in part A (`src/render/scene/`, `tests/render/scene/`).

## Out of scope / follow-up

`frontViewPose` in `src/ui/freecam.ts` (part B, `zenquessence`) computes its own approximate
Freecam framing from `FRONT_VIEW_HALF_TAN` and a one-cell margin, and frames by the longer side
much like today's Canvas did. It is only used to seed `freecamPose` for the next Freecam entry and
is overwritten by `poseFromCamera` the moment Freecam starts, so it does not affect the no-jump
behaviour (clause 3.7) and needs no change for this fix. Aligning it with the new axis-aware framing
is a possible follow-up for part B and is not part of this spec.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a
system — a formal statement about what the system should do. Properties bridge the human-readable
spec and machine-verifiable guarantees.*

The pure module reproduces today's framing (`todayFraming`) and computes the fixed framing
(`solveFraming`). Fix-checking properties separate the two; preservation properties hold for both.
Every property quantifies over views `{3d, 2d}`, grids with `columns, rows` in `[8, 32]` and a frame
aspect drawn from a wide range (narrow portrait to wide landscape), unless stated otherwise.

### Property 1: Rectangular and large grids are framed closer than the old square-scaled framing

*For any* view, any grid with `columns` and `rows` in `[8, 32]`, and any frame aspect such that
`max(columns, rows) > 16`, or `columns > rows` with a landscape aspect, or `rows > columns` with a
portrait aspect, the fixed built-in camera distance is strictly less than today's
`B * max(columns, rows) / 16` framing distance; and for every grid and aspect outside that set the
fixed distance equals today's.

**Validates: Requirements 1.1, 1.2, 1.3, 2.1, 2.2, 2.3, 2.4**

*(This is the bug-condition exploration property: run against `todayFraming` it fails, because
today's distance equals the old framing instead of being smaller; run against `solveFraming` it
passes.)*

### Property 2: The camera is never further than today

*For any* view, grid in `[8, 32]` per side, and frame aspect, the fixed framing multiplier `sigma`
is at most `max(columns, rows) / 16`, so the fixed camera distance is less than or equal to today's
framing distance for the same grid, view and frame shape.

**Validates: Requirements 2.4**

### Property 3: 16x16 is unchanged

*For any* view and any frame aspect, the fixed framing at `columns = rows = 16` equals today's
framing: the same camera distance, aim-point depth, field of view and visible half-extents.

**Validates: Requirements 3.1**

### Property 4: Non-dominant small grids are unchanged

*For any* view and frame aspect, and any grid with both sides at most 16 whose longer side does not
run along the frame's longer direction (a square grid in any frame, any grid in a square frame, more
rows than columns in a landscape frame, or more columns than rows in a portrait frame), the fixed
framing equals today's framing.

**Validates: Requirements 3.2**

### Property 5: Only the camera distance changes

*For any* view, grid in `[8, 32]` per side, and frame aspect, the fixed framing keeps today's
lens and aim: the field of view equals `framingFov(baseFov, aspect)` (independent of grid size, so
portrait frames widen the vertical fov exactly as today), the camera stays centred left to right
(`x = 0`), and the aim-point offset ratio `targetZ / distance` equals its 16x16 value
(`z0 / D16` in 3D Tilt, `0` in 2D Top).

**Validates: Requirements 3.3**

### Property 6: Every tile stays inside the frame

*For any* view, grid in `[8, 32]` per side, and frame aspect, every grid corner tile — the four plan
corners taken across the tile's vertical span under a bounce — projects to normalised device
coordinates within `[-1, 1]` on both axes through a camera built from the fixed framing, including
the near corner tiles that 3D Tilt perspective draws larger.

**Validates: Requirements 3.4**

### Property 7: The reported viewport world height matches the framing

*For any* view, grid in `[8, 32]` per side, and frame aspect, the viewport world height reported for
the built-in camera equals twice the fixed framing's visible half-height for the same view, grid and
aspect.

**Validates: Requirements 3.10**

## Testing Strategy

**Environment.** Vitest in the existing Node environment (`vite.config.ts` sets
`environment: 'node'`); no jsdom. `cameraFraming.ts` is pure, so Properties 1-5 and 7 run directly
on it. Property 6 builds a bare `THREE.PerspectiveCamera` (no `WebGLRenderer`, no DOM) from the
framing result, orients it exactly as `applyCameraPose` does (`position`, `up`, `lookAt(0, 0,
targetZ)`), and projects the corner points with `Vector3.project(camera)` — Three.js runs headless,
so this needs no browser. `Canvas.ts` itself needs WebGL and is not exercised in Node; its thin
wiring is covered by the browser checklist in the final task.

**Dual approach.** Example/unit tests in `tests/render/scene/cameraFraming.test.ts` for the worked
numbers and edge cases (16x16 distance 36.14 and camera y 31.30 in 3D; the reference margin
`r(n) - n/2 = B - 8` at `n = 17, 24, 32`; the 11x32 @ 0.4 guard binding over the axis target).
Property tests in `tests/render/scene/cameraFraming.prop.test.ts` (fast-check, already a
dev dependency), minimum 100 iterations, each tagged
`Feature: custom-grid-camera-zoom, Property {n}: {title}` and referencing the property above.

**Exploration first (bugfix pattern).** `cameraFraming.ts` exports `todayFraming` (today's
`sigma = max(w, h) / 16`, extracted unchanged) alongside `solveFraming`. Property 1 is written
against the framing under test so that, before the fix wires `solveFraming` in, running it against
`todayFraming` **fails** (today is not closer), proving the bug for rectangular and `> 16` grids.
Once `solveFraming` implements the axis-and-guard maths, Property 1 **passes**. Properties 2-7 are
preservation properties: they hold for both `todayFraming` and `solveFraming` (today is at or beyond
every target and inside the frame, and 16x16 and the non-dominant cases are identical), so they
**pass before and after** and guard against regressions.

**Generators.** `fc.integer({ min: 8, max: 32 })` for `columns` and `rows`; an aspect arbitrary
mixing a dense `fc.double({ min: 0.2, max: 5 })` range with the named shapes 16:9, 9:16, 4:3, 0.6,
0.4 and 1, so narrow portrait frames (where the corner guard binds) are always exercised; and
`fc.constantFrom('3d', '2d')` for the view. Property 4 draws the non-dominant subset by
construction (both sides in `[8, 16]`, then rejecting the dominant-axis combinations).

**Not property-tested (covered elsewhere).**
- Clauses 2.5, 3.12 (re-apply on resize / viewport change / view switch): browser checklist, since
  they need the live camera and DOM. The aspect dependency they rely on is covered because every
  framing property quantifies over aspect.
- Clause 3.9 (held pose untouched): the `cameraPoseOverridden` early return is kept; verified by the
  Freecam resize step in the browser checklist and by code review.
- Clauses 3.5, 3.6, 3.7, 3.8 (picking, viewport rect wiring, Freecam enter/leave): browser
  checklist; existing `tests/ui/freecam*` stay green and are not edited.
- Clause 3.11 (fog and far plane): fog density and far plane keep `gridFramingScale`; confirmed in
  the browser at 32x32 (no clipping, fog no denser than 16x16).
- Clause 3.13 (share links): part C code is untouched; existing share tests stay green.

**Done when** `npx tsc --noEmit`, `npm run lint`, `npm test` and `npm run build` pass,
`git diff --check` is clean, every edited path is in part A, and the browser checklist in the final
task is green.
