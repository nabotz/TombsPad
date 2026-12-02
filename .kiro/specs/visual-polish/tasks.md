# Implementation Plan: Visual Polish

## Overview

Five small PRs, merged in order after the UI PR #22 and before the Friday 10:00 WIB freeze. Each PR is its own branch and pull request, and each can be reverted on its own: a PR only adds its own files or edits files no other PR in flight touches.

- **PR 1, Note glow** — branch `feature/visual-polish-note-glow`: tasks 1–2
- **PR 2, Lighting** — branch `feature/visual-polish-lighting`: tasks 3–4
- **PR 3a, Ghost & pumpkin** — branch `feature/visual-polish-models-ghost-pumpkin`: tasks 5–6
- **PR 3b, Bat & spider** — branch `feature/visual-polish-models-bat-spider`: tasks 7–8
- **PR 4, Board decoration (optional)** — branch `feature/visual-polish-board-decor`: task 9

Build the pure helper first in each PR, then the Three.js object that uses it, then the wiring, then a browser checkpoint. Pure helpers get unit and property tests (Vitest, Node). Three.js render objects get Node render tests that build the objects and read their attributes, with no WebGL, DOM, or Web Audio, like the existing `tests/render/effects/bloom.test.ts` and `tests/render/creatures/models.test.ts`. The look on screen and the frame rate are confirmed in the browser at each checkpoint. Only `src/render/effects/`, `src/render/creatures/`, `src/ui/startApp.ts`, and the matching `tests/render/` folders are touched; `State`, `step()`, the share format, and Canvas.ts stay unchanged.

Sub-tasks marked `*` are optional (tests and the whole PR 4 group). The language is TypeScript, strict mode, three 0.187.

## Tasks

