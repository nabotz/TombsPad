# Implementation Plan: UI Polish

## Overview

Round 1 is `src/ui/` only, split into PREP and INTEGRATION. PREP (tasks 1–2) adds new, dependency-injected modules that compile on `main` from `feature/ui-polish`; because PREP only adds files, the later rebase onto the owner's rebased branch is trivial. A checkpoint (task 3) confirms PREP is green. Task 4 is BLOCKED on the owner's rebase. INTEGRATION (tasks 5–6) rewires the owner's HUD files to the PREP modules, keeping every merged behaviour, and ends with a browser checkpoint (task 7) where the user sends a screenshot. Round 2 (task 8) is outline-level and optional, dependent on the Round 1 screenshot.

Tasks marked with `*` are optional test or outline sub-tasks and are not implemented by the executor. Every task keeps `tsc` (via `npm run build`), `npm run lint`, and `npm test` green. Only Part B paths are touched: `src/ui/`, `src/render/creatures/`, `src/render/effects/`, `public/`, the matching `tests/`, and `.kiro/specs/ui-polish/`.

## Tasks

- [x] 1. PREP: pure foundation modules (new files only)
  - [x] 1.1 Create the dependency-injection port types
    - Create `src/ui/ports.ts` with `SettingsPort`, `MixerChannel`, and `MixerPort` (plain getters and callbacks); import only read-only shared types (`ScaleId`) from `src/core/model`
    - No import from `src/audio/` or any owner HUD file
    - _Requirements: 11.1, 11.2_

  - [x] 1.2 Create the design-token module
    - Create `src/ui/designTokens.ts` exporting `NOTE_COLORS` (the eight hex values in order), `STONE`, `CANDLE`, `SPACE`, `RADIUS`, `TYPE`, `ELEVATION` (at most two levels), `MOTION`, `TEXT_ON_STONE`, `ACCENTS`, and a pure `contrastRatio(fg, bg)`
    - Choose `STONE`/`CANDLE` values so every `TEXT_ON_STONE` pair clears 4.5:1
    - _Requirements: 1.1, 1.2, 2.1, 2.2, 1.4_

  - [ ]* 1.3 Unit tests for the design tokens
    - Create `tests/ui/designTokens.test.ts`: the token scales are exported, `ELEVATION` has at most two levels, `NOTE_COLORS` is the eight values in order
    - _Requirements: 1.1, 1.2, 2.1_

  - [ ]* 1.4 Property tests for the design tokens
    - Create `tests/ui/designTokens.prop.test.ts`, 100+ iterations each
    - **Property 1: Text on stone meets the contrast floor** — **Validates: Requirements 1.4**
    - **Property 2: Every accent is a note colour or the candle accent** — **Validates: Requirements 2.1, 2.2**
    - _Requirements: 1.4, 2.1, 2.2_

  - [x] 1.5 Create the inline-SVG icon set
    - Create `src/ui/icons.ts` with `icon(name)` returning a fresh 24×24 `aria-hidden` `<svg>` using `currentColor`, for play, pause, share, undo, brush, eraser, paw, settings, mixer, close, chevron, ghost, pumpkin, bat, spider
    - _Requirements: 1.1, 9.1_

  - [ ]* 1.6 Unit tests for the icon set
    - Create `tests/ui/icons.test.ts`: each `IconName` yields an `<svg>` with a `0 0 24 24` viewBox and `aria-hidden`
    - _Requirements: 9.1_

  - [x] 1.7 Create the copy table
    - Create `src/ui/copy.ts` exporting `COPY` with human-readable labels and messages; exclude the four banned developer strings
    - _Requirements: 7.1, 7.3_

  - [ ]* 1.8 Unit tests for the copy table
    - Create `tests/ui/copy.test.ts`: representative keys resolve to the expected human labels
    - _Requirements: 7.1, 7.2_

  - [ ]* 1.9 Property test for the copy table
    - Create `tests/ui/copy.prop.test.ts`, 100+ iterations over `Object.values(COPY)`
    - **Property 4: The copy table is well formed** — **Validates: Requirements 7.1, 7.3**
    - _Requirements: 7.1, 7.3_

  - [x] 1.10 Create the popover layout maths
    - Create `src/ui/popoverLayout.ts` with `Rect`, `PopoverLayout`, and a pure `computePopoverLayout(anchor, size, viewport, margin?)` that prefers below, flips above when below lacks room, then clamps both axes
    - _Requirements: 4.6_

  - [ ]* 1.11 Unit tests for the popover layout
    - Create `tests/ui/popoverLayout.test.ts`: below-preferred, flip-to-above when below lacks room, and both-edge clamps
    - _Requirements: 4.6_

  - [ ]* 1.12 Property test for the popover layout
    - Create `tests/ui/popoverLayout.prop.test.ts`, 100+ iterations under the "fits" precondition
    - **Property 3: The popover stays inside the viewport** — **Validates: Requirements 4.6**
    - _Requirements: 4.6_

