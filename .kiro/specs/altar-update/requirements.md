# Requirements Document

## Introduction

Altar Update reworks the TombsPad 3D HUD on branch `feature/altar-update` (off `experiment/spooky-3d-ui` at 887dd5f). It adds a new layout, a mixer drawn as four engraved tombstones, a Freecam mode, a custom grid size of 8–32 with a session stash, and Share support for that grid. It also ports the note-timing fix `CreatureRenderer.update(state, next?)`.

Ownership (`.kiro/ownership.json`): this spec belongs to part B (`zenquessence`). All new logic goes in B folders (`src/ui/`, `src/render/creatures/`, `src/render/effects/`, `src/core/critters/`, with tests in `tests/ui/`, `tests/render/creatures/`, `tests/core/critters/`). `src/render/scene/Canvas.ts` belongs to part A (`sendori`). Requirements marked **[BLOCKED: Canvas.ts handoff]** need wiring in Canvas.ts and wait for the PR #32 handoff. Until then, only their pure B-side modules and tests are in scope.

Scan findings that shape the requirements:
- The core model accepts grid sizes 1–64 (`GRID_MIN_SIZE`, `GRID_MAX_SIZE` in `src/core/model/constants.ts`).
- The `#v1` share format already stores grid width and height.
- `src/ui/initialState.ts` rejects every share link whose grid is not 16×16, because Canvas.ts draws a fixed 16×16 grid.
- The Undo history lives in Canvas.ts.

Delivery order for the Friday 10:00 WIB deadline: B UI first (Requirements 1–3), then Freecam and grid (Requirements 4–9). Requirement 10 runs alongside both.

## Glossary

- **TombsPad_App**: The TombsPad web application as a whole.
- **HUD**: The 2D overlay around the 3D scene: toolbar, Status_Line, Tombstone_Mixer and Inspector.
- **Stage**: The visible area of the 3D scene that shows the Altar.
- **Altar**: The paintable rune grid on the graveyard plinth.
- **Status_Line**: The single line of HUD text that reports playback and app status.
- **Tombstone_Mixer**: The mixer panel that shows one engraved Tombstone per critter channel.
- **Tombstone**: One mixer channel (ghost, pumpkin, bat or spider) with preset selector, audition trigger, Mute, Solo, octave offset, volume and reverb send.
- **Mobile_Viewport**: A viewport 390 px wide, measured at 390×844 px.
- **Touch_Target**: The hit area of an interactive HUD control.
- **Inspector**: The critter popover that shows and edits one selected critter.
- **Front_View**: The default camera pose: pitched 30° down, facing the front of the Altar, roll 0.
- **Freecam**: The camera mode in which the user moves and rotates the camera freely.
- **Freecam_Module**: The pure, DOM-free and Three.js-free B module that computes the next Freecam camera pose from the current pose and input.
- **Graveyard_Bounds**: The axis-aligned box around the graveyard that limits the Freecam camera position.
- **Grid_Size**: The Altar width and height in cells, each an integer from 8 to 32.
- **Grid_Module**: The pure B module that computes the result of a Grid_Size change.
- **Active_Field**: The cells and critters inside the current Grid_Size.
- **Stash**: In-memory storage of the cells and critters that fall outside the Grid_Size after a shrink.
- **Undo_History**: The list of states that Undo can restore. Lives in Canvas.ts.
- **Share_Link**: A URL whose hash holds a `#v1`-encoded state.
- **Initial_State_Resolver**: `resolveInitialState` in `src/ui/initialState.ts`.
- **CreatureRenderer**: The class in `src/render/creatures/CreatureRenderer.ts` that draws critters.
- **Canvas_Handoff**: The PR #32 handoff from part A that permits B wiring changes in Canvas.ts.

## Requirements

### Requirement 1: HUD layout

**User Story:** As a player, I want the HUD arranged around a clear Stage, so that I can see the Altar while I use the controls on desktop and on a phone.

#### Acceptance Criteria