- [x] 1. PR 1 — Note glow (branch `feature/visual-polish-note-glow`)
  - [x] 1.1 Implement the glow colour and fade helpers
    - Create `src/render/effects/noteGlow.ts`: `NOTE_PALETTE` (the eight sRGB colours mirrored from Canvas), `FLASH_TARGET = 1.25`, `PULSE_TARGET = 1.15`, `PARTICLE_TARGET = 1.2`, `GLOW_ATTACK = 0.06`, `FLASH_LIFETIME = 0.45`, `linearLuminance(color)`, `noteGlowColor(colorIndex, targetLuminance)`, `cellFlashColor(colorIndex, targetLuminance)`, and `glowEnvelope(age, lifetime, attack = GLOW_ATTACK)` (checkpoint 2 retune; the first version had `GLOW_TARGET = 1.5`, `FLASH_LIFETIME = 0.3`, and no attack)
    - `noteGlowColor` scales the palette colour's linear RGB by `target / luminance`; `cellFlashColor` returns the additive part `noteGlowColor(i, target) - palette(i)`, black if the target is at or below the cell luminance; both throw RangeError on a bad index or a non-finite / non-positive target. `glowEnvelope` fades in by smoothstep over the attack (clamped to [0, lifetime]), then decays as `(1 - u)^2`, 0 at the lifetime and for bad input; attack 0 is the old `(1 - age/lifetime)^2`
    - Import `COLOR_COUNT` from `src/core/model/index.js`; do not hardcode 8
    - _Requirements: 3.1, 3.3, 3.5, 4.3, 5.2, 6.1_

  - [ ]* 1.2 Unit tests for noteGlow
    - Create `tests/render/effects/noteGlow.test.ts`: cell + `cellFlashColor(i, FLASH_TARGET)` has luminance 1.25 for a few indices (e.g. white adds 0.25, purple and red clamp toward magenta and pink at the centre); `cellFlashColor` is black at or below the cell luminance; `glowEnvelope(0, 0.45)=0`, `glowEnvelope(0.06, 0.45)=1`, `glowEnvelope(0.45, 0.45)=0`, and attack 0 gives `glowEnvelope(0, L)=1`
    - _Requirements: 3.3, 4.3, 5.2_

  - [ ]* 1.3 Property tests for noteGlow
    - Create `tests/render/effects/noteGlow.prop.test.ts`, `{ numRuns: 100 }` each
    - **Property 1: Glow colour hits the target luminance** — **Validates: Requirements 3.2, 3.3, 3.5**
    - **Property 2: Glow colour preserves the palette hue** — **Validates: Requirements 3.1, 3.3**
    - **Property 3: Glow colour rejects invalid input** — **Validates: Requirements 3.4**
    - **Property 4: Fade envelope shape and guards** — **Validates: Requirements 4.3, 5.2**
    - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 4.3, 5.2_

  - [x] 1.4 Retune the bloom defaults
    - Edit `src/render/effects/bloom.ts`: `DEFAULT_BLOOM = { strength: 0.5, radius: 0.3, threshold: 1.0 }` (checkpoint 2 retune; first version 0.9 / 0.18)
    - Keep the pass order (RenderPass, UnrealBloomPass, OutputPass) and the `setOptions` validation; update the module comment to explain threshold 1.0
    - _Requirements: 1.1, 1.2, 1.3, 1.4_

  - [ ]* 1.5 Update the bloom tests for the new defaults
    - Edit `tests/render/effects/bloom.test.ts`: assert `DEFAULT_BLOOM` equals `{ strength: 0.5, radius: 0.3, threshold: 1.0 }`; keep the chain-order and validation assertions
    - _Requirements: 1.1, 1.2, 1.3, 1.4_

  - [x] 1.6 Implement the cell flash layer
    - Create `src/render/effects/noteFlash.ts` with `createNoteFlash(scene, gridSize): NoteFlash` (`trigger`, `update`, `dispose`)
    - One `InstancedMesh` of flat 1.3 x 1.3 quads at y = 0.005 with a procedural radial falloff `DataTexture` as `map` (65 x 65, centre texel 1.0, `NoColorSpace`, linear filtering), `MAX_CRITTERS` (64) instances, additive blending, `depthWrite` false, `frustumCulled` false, `raycast = () => {}`; recycle the oldest slot; instance colour = `cellFlashColor(i, FLASH_TARGET)` × `glowEnvelope(age, 0.45)`; `mesh.visible` tracks active count; ignore a bad note or a non-finite / non-positive dt; dispose frees the texture too; no-op after dispose
    - Import `cellFlashColor`, `FLASH_TARGET`, `FLASH_LIFETIME`, `glowEnvelope`, `MAX_CRITTERS`, `COLOR_COUNT`
    - _Requirements: 4.1, 4.2, 4.4, 4.5, 4.6, 4.7, 4.8, 4.9, 4.10, 4.11, 4.12, 4.13, 13.2_

  - [ ]* 1.7 Node render tests for the cell flash layer
    - Create `tests/render/effects/noteFlash.test.ts`: trigger writes a cell-centred matrix and a black colour (envelope 0 at age 0); the colour follows the envelope, peaks at the flash colour at 0.06 s, and goes black and frees the slot at 0.45 s; the falloff map's centre texel is 1.0 and its edge texel 0; one InstancedMesh with additive blending and depthWrite false; invisible while idle; a downward ray returns no hit; dispose frees geometry, material, and texture and later calls are no-ops; bad note and bad dt are ignored
    - **Property 9: Cell flash recycles the oldest slot and is deterministic** — **Validates: Requirements 4.5, 4.7**
    - _Requirements: 4.1, 4.2, 4.4, 4.6, 4.8, 4.9, 4.10, 4.11, 4.12, 4.13_

  - [x] 1.8 Add the critter pulse and rename the per-frame method
    - Edit `src/render/creatures/CreatureRenderer.ts`: record each model's MeshStandardMaterial base emissive and intensity once on creation; `triggerNoteEffect(note)` starts a 0.45 s pulse toward `noteGlowColor(note.colorIndex, PULSE_TARGET)` at intensity 1, beginning at the envelope's age-0 weight (skips when no model has the id, still bursts particles); rename `updateParticles(dt)` to `updateEffects(dt)`, which advances particles and blends each pulse between its base and the glow via `glowEnvelope` (fade-in, then decay), restoring the base at 0.45 s; a removed critter drops its pulse; ignore bad dt
    - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 5.7, 5.8, 5.9_

  - [ ]* 1.9 Node render tests for the critter pulse
    - Create `tests/render/creatures/creatureRenderer.pulse.test.ts`: rest emissive at intensity 1 on trigger, glow colour at 0.06 s; blends to base over 0.45 s and restores it; re-trigger resets to age 0; removed critter drops its pulse without throwing; unknown id is skipped; `updateEffects` exists and the old `updateParticles` is gone; bad dt changes nothing
    - _Requirements: 5.1, 5.2, 5.3, 5.5, 5.6, 5.7, 5.8, 5.9_

  - [x] 1.10 Glow the note particles
    - Edit `src/render/creatures/particles.ts`: colour each burst with `noteGlowColor(colorIndex, PARTICLE_TARGET)` imported from `../effects/noteGlow.js`; remove the local `NOTE_COLORS` mirror; guard the index so an out-of-range burst spawns nothing
    - _Requirements: 6.1, 6.2_

  - [ ]* 1.11 Tests for the particle burst colour
    - Create `tests/render/creatures/particles.test.ts`: after a trigger the spawned particles' colour equals `noteGlowColor(index, PARTICLE_TARGET)`; an out-of-range index spawns no particles
    - _Requirements: 6.1, 6.2_

  - [x] 1.12 Wire the flash and the renamed update into startApp
    - Edit `src/ui/startApp.ts`: `createNoteFlash(scene, { width, height })`; in the step wrapper call `flash.trigger(note)` next to `creatures.triggerNoteEffect(note)`; in the frame loop call `creatures.updateEffects(clampedDt)` and `flash.update(clampedDt)` after `interpolate`, running whether paused or not; dispose the flash in any teardown
    - _Requirements: 7.1, 7.2, 7.3_

