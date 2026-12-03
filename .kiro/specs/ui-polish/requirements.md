# Requirements Document

## Introduction

This spec restyles and restructures the TombsPad HUD. The owner (`nabotz`) built a new 3D look on `experiment/spooky-3d-ui`: a tilted perspective camera, a stone altar with rune-carved tiles, a graveyard, candles, a stone-slab HUD, and a 4-channel mixer. **The 3D look stays.** The HUD around it reads as a generic template, and this feature replaces it with a tight, Hades-style HUD made of Inscryption-style materials.

The job is visual and structural, inside Part B's surface only. It does not touch the game model, the step function, the audio engine, the scene camera, or the share format. It keeps every behaviour already merged on `main` (PR #22, and PR #29 if merged): the start screen, pause and resume with no backward slide, tempo and scale validation, Share with the clipboard fallback and its round-trip property test, hashchange reload, the critter tool, tooltips, example paintings, and the catch-up guard.

**Ownership:** this spec is owned by B (`zenquessence`). Tasks touch only `src/ui/`, `src/render/creatures/`, `src/render/effects/`, `public/`, the matching `tests/ui/`, `tests/render/creatures/`, `tests/render/effects/`, and `.kiro/specs/ui-polish/`. Everything in `src/render/scene/` (Canvas.ts included), `src/audio/`, `src/core/`, `index.html`, `src/main.ts`, `package.json`, and `.kiro/steering/` is read-only.