1. THE HUD SHALL render the Status_Line as one line with a height of 18 px.
2. WHILE the viewport is a Mobile_Viewport and the Tombstone_Mixer is open, THE HUD SHALL give the Tombstone_Mixer a height from 285 px to 300 px.
3. WHILE the viewport is a Mobile_Viewport and the Tombstone_Mixer is open, THE HUD SHALL leave a Stage at least 303 px high.
4. THE HUD SHALL give every Touch_Target a hit area of at least 44×44 px.
5. THE HUD SHALL render all HUD text with a contrast ratio of at least 4.5:1 against the HUD background behind the text.
6. WHILE the viewport is a Mobile_Viewport, THE HUD SHALL fit all HUD content within the 390 px viewport width without horizontal scrolling.

### Requirement 2: Engraved four-tombstone mixer

**User Story:** As a player, I want each critter channel shown as an engraved tombstone, so that the mixer matches the graveyard and I can tell the channels apart.

#### Acceptance Criteria

1. THE Tombstone_Mixer SHALL show exactly four Tombstones, in the order ghost, pumpkin, bat, spider.
2. THE Tombstone_Mixer SHALL render each Tombstone title as engraved text in the accent colour of that channel.
3. THE Tombstone_Mixer SHALL provide on each Tombstone the preset selector, audition trigger, Mute, Solo, octave offset, volume and reverb send controls that `src/ui/dawMixer.ts` provides at 887dd5f.
4. WHEN the user changes a Tombstone control, THE Tombstone_Mixer SHALL apply the change through the same AudioEngine setter that `src/ui/dawMixer.ts` calls at 887dd5f.
5. THE Tombstone_Mixer SHALL show on each Tombstone control the tooltip that the control has at 887dd5f.
6. WHEN the user opens or closes the Tombstone_Mixer, THE HUD SHALL keep the channel settings of all four Tombstones unchanged.

### Requirement 3: Regression protection

**User Story:** As the B owner, I want the existing HUD behaviour kept, so that the redesign breaks nothing that PR #31 restored.

#### Acceptance Criteria

1. THE TombsPad_App SHALL keep Play, Pause, rune painting, critter placement, the Inspector, Undo, examples and Share working as at 887dd5f.
2. WHEN the user selects Demo, THE TombsPad_App SHALL ask for confirmation and, after confirmation, write the Demo state to the URL hash, as at 887dd5f.
3. WHEN the user runs `npm run lint`, `npm test` and `npm run build` in `TombsPad/`, THE TombsPad_App SHALL pass all three commands.

### Requirement 4: Note timing fix in CreatureRenderer

**User Story:** As a player, I want each critter to reach its cell when its note sounds, so that sound and motion line up.

#### Acceptance Criteria

1. WHEN `update(state, next)` is called with `next`, THE CreatureRenderer SHALL move each critter from its cell in `state` toward its cell in `next`.
2. WHEN `update(state)` is called without `next`, THE CreatureRenderer SHALL draw each critter at its cell in `state`.
3. IF a critter in `next` has no matching critter id in `state`, THEN THE CreatureRenderer SHALL draw that critter at its cell in `next`.
4. **[BLOCKED: Canvas.ts handoff]** WHEN Canvas.ts renders a step, THE TombsPad_App SHALL pass the next state to `CreatureRenderer.update`.

### Requirement 5: Freecam movement

**User Story:** As a player, I want to fly the camera around the graveyard, so that I can look at my composition from any angle.

#### Acceptance Criteria

1. WHEN the Freecam_Module receives a pose and a movement or rotation input, THE Freecam_Module SHALL return a new pose without reading or writing DOM or Three.js objects.
2. THE Freecam_Module SHALL return every pose with roll 0.
3. THE Freecam_Module SHALL clamp every returned camera position to the Graveyard_Bounds.
4. THE Freecam_Module SHALL clamp the returned pitch to a range strictly between -90° and 90°.
5. THE Freecam_Module SHALL move the camera through scene geometry without collision checks.
6. **[BLOCKED: Canvas.ts handoff]** WHILE Freecam is active, THE TombsPad_App SHALL apply each pose from the Freecam_Module to the scene camera.

### Requirement 6: Entering and leaving Freecam

**User Story:** As a player, I want one button and the Esc key to control Freecam, so that I can always get back to the normal view.