- [x] 2. Checkpoint — PR 1 note glow
  - Run `npm test`, `npm run lint`, and the type check; confirm Properties 1–4 and 9 pass
  - Browser: a note flashes its cell and pulses its critter in the cell colour and fades; an idle scene (all eight colours painted, one of each critter placed, paused) shows no bloom at all; a flash in flight still fades after pausing
  - Frame-rate check: 20 critters on painted cells at 120 BPM with bloom on for 10 s, compared with main before the PR; record the final `DEFAULT_BLOOM.strength`
  - Ensure all tests pass, ask the user if questions arise.

- [x] 3. PR 2 — Lighting (branch `feature/visual-polish-lighting`)
  - [x] 3.1 Implement the lit-colour estimate helpers
    - Create `src/render/effects/luminance.ts`: `estimateLitColor(material, lights, normal)`, `estimateLitUpperBound(material, lights)`, `linearLuminance` re-export or shared, `wcagContrast(a, b)`, `isWhiteIsh(c)`, `srgbHueDegrees(c)`, `IDLE_LIMIT = 0.9`, `BACKGROUND = 0x0d0d1a`
    - Lambert diffuse (directional divided by PI) plus hemisphere and emissive, linear RGB; the upper bound takes each light at its most favourable normal
    - _Requirements: 2.2, 8.5_

  - [ ]* 3.2 Unit tests for the luminance helpers
    - Create `tests/render/effects/luminance.test.ts`: `wcagContrast` and `isWhiteIsh` on known pairs; `srgbHueDegrees` on pure orange; the ghost and pumpkin lit estimates under the default rig match the recorded white-ish / hue / contrast numbers
    - _Requirements: 8.2, 8.3, 8.4_

  - [ ]* 3.3 Property test for the idle luminance bound
    - Create `tests/render/effects/luminance.prop.test.ts`, `{ numRuns: 100 }`
    - **Property 8: No material blooms while idle** — **Validates: Requirements 2.1, 2.2, 8.5** (sweep every Creature_Model material and every palette colour under the default rig; bound < `IDLE_LIMIT`, palette ≤ 1.0)
    - _Requirements: 2.1, 2.2, 8.5_

  - [x] 3.4 Replace the lighting rig
    - Edit `src/render/effects/lighting.ts`: `setupLighting` adds a `HemisphereLight(skyColor, groundColor, hemiIntensity)` and a warm `DirectionalLight(keyColor, keyIntensity)` at `keyPosition`; new frozen `DEFAULT_LIGHTING` (sky 0x9aa8d8, ground 0x201a2a, hemi 2.6, key 0xffa060, key 1.2); validate every option before adding; `dispose()` removes and disposes every light
    - _Requirements: 8.1, 8.2, 8.3, 8.4, 8.6, 8.7_

  - [ ]* 3.5 Update the lighting tests
    - Edit `tests/render/effects/lighting.test.ts`: a HemisphereLight and a DirectionalLight are added; ghost lit estimate is white-ish; pumpkin hue is 15–45°; each body contrasts ≥ 3:1 against 0x0d0d1a; both stay below `IDLE_LIMIT`; invalid options throw and add nothing; dispose cleans up
    - _Requirements: 8.1, 8.2, 8.3, 8.4, 8.6, 8.7_