- [x] 2. PREP: popover primitive and dependency-injected components
  - [x] 2.1 Create the accessible popover primitive
    - Create `src/ui/popover.ts` with `createPopover({ anchor, content, onClose })`: open/close, position via `computePopoverLayout`, manage the anchor's `aria-expanded`, close on Escape and outside click, return focus to the anchor
    - _Requirements: 4.3, 4.4, 4.5, 4.6, 9.3, 9.5_

  - [x] 2.2 Create the settings popover component
    - Create `src/ui/settingsPopover.ts` building the single settings control and a popover body with Tempo (`−`/value/`+`), a Scale select, a Master range, and a 3D Tilt toggle, all driven through a `SettingsPort`
    - Use `icons.ts` and `copy.ts`; no `src/audio/` import
    - _Requirements: 4.1, 4.2, 9.1, 9.2, 11.1, 11.2_

  - [ ]* 2.3 Unit tests for the settings popover
    - Create `tests/ui/settingsPopover.test.ts` with a stub `SettingsPort`: the body has Tempo `−`/value/`+`, a Scale select, a Master range, and a Tilt toggle; opening sets `aria-expanded`
    - _Requirements: 4.2, 4.3_

  - [x] 2.4 Create the slim mixer panel component
    - Create `src/ui/mixerPanel.ts`: four compact `Channel_Row`s (coloured critter glyph, name, instrument select with human labels, level, mute, solo), with octave/reverb/audition behind a closed per-row disclosure; collapsed by default; `setExpanded` updates `aria-expanded`; Escape collapses and refocuses the toggle; `pulse` uses opacity/transform only
    - Driven through a `MixerPort`; use `icons.ts`, `copy.ts`, `designTokens.ts`; no `src/audio/` import
    - _Requirements: 5.1, 5.2, 5.3, 5.5, 5.6, 9.1, 9.2, 9.3, 10.2, 11.1, 11.2_

  - [ ]* 2.5 Unit tests for the mixer panel
    - Create `tests/ui/mixerPanel.test.ts` with a stub `MixerPort`: a fresh panel is collapsed; four rows each have glyph, name, instrument select, level, mute, solo; the disclosure starts closed; the toggle's `aria-expanded` follows `setExpanded`
    - _Requirements: 5.1, 5.2, 5.3, 5.6_

- [x] 3. Checkpoint — PREP compiles on main
  - Run `npm run build`, `npm run lint`, and `npm test`; confirm Properties 1–4 pass and each component builds with a stub port
  - Confirm the 1A diff adds files only (no existing file modified), so the rebase will be trivial
  - Ensure all tests pass, ask the user if questions arise.

- [~] 4. BLOCKED: rebase onto the owner's rebased branch
  - Blocked until the owner rebases `experiment/spooky-3d-ui` onto `main`. Then rebase `feature/ui-polish` onto the owner's rebased branch so the PREP modules sit on top of the 3D HUD
  - Do not start tasks 5–6 before this lands
  - _Requirements: 11.3_

- [ ] 5. 1B: restyle and restructure the HUD surfaces
  - [~] 5.1 Restyle the HUD stylesheet to one material language
    - Edit `src/ui/spookyHudStyles.ts`: rebuild the injected CSS from `designTokens.ts`; one resting face and one raised face; hairline edges; flat fills instead of the ~19 gradients; at most the two `ELEVATION` shadows; candle-accent focus outlines; transitions limited to `opacity` and `transform`
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 8.1, 8.2, 8.3, 9.4, 10.1, 10.2_

  - [~] 5.2 Restructure the toolbar into clusters and a slim dock
    - Edit `src/ui/toolbar.ts`: top-left cluster (brand in Cinzel + one big Play), top-right cluster (Share + the single settings control from `settingsPopover.ts`), and a slim bottom dock (Paint/Erase/Critter, Undo, the eight rune swatches lit in their Note_Colors when pressed, and the Mixer toggle); mount the `mixerPanel.ts` panel collapsed by default; stop importing the card mixer `dawMixer.ts`
    - _Requirements: 2.3, 3.2, 3.3, 3.4, 3.5, 4.1, 5.1, 8.1, 9.1, 9.2_

  - [~] 5.3 Simplify the start overlay
    - Edit `src/ui/startOverlay.ts`: rebuild in the new material and Copy_Table strings; keep its start behaviour
    - _Requirements: 1.1, 7.2, 8.1, 8.2_

  - [~] 5.4 Restyle the critter inspector to the shared material
    - Edit `src/ui/critterPopover.ts`: adopt the shared material and the Copy_Table; keep its world-anchored behaviour
    - _Requirements: 1.1, 1.3, 7.2, 9.1_