#### Acceptance Criteria

1. THE HUD SHALL show a Freecam button that toggles Freecam on and off.
2. WHEN the user leaves Freecam with the Freecam button or the Esc key, THE Freecam_Module SHALL return the Front_View pose.
3. **[BLOCKED: Canvas.ts handoff]** WHEN the user leaves Freecam, THE TombsPad_App SHALL set the scene camera to the Front_View: pitch 30° down, roll 0.
4. **[BLOCKED: Canvas.ts handoff]** WHEN the user presses the Freecam button or the Esc key, THE TombsPad_App SHALL handle the input without changing the Altar cells, the critters or the Undo_History.

### Requirement 7: Custom grid size and Stash

**User Story:** As a player, I want to resize the Altar from 8 to 32 cells per side, so that I can write shorter or longer patterns without losing work.

#### Acceptance Criteria

1. THE HUD SHALL let the user set the Grid_Size width and height to integers from 8 to 32.
2. IF the user enters a Grid_Size value below 8 or above 32, THEN THE Grid_Module SHALL clamp the value to the range 8–32.
3. WHEN the Grid_Size shrinks, THE Grid_Module SHALL move the cells and critters outside the new Grid_Size from the Active_Field into the Stash.
4. WHEN the Grid_Size grows, THE Grid_Module SHALL move the Stash cells and critters that fit inside the new Grid_Size back into the Active_Field at their original coordinates.
5. THE Grid_Module SHALL return an Active_Field that passes the core model validation.
6. THE TombsPad_App SHALL keep the Stash in memory only, for the lifetime of the browser tab.
7. WHEN the user selects Demo, Start blank, a Share_Link load or an example load, THE TombsPad_App SHALL clear the Stash.
8. WHEN the Grid_Size shrinks past the cell of the critter shown in the Inspector, THE HUD SHALL close the Inspector.
9. **[BLOCKED: Canvas.ts handoff]** WHEN the Grid_Size changes, THE TombsPad_App SHALL draw the Altar at the new Grid_Size.

### Requirement 8: Grid size and Undo

**User Story:** As a player, I want resizing to behave like Demo and link load, so that Undo never shows a state that does not fit the Altar.

#### Acceptance Criteria

1. **[BLOCKED: Canvas.ts handoff]** WHEN the Grid_Size changes, THE TombsPad_App SHALL clear the Undo_History.
2. **[BLOCKED: Canvas.ts handoff]** WHEN the user selects Undo after a Grid_Size change, THE TombsPad_App SHALL keep the current Grid_Size.
3. THE TombsPad_App SHALL record Grid_Size changes outside the Undo_History.

### Requirement 9: Share and link load with custom grids

**User Story:** As a player, I want Share links to keep my grid size, so that others hear exactly what I made.

#### Acceptance Criteria

1. WHEN the user selects Share, THE TombsPad_App SHALL encode only the Active_Field, with its Grid_Size, into the Share_Link.
2. WHEN the Initial_State_Resolver decodes a Share_Link with a width and height from 8 to 32, THE Initial_State_Resolver SHALL return the decoded state with source `link`.
3. IF the Initial_State_Resolver decodes a Share_Link with a width or height outside 8–32, THEN THE Initial_State_Resolver SHALL return a new state with source `new` and a reason that names the grid size and the 8–32 range.
4. **[BLOCKED: Canvas.ts handoff]** WHEN a Share_Link with a grid other than 16×16 loads, THE TombsPad_App SHALL draw the Altar at the Grid_Size of that link.

### Requirement 10: Ownership and testing

**User Story:** As a team member, I want this feature to stay inside part B, so that it does not collide with work by parts A and C.

#### Acceptance Criteria

1. THE TombsPad_App SHALL place the Freecam_Module, the Grid_Module and their tests in folders that `.kiro/ownership.json` assigns to `zenquessence`.
2. THE Freecam_Module and THE Grid_Module SHALL each have unit tests and property-based tests under `tests/` folders owned by `zenquessence`.
3. WHILE the Canvas_Handoff is pending, THE TombsPad_App SHALL keep `src/render/scene/Canvas.ts` unchanged on branch `feature/altar-update`.