- [x] 4. Checkpoint — PR 2 lighting
  - Run `npm test`, `npm run lint`, and the type check; confirm Property 8 passes under the new rig
  - Measure the final rig with a throwaway script (as the critters spec did) and record the lit ghost and pumpkin colours in design.md
  - Browser: ghost reads white-ish, pumpkin reads orange, moonlit mood; no creature blooms while idle; frame-rate check (20 critters, 120 BPM, bloom on, 10 s)
  - Ensure all tests pass, ask the user if questions arise.

- [x] 5. PR 3a — Ghost & pumpkin for the top-down camera (branch `feature/visual-polish-models-ghost-pumpkin`)
  - [x] 5.1 Implement the heading and hop helpers
    - Create `src/render/creatures/facing.ts`: `directionToAngle(direction)` mapping +z onto each direction's grid step (up→-z, down→+z, left→-x, right→+x), `hopHeight(beatProgress)` (0 at 0 and 1, peak `HOP_AMPLITUDE = 0.08` mid-beat, 0 for input outside [0,1]), importing `Direction`
    - _Requirements: 9.1, 9.4_

  - [ ]* 5.2 Unit tests for facing
    - Create `tests/render/creatures/facing.test.ts`: the four angles; `hopHeight` at 0, 0.5, 1, and non-finite input
    - _Requirements: 9.1, 9.4_

  - [ ]* 5.3 Property tests for facing
    - Create `tests/render/creatures/facing.prop.test.ts`, `{ numRuns: 100 }` each
    - **Property 5: Heading maps the forward axis onto the grid step** — **Validates: Requirements 9.1**
    - **Property 6: Hop height shape and guards** — **Validates: Requirements 9.4**
    - _Requirements: 9.1, 9.4_

  - [x] 5.4 Apply heading and hop in the renderer
    - Edit `src/render/creatures/CreatureRenderer.ts`: `update(state)` sets `group.rotation.y = directionToAngle(direction)`; `interpolate(beatProgress)` adds `group.position.y = hopHeight(beatProgress)` on top of the lerp; the group transform is owned by the renderer, models animate children only
    - _Requirements: 9.2, 9.3, 9.5_

  - [ ]* 5.5 Node render test for heading and hop
    - Create `tests/render/creatures/creatureRenderer.facing.test.ts`: after `update(state)` each model's `rotation.y` equals `directionToAngle(dir)`; at a mid beatProgress the group's y equals `hopHeight(progress)`
    - _Requirements: 9.2, 9.3_

  - [x] 5.6 Redraw the ghost model for the top-down view
    - Edit `src/render/creatures/models/ghost.ts`: rounded blob body with a wavy tail toward -z, two top-face eyes with a faint emissive (below `IDLE_LIMIT`), forward +z; keep a low body emissive for the pulse; `animate` moves only children; stay within the 0.85 footprint and y ≥ 0; keep the two-arg `animate`
    - _Requirements: 10.1, 10.5, 10.7, 10.8_

  - [x] 5.7 Redraw the pumpkin model for the top-down view
    - Edit `src/render/creatures/models/pumpkin.ts`: ribbed disc body read from above, centre green stem, carved eyes and mouth on the top face, top-face eyes with faint emissive; forward +z; `animate` moves only children; keep footprint, y ≥ 0, and the two-arg `animate`
    - _Requirements: 10.2, 10.5, 10.7, 10.8_

  - [ ]* 5.8 Property test that models animate only their children
    - Create `tests/render/creatures/models.prop.test.ts`, `{ numRuns: 100 }`; confirm the existing `models.test.ts` footprint and arity guards still pass for ghost and pumpkin
    - **Property 7: Models animate only their children** — **Validates: Requirements 9.5, 10.5, 10.8**
    - _Requirements: 9.5, 10.7, 10.8_