- [~] 6. 1B: wire the ports and collapse status in startApp
  - Edit `src/ui/startApp.ts`: build the `SettingsPort` and `MixerPort` from the owner's audio and scene APIs; route all status through one toast; remove the separate beat LED and the audio-status text element; keep the pausable step, catch-up guard, hashchange reload, Share with the clipboard fallback, tempo/scale validation, the critter tool, tooltips, and example loading; delete the now-unused `src/ui/dawMixer.ts`
    - _Requirements: 3.1, 4.2, 5.4, 6.1, 6.2, 7.2, 11.2, 12.1, 12.2, 12.3_

- [~] 7. Checkpoint — Round 1 browser pass and screenshot
  - Run `npm run build`, `npm run lint`, and `npm test` green (the existing share round-trip property confirms 12.2/12.3)
  - Browser pass at 1024×549: stage ≥ 70% height and ≤ 16 always-visible controls with the mixer collapsed; mixer ≤ 42% height when expanded, with every row's disclosure open; ≤ 3 button styles and ≤ 2 elevations; Settings opens and closes by click, Escape, and outside click, with focus back on the settings control after Escape; Mixer expands and collapses by its toggle, its close button, and Escape, with focus back on the toggle, and stays open on an outside click (design.md Decision 2); the Tab order after the settings popover (design.md Decision 3); pressed tools and swatches light in their Note_Color; Cinzel only on brand and titles; one toast with no duplicate status; visible focus and keyboard-only operation; merged-behaviour regression (start screen, pause/resume with no backward slide, tempo/scale, Share + fallback, hashchange reload, critter tool, tooltips, examples, catch-up guard)
  - Ensure all tests pass, then the user sends a screenshot before Round 2.

- [ ]* 8. Round 2 (outline): creature readability — depends on the Round 1 screenshot
  - [ ]* 8.1 Scale the critters up for the tilted camera
    - Edit `src/render/creatures/` models/renderer so critters read clearly on the tilted perspective camera
    - _Requirements: 14.1, 14.3_

  - [ ]* 8.2 Add a note-colour glow per critter
    - Edit `src/render/effects/` so each critter glows in its active Note_Color
    - _Requirements: 14.2, 14.3_

  - [ ]* 8.3 Tests for the Round 2 render changes
    - Update `tests/render/creatures/` and `tests/render/effects/` for any Node-testable geometry or glow mapping
    - _Requirements: 14.1, 14.2_

  - [ ]* 8.4 Round 2 checkpoint
    - Build/lint/test green; browser pass of creature readability and glow; the user sends a screenshot
    - Ensure all tests pass, ask the user if questions arise.

## Notes

- Tasks marked `*` are optional test or outline sub-tasks and are not implemented by the executor; core implementation tasks are never optional.
- PREP (1–2) adds files only, so the rebase in task 4 is trivial; INTEGRATION (5–6) edits the owner's rebased files.
- Each task references specific requirement clauses for traceability.
- Property tests validate the pure token, layout, and copy logic; DOM components are unit-tested with stub ports and confirmed in the browser checkpoint.
- No new dependencies and no new assets beyond the two existing OFL fonts; if an asset is ever added, record its source and licence and run the `compliance-reviewer` agent.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1", "1.2", "1.5", "1.7", "1.10"] },
    { "id": 1, "tasks": ["1.3", "1.4", "1.6", "1.8", "1.9", "1.11", "1.12", "2.1"] },
    { "id": 2, "tasks": ["2.2", "2.4"] },
    { "id": 3, "tasks": ["2.3", "2.5"] },
    { "id": 4, "tasks": ["3"] },
    { "id": 5, "tasks": ["4"] },
    { "id": 6, "tasks": ["5.1", "5.2", "5.3", "5.4"] },
    { "id": 7, "tasks": ["6"] },
    { "id": 8, "tasks": ["7"] },
    { "id": 9, "tasks": ["8.1", "8.2"] },
    { "id": 10, "tasks": ["8.3"] },
    { "id": 11, "tasks": ["8.4"] }
  ]
}
```