**Branch:** `feature/ui-polish`, branched from `main` at 13a5e81 (PR #22 merged). The work is split so it can start before the owner's branch is ready (see the Round Structure section).

**Measurement reference:** the user's screenshot of the experiment branch is a 1024×549 viewport. All percentage and count budgets below are evaluated at that viewport. Design.md justifies each number.

## Glossary

- **HUD**: The whole TombsPad control surface rendered by Part B over the 3D stage: the top cluster, the bottom dock, the settings popover, the mixer panel, the toast, and the critter inspector.
- **Stage**: The live Three.js canvas region that shows the altar, owned by `src/render/scene/` (Part A). The HUD frames or overlays the Stage but does not change the camera.
- **Note_Colors**: The eight rune colours, used as the only accent source: `#ff6b00`, `#8b00ff`, `#00ff41`, `#ff0040`, `#ffff00`, `#00cfff`, `#ff69b4`, `#ffffff`. Defined in `src/render/scene/runePalette.ts` (Part A, read-only) and mirrored in `src/ui/`.
- **Stone_Neutrals**: The non-accent palette: dark worn-stone greys and warm candle light derived from the orange Note_Color (`#ff6b00`).
- **Design_Tokens**: A Part B module that defines Stone_Neutrals, the candle accent, the Note_Colors, a spacing scale, a type scale, radii, at most two elevation levels, and motion durations.
- **Icon_Set**: A Part B module that builds inline-SVG icons in code (play, pause, share, undo, paint brush, eraser, critter paw, settings, mixer, close, chevron, and the four critter glyphs).
- **Popover_Primitive**: A Part B generic accessible popover: anchored, open/close, Escape-to-close, outside-click-to-close, focus return to the opener, and viewport clamping.
- **Settings_Popover**: A Part B component, built on the Popover_Primitive, holding Tempo (with −/+ and a value), Scale, Master volume, and a 3D Tilt toggle. Opened from one settings control.
- **Mixer_Panel**: A Part B component with four compact channel rows (Ghost, Pumpkin, Bat, Spider), replacing the four tombstone cards. Collapsed by default.
- **Channel_Row**: One row of the Mixer_Panel: a coloured critter glyph, a name, an instrument select with human labels, a level, and mute/solo, with octave, reverb and audition behind a per-row disclosure.
- **Copy_Table**: A Part B module of human-readable labels and messages, replacing developer copy.
- **Toast**: The single transient status channel in the HUD.
- **Playback_Port**: The plain callback/getter interface (dependency injection) that Part B components receive, so they compile on `main` and wire into the owner's audio and scene APIs during integration without importing `src/audio/` or the owner's files directly.
- **Merged_Behaviour**: The behaviours already on `main` (PR #22, plus PR #29 if merged) that this feature must preserve: start screen; pause/resume with no backward slide; tempo and scale validation; Share with clipboard fallback; the share round-trip property test; hashchange reload; the critter tool; tooltips; example paintings; the catch-up guard.

## Requirements

### Requirement 1: One stone material language

**User Story:** As a player, I want the HUD to look like worn candlelit stone rather than a template, so that it matches the altar and feels crafted.

#### Acceptance Criteria

1. THE Design_Tokens module SHALL define Stone_Neutrals, one candle accent derived from the orange Note_Color, the eight Note_Colors, a spacing scale, a type scale, a radii scale, at most two elevation levels, and motion durations.
2. WHERE a HUD surface needs depth, THE HUD SHALL use one of the at-most-two elevation levels defined by the Design_Tokens module.
3. THE HUD SHALL render its restyled surfaces using at most three distinct button styles.
4. WHEN the HUD renders text on a Stone_Neutrals surface, THE HUD SHALL use a text-and-background colour pair whose WCAG contrast ratio is at least 4.5:1.

### Requirement 2: Accents come only from the note colours

**User Story:** As a player, I want the colour accents in the HUD to come from the same palette as the notes I paint, so that the interface and the music share one language.

#### Acceptance Criteria

1. THE Design_Tokens module SHALL expose the eight Note_Colors exactly, with values `#ff6b00`, `#8b00ff`, `#00ff41`, `#ff0040`, `#ffff00`, `#00cfff`, `#ff69b4`, and `#ffffff`.
2. WHERE a HUD element shows an accent colour, THE HUD SHALL take that colour from the Note_Colors or from the candle accent derived from the orange Note_Color, and SHALL take every other colour from Stone_Neutrals.
3. WHEN a tool or a rune swatch becomes the active selection, THE HUD SHALL light that control in the selected Note_Color.

### Requirement 3: A tight corner-anchored layout

**User Story:** As a player, I want the board to dominate the screen with only a few decisive controls, so that I focus on painting and the critters instead of chrome.

#### Acceptance Criteria

1. WHILE the Mixer_Panel is collapsed and the Settings_Popover is closed, THE HUD SHALL leave the Stage at least 70% of the viewport height.
2. WHILE the Mixer_Panel is collapsed and the Settings_Popover is closed, THE HUD SHALL show at most sixteen always-visible controls.
3. THE HUD SHALL place a brand mark and a single primary Play control in the top-left cluster.
4. THE HUD SHALL place the Share control and the single settings control in the top-right cluster.
5. THE HUD SHALL place the editing tools, an undo control, the eight rune swatches, and the Mixer_Panel toggle in one slim bottom dock.

### Requirement 4: One settings popover

**User Story:** As a player, I want tempo, scale, master volume, and the 3D tilt tucked into one small popover, so that the always-visible controls stay few.

#### Acceptance Criteria

1. THE HUD SHALL open the Settings_Popover from one settings control.
2. THE Settings_Popover SHALL present a Tempo control with a decrement button, an increment button, and a shown value, a Scale selector, a Master volume control, and a 3D Tilt toggle.
3. WHEN the user opens the Settings_Popover, THE HUD SHALL set the settings control's `aria-expanded` attribute to `true`.
4. WHEN the user presses the Escape key WHILE the Settings_Popover is open, THE HUD SHALL close the Settings_Popover and return keyboard focus to the settings control.
5. WHEN the user clicks outside the Settings_Popover WHILE it is open, THE HUD SHALL close the Settings_Popover.
6. WHEN the Settings_Popover would extend past a viewport edge, THE Popover_Primitive SHALL clamp the popover so that it stays within the viewport bounds.

### Requirement 5: A slim mixer panel, collapsed by default

**User Story:** As a player, I want the mixer to be a slim panel that starts collapsed, so that it stops stealing the board and stops reading as four identical forms.

#### Acceptance Criteria

1. WHEN the HUD first renders, THE Mixer_Panel SHALL be collapsed.
2. THE Mixer_Panel SHALL present one Channel_Row per critter with a coloured critter glyph, a name, an instrument select with human-readable labels, a level control, a mute control, and a solo control.
3. THE Mixer_Panel SHALL place each Channel_Row's octave control, reverb control, and audition control behind a per-row disclosure that is closed by default.
4. WHILE the Mixer_Panel is expanded, THE Mixer_Panel SHALL occupy at most 42% of the viewport height.
5. WHEN the user presses the Escape key WHILE the Mixer_Panel is expanded and keyboard focus is inside the Mixer_Panel or on the Mixer_Panel toggle, THE HUD SHALL collapse the Mixer_Panel and return keyboard focus to the Mixer_Panel toggle.
6. WHEN the user toggles the Mixer_Panel, THE HUD SHALL set the toggle's `aria-expanded` attribute to match whether the Mixer_Panel is expanded.

### Requirement 6: One status channel

**User Story:** As a player, I want status shown in one place, so that I am not reading the same thing three ways.

#### Acceptance Criteria

1. THE HUD SHALL report transient status through the Toast only.
2. THE HUD SHALL present playback and audio status without a separate beat indicator element and without a separate audio-status text element.

### Requirement 7: Human-readable copy

**User Story:** As a player, I want labels and messages written for players, so that the interface does not read like developer notes.

#### Acceptance Criteria

1. THE Copy_Table module SHALL provide every HUD label and message as a non-empty human-readable string.
2. THE HUD SHALL source its labels and messages from the Copy_Table module.
3. THE Copy_Table module SHALL exclude the developer strings "Synth (Pure Web Audio)", "Drum & Foley Kits (8 Colors)", "Updated URL hash with share link.", and "Load ready-to-play 4-channel Halloween groove".

### Requirement 8: Typography

**User Story:** As a player, I want the display font used sparingly, so that the HUD does not read as a template.

#### Acceptance Criteria

1. THE HUD SHALL apply the Cinzel font only to the brand mark and to section titles.
2. THE HUD SHALL apply the Source Sans 3 font to all HUD text that is not the brand mark or a section title.
3. THE HUD SHALL load only the two OFL fonts already present in `public/fonts/` (Cinzel 600 and Source Sans 3 variable) and SHALL add no other font asset.

### Requirement 9: Accessibility

**User Story:** As a keyboard or screen-reader user, I want the HUD controls to be real, labelled, and focusable, so that I can operate TombsPad without a mouse.

#### Acceptance Criteria

1. THE HUD SHALL build its controls from native button, input, and select elements.
2. WHEN a control toggles a pressed state, THE HUD SHALL set that control's `aria-pressed` attribute to match the state.
3. WHEN a control expands or collapses a region, THE HUD SHALL set that control's `aria-expanded` attribute to match whether the region is expanded.
4. WHEN a HUD control receives keyboard focus, THE HUD SHALL show a visible focus outline on that control.
5. THE HUD SHALL make every HUD control reachable and operable by keyboard.

### Requirement 10: Frame-loop performance

**User Story:** As a player, I want the HUD to stay smooth while the bloom render loop runs, so that painting and playback do not stutter.

#### Acceptance Criteria

1. WHILE the bloom render loop runs, THE HUD SHALL not animate blur or box-shadow properties on any element.
2. WHERE the HUD animates a control, THE HUD SHALL animate only opacity or transform properties.

### Requirement 11: Dependency-injected components

**User Story:** As a developer, I want the new HUD components to compile on `main` before the owner's branch lands, so that Part B can start immediately and rebase cleanly.

#### Acceptance Criteria

1. THE Design_Tokens, Icon_Set, Popover_Primitive, Settings_Popover, Mixer_Panel, and Copy_Table modules SHALL NOT import from `src/audio/` or from the owner's HUD files.
2. THE Settings_Popover and the Mixer_Panel SHALL receive their data and actions through a Playback_Port of plain getters and callbacks.
3. WHEN a new Part B module is added during the PREP part, THE module SHALL be a new file that does not modify an existing file.

### Requirement 12: Preserve merged behaviour and the shared model

**User Story:** As a player who already uses TombsPad, I want the restyle to keep every working behaviour and every saved link valid, so that nothing I rely on breaks.

#### Acceptance Criteria

1. THE HUD SHALL preserve the Merged_Behaviour.
2. THE feature SHALL leave the shared State shape, the step function, and the share-link format unchanged.
3. WHEN the user opens a share link created before this feature, THE HUD SHALL load the same creation that link produced before this feature.

### Requirement 13: No new assets without compliance

**User Story:** As a maintainer, I want asset licensing kept clean, so that the hackathon entry stays compliant.

#### Acceptance Criteria

1. THE feature SHALL add no new runtime dependency.
2. IF any asset beyond the two existing OFL fonts is ever added, THEN the author SHALL record its source and licence and SHALL run the `compliance-reviewer` agent.

### Requirement 14: Round 2 creature readability (outline)

**User Story:** As a player, I want the critters to be big enough to read on the tilted camera, so that I can see them walking the altar.

#### Acceptance Criteria

1. WHERE Round 2 is undertaken, THE creature renderer SHALL scale the critters up so they are readable on the tilted camera.
2. WHERE Round 2 is undertaken, THE effects SHALL give each critter a glow tinted by its active Note_Color.
3. THE Round 2 work SHALL depend on the screenshot feedback from the Round 1 checkpoint before it begins.

---

## Round Structure

Each round ends with a screenshot from the user, then an adjustment pass.

- **Round 1 is `src/ui/` only**, split into:
  - **1A, PREP** (starts now, conflict-free): new files only on `feature/ui-polish` from `main`. Adds Design_Tokens, Icon_Set, Popover_Primitive, Settings_Popover, Mixer_Panel, and the Copy_Table, each with dependency-injected interfaces, plus unit tests for the pure parts.
  - **1B, INTEGRATION** (blocked until the owner's rebase lands): rebase onto the owner's rebased branch, then restyle `spookyHudStyles.ts`, restructure `toolbar.ts`, swap the mixer cards for the Mixer_Panel, simplify the start overlay, collapse status to one Toast, rewrite copy, apply the typography rule, and keep the Merged_Behaviour. Ends with a browser checkpoint.
- **Round 2 (outline only):** `src/render/creatures/` and `src/render/effects/`, dependent on the Round 1 screenshot feedback.

## Dependency Notes

- **Base:** the owner rebases `experiment/spooky-3d-ui` onto `main` first. B does not touch `src/render/scene/` (Canvas.ts included) or `index.html`.
- **Read-only inputs during 1B:** the scheduler, the audio channel API, `startAudio`, the scene camera/canvas API, the model constants, and the share encoder are consumed as published. This spec changes none of them.
- **No new dependencies:** all UI is plain DOM and inline SVG. fast-check and Vitest are already present for tests.