- [x] 6. Checkpoint — PR 3a ghost & pumpkin
  - Run `npm test`, `npm run lint`, and the type check; confirm Properties 5, 6, 7 pass and the footprint/sink guards hold
  - Browser: from the top-down camera the ghost reads as a blob with a tail and the pumpkin as a carved disc; both face their heading and hop on the beat; frame-rate check (20 critters, 120 BPM, bloom on, 10 s)
  - Ensure all tests pass, ask the user if questions arise.

- [ ] 7. PR 3b — Bat & spider for the top-down camera (branch `feature/visual-polish-models-bat-spider`)
  - [~] 7.1 Redraw the bat model for the top-down view
    - Edit `src/render/creatures/models/bat.ts`: spread wings on XZ that flap over `time`, top-face glowing eyes, a lighter rim whose emissive contrasts ≥ 3:1 against 0x0d0d1a; forward +z; `animate` moves only children; keep footprint, y ≥ 0, two-arg `animate`
    - _Requirements: 10.3, 10.5, 10.6, 10.7, 10.8_

  - [~] 7.2 Redraw the spider model for the top-down view
    - Edit `src/render/creatures/models/spider.ts`: eight legs on XZ that twitch over `time`, top-face glowing eyes, a lighter rim contrasting ≥ 3:1 against 0x0d0d1a; forward +z; `animate` moves only children; keep footprint, y ≥ 0, two-arg `animate`
    - _Requirements: 10.4, 10.5, 10.6, 10.7, 10.8_

  - [ ]* 7.3 Extend the model tests for bat and spider
    - Edit `tests/render/creatures/models.test.ts` to add the bat and spider rim-emissive contrast check (≥ 3:1 vs background) and keep the footprint/sink/arity guards; extend `models.prop.test.ts` so Property 7 covers bat and spider
    - _Requirements: 10.6, 10.7, 10.8_

  - [ ]* 7.4 Extend the idle luminance sweep to the new materials
    - Edit `tests/render/effects/luminance.prop.test.ts` so Property 8 sweeps the new bat/spider eye and rim materials under the active rig (bound < `IDLE_LIMIT`)
    - **Property 8: No material blooms while idle** — **Validates: Requirements 10.5**
    - _Requirements: 10.5_

- [~] 8. Checkpoint — PR 3b bat & spider
  - Run `npm test`, `npm run lint`, and the type check; confirm Properties 7 and 8 cover all four models
  - Browser: from the top-down camera the bat reads as flapping wings and the spider as twitching legs; both stand out from the background via the glowing eyes and rim; frame-rate check (20 critters, 120 BPM, bloom on, 10 s)
  - Ensure all tests pass, ask the user if questions arise.

- [ ] 9. PR 4 — Board decoration (optional; branch `feature/visual-polish-board-decor`)
  - [ ]* 9.1 Implement the board decoration
    - Create `src/render/effects/boardDecor.ts` with `createBoardDecor(scene, gridSize): BoardDecor` (`layout(frustum)`, `dispose`)
    - Frame around the board, ground plane below y = 0, fixed tombstones and fog in the margin; positions derived only from grid size (no Date/random); every item at y ≥ 0 stays outside the board rectangle; `raycast = () => {}` on each object; materials below `IDLE_LIMIT`; `layout` shows margin items inside the frustum rect and hides the rest; `dispose` frees geometries and materials
    - _Requirements: 11.1, 11.2, 11.3, 11.4, 11.5, 11.6, 11.7_

  - [ ]* 9.2 Node render tests for the board decoration
    - Create `tests/render/effects/boardDecor.test.ts`: the expected groups are added; `layout` toggles margin items by frustum; dispose frees
    - **Property 10: Board decoration is deterministic and stays off the board** — **Validates: Requirements 11.2, 11.4, 11.5**
    - _Requirements: 11.2, 11.4, 11.5, 11.6, 11.7_

  - [ ]* 9.3 Wire the decoration into startApp
    - Edit `src/ui/startApp.ts`: `createBoardDecor(scene, { width, height })`; call `decor.layout(frustum)` from `canvas.onResize` alongside the existing `bloom.setSize` / particle-scale calls; dispose on teardown
    - _Requirements: 11.1, 11.3_

  - [ ]* 9.4 Checkpoint — PR 4 board decoration
    - Run `npm test`, `npm run lint`, and the type check; confirm Property 10 passes
    - Browser: the graveyard dressing reads well, nothing sits over a cell, decoration refits on resize; frame-rate check (20 critters, 120 BPM, bloom on, 10 s)
    - Ensure all tests pass, ask the user if questions arise.

## Notes

- Each PR group (tasks 1–2, 3–4, 5–6, 7–8, 9) is its own branch and pull request, merged in that order after the UI PR #22 and before the Friday 10:00 WIB freeze. Reverting any one PR leaves the rest building and green.
- Sub-tasks marked `*` are optional: all test sub-tasks, and every sub-task of PR 4 (board decoration is dropped first if time runs short).
- Only `src/render/effects/`, `src/render/creatures/`, `src/ui/startApp.ts`, and the matching `tests/render/` folders are modified. `State`, `step()`, the share format, Canvas.ts, audio, and core stay unchanged. Any change needed to a cell mesh goes to sendori as a written proposal.
- Three.js procedural geometry only. If any PR ever uses an outside asset (model, texture, font), it lists the source and licence and is reviewed by the `compliance-reviewer` agent.
- Property tests run with `{ numRuns: 100 }` minimum and are tagged `Feature: visual-polish, Property N: ...`. Render objects are tested in Node with Three.js objects only (no WebGL, DOM, or Web Audio).

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1", "1.4"] },
    { "id": 1, "tasks": ["1.2", "1.3", "1.5", "1.6", "1.8", "1.10"] },
    { "id": 2, "tasks": ["1.7", "1.9", "1.11"] },
    { "id": 3, "tasks": ["1.12"] },
    { "id": 4, "tasks": ["2"] },
    { "id": 5, "tasks": ["3.1", "3.4"] },
    { "id": 6, "tasks": ["3.2", "3.3", "3.5"] },
    { "id": 7, "tasks": ["4"] },
    { "id": 8, "tasks": ["5.1"] },
    { "id": 9, "tasks": ["5.2", "5.3", "5.4", "5.6", "5.7"] },
    { "id": 10, "tasks": ["5.5", "5.8"] },
    { "id": 11, "tasks": ["6"] },
    { "id": 12, "tasks": ["7.1", "7.2"] },
    { "id": 13, "tasks": ["7.3", "7.4"] },
    { "id": 14, "tasks": ["8"] },
    { "id": 15, "tasks": ["9.1"] },
    { "id": 16, "tasks": ["9.2", "9.3"] },
    { "id": 17, "tasks": ["9.4"] }
  ]
}
```
