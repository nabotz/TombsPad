# Requirements Document

## Introduction

Three HUD Mixer renders the face of the TombsPad HUD and mixer as Three.js objects. Four tombstones (Ghost, Pumpkin, Bat, Spider) stand below the altar. Each has stone volume, engraved text, fader slots and buttons with physical depth. The tombstones face the screen straight on and share the light direction and stone material family of the graves around the altar. HTML keeps layout, keyboard and touch access, and the menus that need a lot of text.

The brief comes from the owner (nabotz, part C). This document is written for the part B owner (zenquessence). The work needs three changes outside part B, all made by their owners: sendori (part A) changes `src/render/scene/Canvas.ts` for the frame manager and adds context-loss handling in the same pull request, sendori adds a channel-settings subscription to `src/audio/`, and nabotz (part C) updates `.kiro/ownership.json`. Requirement 24 sets how these requests are tracked.

**Timing.** This feature is NOT expected before the Friday 10:00 WIB video. It ships afterwards. During prototyping the existing DOM stone HUD (`src/ui/toolbar.ts`, `src/ui/dawMixer.ts`, `src/ui/spookyHudStyles.ts`) stays the default view, and HUD_3D opens only with the `?hud=3d` query parameter. The desktop and mobile defaults switch behind separate gates. After the Stage 4 gate passes, the Desktop_Rollout_Step makes HUD_3D the default at the Desktop_Viewport. The Mobile_Rollout_Step makes HUD_3D the default at the Mobile_Viewport only after the Mobile_Gate also passes on a physical Android phone. DOM_HUD stays available as the fallback after both steps (Requirement 1).

**Branch context.** `feature/altar-update` (PR #33 into `experiment/spooky-3d-ui`; PR #32 is spooky into main) already asks part A for Canvas seams (`setGridSize`, `setCameraPose`, `setPaintingEnabled`) and a `TILT_DEG` change. The frame manager touches the same `Canvas.ts`. sendori confirmed the order after PR #33 on PR #33 (comment 7383508584): the Rune_Palette_Update lands first, then the Frame_Manager_Canvas_PR (Requirement 3).

**Prototype order.** Requirement 23 fixes four prototype stages. Stage 1 is the first integration change that must be proven: one renderer, one Pumpkin tombstone, and the altar viewport.

## Glossary

- **TombsPad**: The browser app in `D:\Kiro Projek\TombsPad`.
- **HUD_3D**: The Three.js drawn face of the HUD and mixer described by this document.
- **DOM_HUD**: The existing HTML and CSS stone HUD (`toolbar.ts`, `dawMixer.ts`, `spookyHudStyles.ts`). It is the default view at a viewport until the Rollout_Step for that viewport and the fallback view afterwards.
- **HUD_Query_Parameter**: The URL query parameter `hud=3d` (as in `?hud=3d`) that opts in to HUD_3D on the same build. It lives in the query string, outside the `#v1` Share hash.
- **Desktop_Rollout_Step**: The separate change, made after the Stage 4 gate of Requirement 23 passes, that makes HUD_3D the default visible HUD and mixer at the Desktop_Viewport.
- **Mobile_Rollout_Step**: The separate change, made after the Stage 4 gate and the Mobile_Gate pass, that makes HUD_3D the default visible HUD and mixer at the Mobile_Viewport.
- **Rollout_Step**: The Desktop_Rollout_Step for the Desktop_Viewport, or the Mobile_Rollout_Step for the Mobile_Viewport.
- **Mobile_Gate**: The checks of Requirement 23 criterion 18: the layout checks in a browser at the Mobile_Viewport, and the touch and performance checks on the Reference_Phone.
- **Frame_Manager**: The new module that owns canvas size, viewports, scissor rectangles and pass order for the single `WebGLRenderer`. Written by zenquessence under `src/ui/three/`.
- **Frame_Manager_Canvas_PR**: The pull request in which sendori changes `Canvas.ts` to hand rendering to the Frame_Manager and adds `webglcontextlost` and `webglcontextrestored` handling.
- **Altar_Scene**: The Three.js scene holding the altar, the graves, the critters and the particles. Drawn by the world camera.
- **UI_Scene**: The Three.js scene holding the tombstones, the control rack, the transport and the tool picker. Drawn by the UI_Camera with its own lights.
- **UI_Camera**: The `OrthographicCamera` that faces the UI_Scene straight ahead.
- **World_Camera**: The perspective camera that drives the altar view and Freecam.
- **Layout_Area**: A DOM element that reserves screen space for one drawn region: the Altar_Area, the HUD_Area or the Mixer_Area.
- **Full_Area_Size**: The width and height of a Layout_Area before the browser viewport, the page scroll or the phone rail clips it.
- **Visible_Rect**: The part of a Layout_Area that is on screen after clipping.
- **Tombstone_View**: The 3D model of one channel (body, plinth, pin, slots, handles, buttons, engraving).
- **Pin**: The small coloured peg on a Tombstone_View that tells channels apart and lights on a note.
- **Mesh_Control**: A mesh that is the visual face of a button or a fader handle.
- **Control_Overlay**: The set of semantic HTML controls (`button`, `input[type="range"]`, `select`) placed over the projected position of each Mesh_Control.
- **Rune_Key**: A paint colour key, one for each `colorIndex` from 0 to 7, drawn today in `toolbar.ts` from `RUNES[colorIndex]`.
- **Rune_Palette**: `src/render/scene/runePalette.ts` (part A), which exports `RUNES` (ordered by `colorIndex` 0 to 7, each entry with the keys `name`, `color` and `path`) and `drawRune(path: string): HTMLCanvasElement`. sendori has confirmed that the order, the keys and the signature stay.
- **Rune_Palette_Update**: sendori's change to the Rune_Palette, landing after PR #33 and before the Frame_Manager_Canvas_PR. The graveyard symbols become filled carvings in a 100 by 100 box, `drawRune` fills instead of stroking, and the slot colours may move to muted tones.
- **Audio_State**: The channel settings returned by `getAllChannelSettings()` in `src/audio/AudioEngine.ts` (preset, volume, mute, solo, octave, pan, reverb send).
- **Settings_Subscription**: The function `onChannelSettingsChange(listener: (change: ChannelSettingsChange) => void): () => void` that sendori adds to `src/audio/`, specified in Requirement 26.
- **ChannelSettingsChange**: The object passed to a Settings_Subscription listener: `{ kind: 'channel', type, settings }` for one critter channel, `{ kind: 'master', volume }` for the master volume, or `{ kind: 'all' }` after a reset or a Mixer_Preset_Import.
- **Mixer_Preset_Import**: The planned feature that loads a set of channel settings at once. It changes the Audio_State outside HUD_3D.
- **Mixer_Panel**: The area that holds the four tombstones.
- **Rail**: The horizontal scroll-snap strip that shows one full tombstone at a time on a Mobile_Viewport.
- **Mobile_Viewport**: A browser viewport 390 CSS px wide and 844 CSS px high, used for layout checks.
- **Desktop_Viewport**: A viewport at least 1280 px wide and 720 px high.
- **Reference_Phone**: A physical Android phone that a team member already has, running Chrome. A mid-range phone is acceptable. If several phones are available, the least powerful one is used. Used for touch, performance and context-loss checks.
- **Device_Record**: The exact model, the RAM, the Android version and the Chrome version of the Reference_Phone.
- **Frame_Pacing_Recording**: A 60-second recording on the Reference_Phone, made after a warm-up, with the demo playing and the Mixer_Panel open.
- **Channel_Switch_Stress_Check**: 50 consecutive channel switches in a browser at the Mobile_Viewport, cycling through all four channels, using both the Rail channel buttons and swipes.
- **Visual_Baseline**: The build of commit `9656fa6` ("Unify TombsPad graveyard, HUD, and mixer styling") with Play demo opened, the default camera and the mixer open, captured at a Desktop_Viewport and at a Mobile_Viewport. It shows the rune glyphs from before the Rune_Palette_Update.
- **Design_Reference**: The file `tombspad-engraved-mixer.html`, the design reference for stone, engraving and layout. nabotz adds it at `.kiro/specs/three-hud-mixer/tombspad-engraved-mixer.html` and shares the commit before stage 1. Until then it is a local file on nabotz's machine (Open Question 1).
- **Verification_Record**: The written record of a check, naming the viewport or device, the date, and the result.
- **Needs_List**: The "Needs from other parts" section of `.kiro/specs/three-hud-mixer/design.md`, listing each request to another part with its file, requested change and owner.
- **Shared_UI_Files**: `src/ui/startApp.ts`, `src/ui/toolbar.ts`, `src/ui/spookyHudStyles.ts` and `src/ui/initialState.ts`, listed under sendori in `.kiro/ownership.json` at the time of writing.
- **Ownership_Map_Change**: The change by nabotz to `.kiro/ownership.json`, confirmed by nabotz for after PR #33 merges, that returns the Shared_UI_Files to part B.
- **Cinzel_Font**: The local font `public/fonts/cinzel/cinzel-latin-600-normal.woff2`.
- **Source_Sans_Font**: The local font `public/fonts/source-sans-3/source-sans-3-latin-wght-normal.woff2`.
- **Engraving_Mask**: A `CanvasTexture` that holds the channel name drawn in Cinzel_Font and is used for colour and bump.
- **Fallback_Trigger**: Any of: WebGL fails to start, the WebGL context is lost, or the user opts out of HUD_3D.
- **Part_A_Files**: `src/render/scene/` (Canvas.ts, spookyStage.ts, slateGrain.ts, gridLayout.ts, runePalette.ts) and `src/audio/`, owned by sendori.
- **Part_B_Files**: `src/ui/` (except the Shared_UI_Files until the Ownership_Map_Change lands), `src/render/creatures/`, `src/render/effects/`, `public/` and their test folders, owned by zenquessence.
- **Part_C_Files**: `src/core/model/`, `src/core/share/`, `tests/` (unlisted folders) and `.kiro/` except the shared `.kiro/specs/`, owned by nabotz.
- **Baseline_Suite**: The existing `npm test` suite (1581 tests in 52 files at the time of writing), `npm run build`, `npm run lint` and `git diff --check`.

## Requirements

### Requirement 1: Delivery timing, default view and rollout

**User Story:** As the team, I want the 3D HUD to ship after the video, stay opt-in while it is a prototype, and become the default on desktop and on phones once each is proven, so that the Friday demo shows a stable DOM HUD and the finished 3D HUD reaches every player.

#### Acceptance Criteria

1. THE TombsPad build that is recorded for the Friday 10:00 WIB video SHALL use DOM_HUD as the only HUD view.
2. WHILE the Rollout_Step for the current viewport has not been merged, THE TombsPad SHALL start in DOM_HUD by default.
3. WHILE the Rollout_Step for the current viewport has not been merged, THE TombsPad SHALL start in HUD_3D only when the page URL carries the HUD_Query_Parameter.
4. WHEN HUD_3D is disabled, THE TombsPad SHALL render without creating the UI_Scene, the Tombstone_Views or the Control_Overlay.
5. WHEN HUD_3D is disabled, THE TombsPad SHALL keep the rendering path of the altar identical in output to the build without this feature.
6. WHEN the Stage 4 gate of Requirement 23 has passed, THE HUD_3D work SHALL deliver the Desktop_Rollout_Step as a separate pull request that makes HUD_3D the default visible HUD and mixer at the Desktop_Viewport.
7. IF the Stage 4 gate of Requirement 23 has not passed, THEN THE HUD_3D work SHALL keep both the Desktop_Rollout_Step and the Mobile_Rollout_Step unmerged.
8. WHILE the Rollout_Step for the current viewport is merged, THE TombsPad SHALL show DOM_HUD whenever a Fallback_Trigger occurs.
9. WHERE the user opts out of HUD_3D after the Rollout_Step for the current viewport, THE TombsPad SHALL start in DOM_HUD.
10. THE TombsPad SHALL provide semantic HTML controls for keyboard and screen-reader access in both DOM_HUD and HUD_3D.
11. WHEN the Stage 4 gate of Requirement 23 and the Mobile_Gate have both passed, THE HUD_3D work SHALL deliver the Mobile_Rollout_Step as a separate pull request that makes HUD_3D the default visible HUD and mixer at the Mobile_Viewport.
12. IF the Mobile_Gate has not passed, THEN THE HUD_3D work SHALL keep the Mobile_Rollout_Step unmerged and THE TombsPad SHALL start in DOM_HUD by default at the Mobile_Viewport, also after the Desktop_Rollout_Step has merged.
13. WHEN the page URL carries the HUD_Query_Parameter, THE TombsPad SHALL read and write the Share hash in the unchanged `#v1` format.
14. THE TombsPad SHALL serve DOM_HUD and HUD_3D from the same build, selected at startup by the HUD_Query_Parameter or the Rollout_Step default.

### Requirement 2: File ownership and placement

**User Story:** As zenquessence, I want all new code in part B folders and every change to another part's files handed off, so that no member's files are edited without agreement.

#### Acceptance Criteria

1. THE HUD_3D code SHALL live in new files under `src/ui/three/`, and its tests under `tests/ui/three/`.
2. THE HUD_3D work SHALL NOT require edits to Part_C_Files.
3. THE HUD_3D work SHALL use the setters, the getters and the Settings_Subscription of `src/audio/AudioEngine.ts` and `src/audio/scheduler.ts` without editing any file in `src/audio/`.
4. WHEN a change to a Part_A_File is needed, THE HUD_3D work SHALL record that change as a Needs_List entry (Requirement 24) that names the file, the requested change or API, the reason and the owner.
5. THE HUD_3D work SHALL NOT edit a Part_A_File before sendori has agreed to the handoff request in writing on the pull request.
6. WHILE the Ownership_Map_Change has not landed, THE HUD_3D work SHALL edit a Shared_UI_File only after sendori has agreed in a pull request comment who makes that change.
7. THE HUD_3D work SHALL store this spec and its follow-up documents only under `.kiro/specs/three-hud-mixer/`.
8. WHEN the Ownership_Map_Change has landed, THE HUD_3D work SHALL treat the Shared_UI_Files as Part_B_Files.
9. THE Frame_Manager SHALL be written and maintained by zenquessence under `src/ui/three/`.
10. THE `Canvas.ts` change that hands rendering to the Frame_Manager SHALL be made by sendori in the Frame_Manager_Canvas_PR.

### Requirement 3: Sequencing with the altar-update spec

**User Story:** As a team member, I want the frame manager to land in an order that does not collide with altar-update, so that `Canvas.ts` stays reviewable.

#### Acceptance Criteria

1. THE Frame_Manager_Canvas_PR SHALL be opened only after PR #33 (`feature/altar-update`, which carries the Canvas seams `setGridSize`, `setCameraPose` and `setPaintingEnabled`) has merged.
2. WHEN the Frame_Manager handoff is written, THE handoff SHALL list the exact `Canvas.ts` members that move out of `Canvas.ts` (renderer creation, `setSize`, `render`, `setRenderOverride`, resize handling) and the members that stay.
3. THE handoff SHALL keep the existing `Canvas.ts` public API (`getSceneHandles`, `setRenderOverride`, `setCameraPose`, `setPaintingEnabled`, `setGridSize`, `onResize`, `getViewportWorldHeight`) working for callers until the Frame_Manager is the default.
4. THE HUD_3D work SHALL NOT change the `TILT_DEG` value or the Freecam pose conventions defined by altar-update.
5. IF PR #33 has not merged when HUD_3D work begins, THEN THE HUD_3D work SHALL limit itself to Requirement 23 stage 1 prototype code that lives only under `src/ui/three/` and does not modify `Canvas.ts`.
6. WHEN both altar-update and HUD_3D need a `Canvas.ts` change in the same release, THE two changes SHALL land as separate pull requests so each is reviewed on its own.
7. THE Frame_Manager_Canvas_PR SHALL add `webglcontextlost` and `webglcontextrestored` handling to `Canvas.ts`, because `Canvas.ts` handles neither event today.
8. THE Frame_Manager_Canvas_PR SHALL be opened only after the Rune_Palette_Update has merged, so the order after PR #33 is the Rune_Palette_Update first and the Frame_Manager_Canvas_PR second.

### Requirement 4: Frame manager and single renderer

**User Story:** As a developer, I want one renderer owned by one module, so that size, viewport and pass order have a single source of truth.

#### Acceptance Criteria

1. WHERE HUD_3D is enabled, THE Frame_Manager SHALL own exactly one `WebGLRenderer`, shared by the Altar_Scene and the UI_Scene.
2. THE Frame_Manager SHALL own the canvas pixel size, the viewport and scissor rectangle of each pass, and the pass order.
3. THE Frame_Manager SHALL compute each viewport from the bounding rectangle of its Layout_Area.
4. WHEN a Layout_Area is clipped by the browser viewport, the page scroll or the Rail, THE Frame_Manager SHALL compute the projection from the Full_Area_Size and clip the drawing to the Visible_Rect with the scissor test.
5. WHEN the container resizes, THE Frame_Manager SHALL update the canvas size, every viewport and every scissor rectangle before the next frame is drawn.
6. WHEN the device pixel ratio changes, THE Frame_Manager SHALL update the drawing buffer size and the bloom target size before the next frame is drawn.
7. THE Frame_Manager SHALL cap the device pixel ratio at 2, matching the cap in `Canvas.ts`.
8. THE Frame_Manager SHALL expose a pure function that maps a Layout_Area rectangle, a clip rectangle and a device pixel ratio to a viewport rectangle and a scissor rectangle in buffer pixels.
9. FOR ALL Layout_Area rectangles and clip rectangles, THE scissor rectangle returned by that function SHALL lie inside the viewport rectangle (invariant property).
10. THE Frame_Manager SHALL set the `autoClear` state and clear order so that the altar pass, the bloom composite and the UI pass do not erase each other.

### Requirement 5: Altar rendering parity through the Frame_Manager

**User Story:** As a player, I want the altar to look and respond the same after the renderer change, so that painting and bloom keep working.

#### Acceptance Criteria

1. THE Frame_Manager SHALL render the Altar_Scene with the World_Camera into the Altar_Area viewport.
2. THE Frame_Manager SHALL render bloom into a target that has the size of the Altar_Area in buffer pixels, and composite the result into the altar viewport.
3. THE Frame_Manager SHALL apply colour conversion and tone mapping exactly once on the altar path.
4. THE Frame_Manager SHALL reuse `setupBloom` from `src/render/effects/bloom.ts` or a part B module with the same options (`strength` 0.45, `radius` 0.32, `threshold` 0.83), so the altar bloom matches the current build.
5. THE Frame_Manager SHALL compute the particle scale passed to `CreatureRenderer.setParticlePixelsPerUnit` from the altar viewport height in buffer pixels divided by `getViewportWorldHeight()`.
6. WHEN the pointer is over a tile in the Altar_Area, THE Canvas raycast SHALL return the same column and row as in the current build, for the same pointer position, camera mode and grid size.
7. WHEN the pointer is outside the Altar_Area, THE Canvas raycast SHALL return no cell.
8. WHEN the Altar_Area is clipped by scroll, THE raycast SHALL use the Full_Area_Size so the cell under the pointer does not shift.
9. THE altar pass SHALL pass the Baseline_Suite and, in a browser at Desktop_Viewport and Mobile_Viewport, match the Visual_Baseline in framing, colour and bloom, following the visual-check rules of Requirement 22 and the glyph rule of Requirement 23 criterion 16 (visual check).

### Requirement 6: UI scene rendering

**User Story:** As a player, I want the HUD text and engraving to stay sharp, so that labels remain readable next to a bloomed altar.

#### Acceptance Criteria

1. THE Frame_Manager SHALL render the UI_Scene with the UI_Camera after the altar pass, outside the altar bloom.
2. THE UI_Camera SHALL be an `OrthographicCamera` that faces the UI_Scene straight ahead, so that the height of buttons, text and panel positions stay the same at any World_Camera position.
3. THE UI_Scene SHALL carry its own lights and SHALL NOT use the lights of the Altar_Scene.
4. THE UI_Scene lighting SHALL use a soft key light from the upper left, with the same direction as the key light of the altar (`src/render/effects/lighting.ts`, key position x = -6, y = 11, z = 5, as used in `startApp.ts`).
5. WHEN the Mixer_Panel is closed or entirely off screen, THE Frame_Manager SHALL skip the UI_Scene draw call for the Mixer_Area.
6. WHEN an Altar_Area or a HUD_Area is entirely off screen, THE Frame_Manager SHALL skip the draw call for that area.
7. THE Frame_Manager SHALL merge the altar pass, the bloom composite and the UI pass into the single application frame loop that `startApp.ts` runs through `requestAnimationFrame`.
8. THE UI_Scene SHALL NOT contain the altar, the graves or the critters.

### Requirement 7: Tombstone model

**User Story:** As a player, I want four solid tombstones that look like the graves around the altar, so that the mixer belongs to the scene.

#### Acceptance Criteria

1. THE Tombstone_View body SHALL be built from a `THREE.Shape` with a curved head, shoulders, straight sides and a flat base, extruded with `ExtrudeGeometry`.
2. THE Tombstone_View body and its plinth SHALL have an extrusion depth greater than 0 and a bevel of at most 0.06 world units, so the edge catches light.
3. THE HUD_3D SHALL build the four Tombstone_Views from one shared body geometry and one shared body material.
4. THE HUD_3D SHALL distinguish the four channels only by the engraved name, the Pin colour and the control feedback colour.
5. THE Pin colours SHALL be the existing channel accents: Ghost `#b4c9e4`, Pumpkin `#e8aa70`, Bat `#8bc7bb`, Spider `#d49bac`.
6. THE Tombstone_View SHALL face the UI_Camera directly, with no rotation about any axis.
7. WHEN the HUD_3D is torn down, THE HUD_3D SHALL dispose every geometry, material and texture it created.

### Requirement 8: Stone material and lighting

**User Story:** As a player, I want the HUD stone to match the graves, so that the scene reads as one place.

#### Acceptance Criteria

1. THE stone surfaces of HUD_3D SHALL use `MeshStandardMaterial` with a matte roughness of at least 0.9.
2. THE stone base colour SHALL come from the colours defined in `src/render/scene/spookyStage.ts` (`0x3b3944`, `0x57535e`, `0x74717a`) and the grain from `src/render/scene/slateGrain.ts`.
3. THE HUD_3D SHALL import the grain generator from Part_A_Files without editing it.
4. THE stone perimeter (body edge, plinth edge, slot lips) SHALL use grain and crack detail of higher contrast than the writing plane.
5. THE writing plane SHALL use a finer grain than the perimeter.
6. THE UI_Scene SHALL show contact shadows at the base of each Tombstone_View and at the corners of each slot.
7. THE HUD control rack, the transport and the tool picker SHALL use the same bevel shape, light direction and material family as the Tombstone_Views.
8. THE colour accents of HUD_3D SHALL be limited to the Pin and the control feedback.

### Requirement 9: Faders and buttons

**User Story:** As a player, I want faders and buttons with physical depth and visible state, so that I can read the mixer by looking at it.

#### Acceptance Criteria

1. THE Tombstone_View fader slot SHALL be built from a lip, inner walls and a floor darker than the lip.
2. THE fader handle mesh SHALL move along the slot axis according to the Level value, from the bottom end at 0 to the top end at 1.
3. THE slot travel SHALL be at least 60 px at a Mobile_Viewport, so the handle position reads from the front.
4. THE HUD_3D SHALL expose a pure function that maps a Level value in [0, 1] to a handle position along the slot, and a pure function that maps a handle position back to a Level value.
5. FOR ALL Level values in [0, 1] expressed as integer percents, mapping to a handle position and back SHALL return the same percent (round-trip property).
6. WHILE the Mute button is active, THE Mute Mesh_Control SHALL sit in a pressed-in position below its resting position.
7. WHILE the Solo button is active, THE Solo Mesh_Control SHALL sit in a pressed-in position below its resting position.
8. WHEN the user activates Audition, THE Audition Mesh_Control SHALL play a press motion of between 80 ms and 200 ms and return to rest.
9. WHEN the user activates Play/Pause, THE Play/Pause Mesh_Control SHALL play a press motion of between 80 ms and 200 ms and return to rest.
10. WHERE the user has requested reduced motion, THE Mesh_Controls SHALL change position without animation.
11. THE Tombstone_Views SHALL place Instrument, Octave and Reverb at the same position on each tombstone, and Mute, Solo and Audition at the base of each tombstone.
12. THE four Tombstone_Views SHALL share one control layout, so the fader axis and the button row align across channels.

### Requirement 10: Engraving

**User Story:** As a player, I want the channel names cut into the stone, so that the mixer looks carved.

#### Acceptance Criteria

1. THE HUD_3D SHALL draw each channel name into an Engraving_Mask using Cinzel_Font, weight 600, only after `document.fonts.load` for Cinzel_Font has resolved.
2. IF the Cinzel_Font load fails, THEN THE HUD_3D SHALL draw the Engraving_Mask with the serif fallback and log one warning.
3. THE Engraving_Mask SHALL feed both the colour map and the bump map of the tombstone face.
4. THE groove fill SHALL be darker than the surrounding writing plane.
5. THE lower lip of each groove SHALL show a soft reflection so the letters read as cut into the surface.
6. THE Engraving_Mask SHALL be drawn at a size that keeps the letter strokes at least 1 device pixel wide at a Mobile_Viewport and at 200 percent browser zoom.
7. WHEN the device pixel ratio or the browser zoom changes, THE HUD_3D SHALL redraw the Engraving_Mask for the new scale.
8. THE engraving SHALL be readable at a Mobile_Viewport and at 200 percent browser zoom (visual check by hand).

### Requirement 11: Typography

**User Story:** As a player, I want consistent type across the HUD, so that labels stay legible.

#### Acceptance Criteria

1. THE HUD_3D, the Control_Overlay labels and DOM_HUD SHALL use only two font families: Cinzel_Font for names and titles, and Source_Sans_Font for control labels, status text and values.
2. THE HUD_3D SHALL load both fonts from `public/fonts/` and SHALL NOT request a font from another origin.
3. THE control labels, status text and value readouts SHALL have a contrast ratio of at least 4.5:1 against their background.
4. THE status text SHALL render at a font size of at least 12 px at a Mobile_Viewport.

### Requirement 12: Pin, status and accents

**User Story:** As a player, I want each channel to show when it plays and what state it is in, so that I can follow the music.

#### Acceptance Criteria

1. WHEN a critter of a channel's type triggers a note, THE Pin of that channel SHALL light for between 150 ms and 400 ms and then return to its resting brightness.
2. THE HUD_3D SHALL take the note event from the same call site that currently calls `toolbar.pulseChannel(note.critterType)` in `startApp.ts`, which is fed by the scheduler step.
3. WHILE a channel is muted, THE Pin of that channel SHALL NOT light on a note.
4. WHILE another channel's Solo suppresses a channel, THE Pin of the suppressed channel SHALL NOT light on a note.
5. WHERE the user has requested reduced motion through `prefers-reduced-motion`, THE Pin SHALL NOT play a pulse animation and SHALL show the lit state as a static change for the same duration.
6. WHILE a channel is muted, THE Tombstone_View SHALL show the text `Muted`.
7. WHILE a channel is solo and not muted, THE Tombstone_View SHALL show the text `Solo`.
8. WHILE another channel's Solo suppresses a channel that is neither muted nor solo, THE Tombstone_View SHALL show the text `Other channel soloed`.
9. WHILE a channel is neither muted, solo nor suppressed, THE Tombstone_View SHALL show an empty status.
10. THE status SHALL be conveyed by button relief and text, and stone volume SHALL be conveyed by light and shadow.
11. THE Share toast and the critter popover SHALL use flat surfaces with room for text, and SHALL NOT be drawn as 3D stone.
12. THE HUD_3D SHALL use a Pin lit duration of 220 ms by default, inside the range of criterion 1.

### Requirement 13: Transport, tool picker and control rack

**User Story:** As a player, I want the transport and the tools to match the mixer, so that the HUD reads as one object.

#### Acceptance Criteria

1. THE HUD_3D SHALL draw the Play/Pause control, the tempo and scale controls, the tool picker (Paint, Erase, Critter, Undo) and the control rack with the same bevel shape, light direction and stone material family as the Tombstone_Views.
2. THE transport and the tool picker SHALL keep the same labels, tooltips and handler behaviour as in DOM_HUD.
3. WHILE a tool is the active tool, THE tool picker Mesh_Control of that tool SHALL sit in a pressed-in position.
4. THE transport and the tool picker SHALL be built in Requirement 23 stage 3, after the Pumpkin tombstone shape is proven.
5. THE Share toast, the critter popover and the start card SHALL remain DOM elements.

### Requirement 14: Desktop layout

**User Story:** As a desktop player, I want four tombstones side by side below the altar, so that I see every channel at once.

#### Acceptance Criteria

1. WHILE the viewport is a Desktop_Viewport, THE Mixer_Panel SHALL show all four Tombstone_Views side by side below the altar.
2. WHILE the viewport is a Desktop_Viewport, THE four Tombstone_Views SHALL share one base line, one fader axis height and one button row height.
3. WHILE a preset name is longer than the label space of its tombstone, THE Control_Overlay `select` SHALL show the full name in its option list and THE Tombstone_View SHALL show the name cut with an ellipsis, with the full name in the accessible name and tooltip.
4. THE longest name in `getInstrumentPresets()` SHALL stay readable in the open Instrument menu.
5. WHEN the demo opens at a Desktop_Viewport with HUD_3D enabled, THE Mixer_Panel SHALL show four tombstones without scrolling (visual check).

### Requirement 15: Mobile layout and Rail

**User Story:** As a phone player, I want one full tombstone at a time with a way to jump between channels, so that the mixer fits a 390 px screen.

#### Acceptance Criteria

1. WHILE the viewport is a Mobile_Viewport, THE Mixer_Panel SHALL start closed.
2. WHEN the user opens the mixer at a Mobile_Viewport, THE Mixer_Panel SHALL open inline below the altar.
3. WHILE the Mixer_Panel is open at a Mobile_Viewport, THE Rail SHALL show one full Tombstone_View and four named buttons (Ghost, Pumpkin, Bat, Spider) that jump to a channel.
4. WHILE the Mixer_Panel is open at a Mobile_Viewport, THE layout SHALL keep the Altar_Area at 303 px or more in height and the Mixer_Panel between 285 px and 300 px in height.
5. WHEN the user presses a channel button or swipes the Rail, THE Rail SHALL scroll to that channel and THE channel buttons SHALL set `aria-current="true"` on the visible channel and `"false"` on the others.
6. WHEN the visible channel changes, THE HUD_3D SHALL keep keyboard focus on the same control position in the new tombstone.
7. WHEN the user drags vertically on a fader, THE fader SHALL change Level and THE Rail SHALL NOT scroll.
8. WHEN the user starts a swipe in the gap area between tombstones, THE Rail SHALL scroll to the neighbour channel.
9. WHEN the user scrolls the page vertically, THE page SHALL scroll back to the altar.
10. THE page SHALL have no horizontal scroll at a Mobile_Viewport.
11. THE touch target of every Control_Overlay control SHALL be at least 44 px by 44 px.
12. WHEN the Channel_Switch_Stress_Check has finished, THE altar SHALL still accept Paint, Erase and Undo with correct cell positions (manual check at Mobile_Viewport).
13. WHEN each switch of the Channel_Switch_Stress_Check has finished, THE Rail channel button with `aria-current="true"` SHALL name the channel of the Tombstone_View that is visible in the Rail.
14. WHEN each switch of the Channel_Switch_Stress_Check has finished, THE Audio_State of every channel SHALL equal the Audio_State of that channel before the Channel_Switch_Stress_Check started.

### Requirement 16: Camera behaviour

**User Story:** As a player, I want the HUD to stay in front of me in every camera mode, so that I can use the mixer while flying the camera.

#### Acceptance Criteria

1. WHILE Freecam is active at any World_Camera position, THE UI_Camera SHALL keep the UI_Scene front-facing and unchanged in size and position.
2. WHILE the 2D camera mode is active and WebGL is available, THE Frame_Manager SHALL draw the 2D altar view and still draw the UI_Scene.
3. WHEN the user switches between 3D, 2D and Freecam, THE UI_Scene SHALL keep the position of every Mesh_Control.
4. WHILE Freecam is active, THE HUD_3D input handlers SHALL NOT start or stop Freecam, and SHALL NOT change the World_Camera.

### Requirement 17: Interaction and accessibility

**User Story:** As a keyboard, touch or screen reader user, I want real controls at the position of every 3D control, so that I can operate the mixer without seeing the meshes.

#### Acceptance Criteria

1. THE Control_Overlay SHALL use semantic `button`, `input[type="range"]` and `select` elements at the projected position of each Mesh_Control.
2. THE Control_Overlay hit area SHALL follow the projected point of its mesh and MAY be larger than the mesh shape.
3. WHEN the Mixer_Panel moves, scrolls or resizes, THE Control_Overlay SHALL update every control position before the next frame is drawn.
4. THE HUD_3D SHALL expose a pure function that maps a mesh anchor position, a Layout_Area rectangle and a UI_Camera to a CSS pixel rectangle.
5. FOR ALL anchor positions inside the UI_Camera frustum, THE CSS pixel rectangle returned SHALL lie inside the Layout_Area rectangle (invariant property).
6. WHEN a Control_Overlay element gains or loses focus, THE corresponding Mesh_Control SHALL show or hide a visible focus indicator.
7. WHEN a Control_Overlay element is pressed, disabled or changed, THE corresponding Mesh_Control SHALL show the same state.
8. THE Instrument and Octave controls SHALL use native `select` menus so every option and long name is easy to pick.
9. THE Control_Overlay SHALL give each control an accessible name that includes the channel name and the control name, for example `Pumpkin volume`.
10. THE Mute and Solo controls SHALL set `aria-pressed` to match the Audio_State.
11. THE focus indicator SHALL have a contrast ratio of at least 3:1 against its neighbouring colours and follow the WAI-ARIA button pattern.
12. WHEN a Mesh_Control is disabled (for example Octave while a kit instrument is selected), THE corresponding Control_Overlay element SHALL be disabled and its `title` SHALL state the reason.

### Requirement 18: Audio binding

**User Story:** As a player, I want what I see, read and hear to agree, so that no control shows a stale value, whichever view or feature changed it.

#### Acceptance Criteria

1. THE Control_Overlay SHALL call the existing setters in `src/audio/AudioEngine.ts`: `setChannelPreset`, `setChannelVolume`, `setChannelMuted`, `setChannelSolo`, `setChannelOctave`, `setChannelReverbSend` and `previewInstrument`.
2. THE Tombstone_View, the status text, the inspector and the Control_Overlay SHALL read their values from the same Audio_State through `getAllChannelSettings()`.
3. WHEN the Audio_State changes from any source (the Control_Overlay, the inspector, the popover, the DOM_HUD mixer or a Mixer_Preset_Import), THE HUD_3D SHALL refresh every Tombstone_View and Control_Overlay value from the Audio_State before the next frame is drawn.
4. WHILE a channel has both Mute and Solo active, THE Tombstone_View SHALL show both Mesh_Controls pressed and the text `Muted`.
5. WHEN the user activates Audition while the channel is muted, THE HUD_3D SHALL call `previewInstrument` and SHALL show the Audition press motion, without changing the mute state.
6. WHEN the selected instrument is a kit, THE Octave control SHALL be disabled and show the placeholder dash, as DOM_HUD does today.
7. WHEN the user changes the Instrument, THE HUD_3D SHALL call `onChannelChange` so the sample-loading status and the popover update, as DOM_HUD does today.
8. THE HUD_3D SHALL NOT keep its own copy of channel settings that can differ from the Audio_State.
9. THE HUD_3D SHALL NOT change the audio playback timing, the scheduler loop or the step function.
10. WHERE the Settings_Subscription exists in `src/audio/`, THE HUD_3D SHALL subscribe to the Settings_Subscription when HUD_3D starts and refresh from `getAllChannelSettings()` on each notification.
11. WHEN the HUD_3D is torn down, THE HUD_3D SHALL call the unsubscribe function returned by the Settings_Subscription.
12. WHILE the Settings_Subscription does not exist in `src/audio/`, THE HUD_3D SHALL re-read `getAllChannelSettings()` after each of its own setter calls, as a temporary measure that does not satisfy criterion 3 for external changes.
13. THE Stage 4 gate of Requirement 23 SHALL require that a change made through the DOM_HUD mixer, and through a Mixer_Preset_Import where that feature exists, appears in HUD_3D before the next frame is drawn.
14. WHEN the Settings_Subscription calls the HUD_3D listener one or more times, THE HUD_3D SHALL collect those changes and re-render the Tombstone_Views and the Control_Overlay once, in the next animation frame.
15. WHEN the HUD_3D listener receives a ChannelSettingsChange of kind `'all'`, THE HUD_3D SHALL re-read every channel through `getAllChannelSettings()` before the next re-render.
16. THE HUD_3D listener SHALL NOT call any setter of `src/audio/AudioEngine.ts`.

### Requirement 19: Fallback view and context loss

**User Story:** As a player on a weak device, I want the DOM HUD whenever WebGL is not usable, so that the app never loses its mixer.

#### Acceptance Criteria

1. IF WebGL fails to start, THEN THE TombsPad SHALL show DOM_HUD and keep every control working.
2. IF the WebGL context is lost, THEN THE TombsPad SHALL show DOM_HUD within 1 second and keep every control working.
3. WHEN the WebGL context is restored, THE Frame_Manager SHALL rebuild its render targets and textures, and SHALL return to HUD_3D only if HUD_3D was enabled before the loss.
4. WHEN DOM_HUD is the active view, THE DOM_HUD SHALL keep its class names (`.tomb`, `.tomb-title`, `.well`, `.chip`, `.playing`), its ARIA attributes (`aria-pressed`, `aria-current`, `aria-live`, `aria-orientation`) and its handlers unchanged from the current `dawMixer.ts`, `toolbar.ts` and `spookyHudStyles.ts`.
5. WHEN the view switches between HUD_3D and DOM_HUD, THE Audio_State, the altar state and the playback state SHALL stay unchanged.
6. WHEN the view switches between HUD_3D and DOM_HUD, THE switch SHALL NOT restart playback or reset the tempo, scale, channel settings or the Undo history.
7. IF the WebGL context is lost or restored repeatedly, THEN THE TombsPad SHALL NOT leak render targets or event listeners (checked by counting created and disposed resources in a test of the lifecycle code).
8. THE verification of criteria 2 and 3 SHALL force the context loss and the restore in a browser with `loseContext()` and `restoreContext()` of the `WEBGL_lose_context` extension.
9. THE verification SHALL background and reopen TombsPad on the Reference_Phone with HUD_3D enabled and the demo loaded, and SHALL record in the Verification_Record the Device_Record, whether the context was lost, which view was shown on return, and how long recovery took.
10. WHEN TombsPad returns from a forced context loss or from background on the Reference_Phone, THE Audio_State of every channel (preset, volume, mute, solo, octave, pan and reverb send) SHALL equal the Audio_State before the loss or the backgrounding.

### Requirement 20: Preserved behaviour

**User Story:** As a player, I want everything that works today to keep working, so that this feature is only a new look.

#### Acceptance Criteria

1. WHEN HUD_3D is enabled, THE TombsPad SHALL keep Paint, Erase, Critter placement and Undo working with the same results as the current build.
2. WHEN HUD_3D is enabled, THE TombsPad SHALL keep Share link creation and the hash round-trip working, and SHALL NOT change the share format.
3. WHEN HUD_3D is enabled, THE TombsPad SHALL keep the Demo confirm flow, the examples and the start card working.
4. WHEN HUD_3D is enabled, THE TombsPad SHALL keep Play/Pause working through the scheduler without a change to the timing of notes.
5. WHEN HUD_3D is enabled, THE TombsPad SHALL keep the note-timing path `CreatureRenderer.update(state, next?)` unchanged.
6. WHEN HUD_3D is enabled, THE TombsPad SHALL keep the 3D, 2D and Freecam camera modes working.
7. WHERE the user has requested reduced motion, THE HUD_3D SHALL follow `prefers-reduced-motion` for every animation it adds.
8. THE implementation SHALL pass the Baseline_Suite: `npm test`, `npm run build`, `npm run lint` and `git diff --check`.

### Requirement 21: Performance and stability

**User Story:** As a phone player, I want music and the altar to stay smooth while I use the mixer, so that touching a fader never breaks playback.

#### Acceptance Criteria

1. WHILE the Frame_Pacing_Recording runs, THE TombsPad SHALL draw an average of at least 30 frames per second over the 60 seconds.
2. WHILE the user drags a fader or scrolls the Rail on the Reference_Phone, THE audio playback SHALL continue without audible dropouts or timing drift (manual check on device).
3. THE HUD_3D SHALL allocate no new geometry, material or texture inside the per-frame loop after the first frame.
4. WHEN no value, focus, press or Pin state changed since the previous frame, THE HUD_3D SHALL skip the UI_Scene update work for the Tombstone_Views.
5. THE Frame_Manager SHALL cap the number of draw passes per frame at the altar pass, the bloom composite and one UI pass for each visible UI Layout_Area.
6. THE performance Verification_Record SHALL name the Device_Record (exact model, RAM, Android version and Chrome version) and record every performance result against that device.
7. WHILE the Frame_Pacing_Recording runs, THE TombsPad SHALL draw no more than 5 percent of frames with a frame time above 50 ms.
8. WHILE the user drags a fader on the Reference_Phone, THE fader handle SHALL show visible movement within 100 ms of the finger movement (manual check on device).
9. THE layout checks at a Mobile_Viewport SHALL run in a browser set to 390 by 844 CSS px, and THE performance checks of criteria 1, 2, 7 and 8 SHALL run on the Reference_Phone.
10. THE Verification_Record of the Frame_Pacing_Recording SHALL state the length of the warm-up that came before the 60 seconds.

### Requirement 22: Testability of pure logic and visual checks

**User Story:** As a developer, I want the geometry and layout maths as pure functions and a fixed rule for visual checks, so that Vitest in Node can check the maths and visual results can be compared fairly.

#### Acceptance Criteria

1. THE HUD_3D SHALL keep viewport and scissor maths, Level-to-handle mapping, mesh-anchor-to-CSS mapping and status text selection in modules that import neither the DOM nor `THREE.WebGLRenderer`.
2. THE status text selection function SHALL take a channel's `muted` and `solo` values and the `anySolo` value, and return one of `Muted`, `Solo`, `Other channel soloed` or an empty string.
3. FOR ALL combinations of `muted`, `solo` and `anySolo`, THE status text selection function SHALL return `Muted` whenever `muted` is true (property).
4. FOR ALL combinations of `muted`, `solo` and `anySolo`, THE status text selection function SHALL return the same text as the `state` mapping in `syncChannelUI` of `dawMixer.ts` (model-based property).
5. THE tests for these modules SHALL live under `tests/ui/three/` and run in the existing Node Vitest environment.
6. WHERE a criterion can only be checked in a browser or on a device (visual match, finger drag, focus ring, frame rate), THE Verification_Record SHALL name the viewport (Desktop_Viewport or Mobile_Viewport) or the Reference_Phone, and the date of the check.
7. WHERE a screenshot comparison tool (for example Playwright screenshot comparison) is used, THE comparison SHALL capture the reference and the candidate with the same browser, viewport, camera pose and demo state.
8. THE final decision on every visual check SHALL be made by hand, with any screenshot comparison used only as an aid.
9. THE engraving, the focus indicator, the touch interactions and the motion SHALL be reviewed by hand in addition to any screenshot comparison.

### Requirement 23: Prototype order and acceptance gates

**User Story:** As the team, I want the work to go in four stages with a gate at each, so that the riskiest change is proven first.

#### Acceptance Criteria

1. WHEN stage 1 starts, THE HUD_3D work SHALL connect one Pumpkin Tombstone_View and the altar viewport to the same renderer, and compare framing, colour, bloom and Paint accuracy against the Visual_Baseline.
2. THE stage 1 SHALL test Control_Overlay projection on resize and on scroll.
3. THE stage 1 SHALL pass before stage 2 starts.
4. WHEN stage 2 starts, THE HUD_3D work SHALL finish the fader slot, button relief and engraving on the Pumpkin Tombstone_View.
5. THE stage 2 SHALL test, at a Mobile_Viewport, the fader with a finger, keyboard focus, a long preset name and the `Other channel soloed` status.
6. THE stage 2 SHALL pass before the other three tombstones copy its shape and control points.
7. WHEN stage 3 starts, THE HUD_3D work SHALL apply the same material and interaction to the transport and the tool picker.
8. THE stage 3 SHALL check at a Desktop_Viewport that the demo opens with four tombstones visible, and at a Mobile_Viewport that the mixer starts closed, all channels are reachable and the Channel_Switch_Stress_Check meets Requirement 15 criteria 12 to 14.
9. WHEN stage 4 starts, THE HUD_3D work SHALL test demo, Paint and Undo, critter placement, Play/Pause, 3D, 2D and Freecam camera, Share, every audio control and every preset choice.
10. THE stage 4 SHALL check playback stability while dragging a fader and scrolling on the Reference_Phone.
11. THE stage 4 SHALL run `npm test` and `npm run build` and pass both.
12. IF a stage fails its checks, THEN THE HUD_3D work SHALL stay in the earlier stage and DOM_HUD SHALL stay the default view.
13. WHEN stage 1 starts, THE HUD_3D work SHALL capture the Visual_Baseline from commit `9656fa6` by opening Play demo with the default camera and the mixer open, at a Desktop_Viewport and at a Mobile_Viewport, and SHALL name the commit and the screenshots in the stage 1 Verification_Record.
14. IF the commit that adds the Design_Reference at `.kiro/specs/three-hud-mixer/tombspad-engraved-mixer.html` does not exist, THEN THE HUD_3D work SHALL NOT start stage 1.
15. THE stage 2 and stage 3 checks SHALL compare the stone, the engraving and the layout of HUD_3D against the Design_Reference.
16. WHEN stage 1 compares the altar, THE HUD_3D work SHALL compare framing, colour, bloom and Paint accuracy against the Visual_Baseline (commit `9656fa6`, old symbols), and SHALL compare the rune glyph shapes and the rune slot colours against the Rune_Palette_Update (new symbols) instead of the Visual_Baseline.
17. IF the Rune_Palette_Update has not merged, THEN THE HUD_3D work SHALL NOT pass the stage 1 gate.
18. WHEN the Stage 4 gate has passed, THE Mobile_Gate SHALL check the layout of Requirement 15 and the Channel_Switch_Stress_Check in a browser at the Mobile_Viewport, the touch checks of Requirement 15 criteria 7 and 8 and Requirement 21 criteria 2 and 8 on the Reference_Phone, and the performance checks of Requirement 21 criteria 1 and 7 on the Reference_Phone.
19. THE Mobile_Gate Verification_Record SHALL name the Device_Record of the Reference_Phone used.

### Requirement 24: Handoff requests to other parts

**User Story:** As a team member, I want every request to another part listed in one place and announced where the owner is notified, so that no request is lost or made without agreement.

#### Acceptance Criteria

1. THE HUD_3D work SHALL list every request for a change to another part's files as a Needs_List entry that names the file, the requested change and the owner.
2. WHEN a Needs_List entry is ready for its owner, THE HUD_3D work SHALL post a comment on the relevant pull request that tags the owner and links to that Needs_List entry.
3. THE `.kiro/specs/three-hud-mixer/tasks.md` file SHALL keep a one-line record for each Needs_List entry.
4. THE Needs_List SHALL include at least these requests: the Frame_Manager_Canvas_PR with context-loss handling (owner sendori), the Settings_Subscription in `src/audio/` (owner sendori), and the Ownership_Map_Change for the Shared_UI_Files (owner nabotz).

### Requirement 25: Rune glyphs from the rune palette

**User Story:** As a player, I want the HUD rune keys and tool picker to show the same symbols as the graveyard, so that the symbols stay in sync when part A redraws them.

#### Acceptance Criteria

1. THE HUD_3D tool picker and Rune_Keys SHALL draw each rune glyph with `RUNES` and `drawRune` imported from the Rune_Palette.
2. THE HUD_3D SHALL NOT keep its own copy of rune paths or rune colours.
3. THE HUD_3D SHALL select the rune for a Rune_Key only by its `colorIndex` position in `RUNES`, and SHALL NOT depend on the `name` or `path` value of a rune.
4. WHEN sendori changes the glyphs in the Rune_Palette and keeps the `colorIndex` order, THE HUD_3D Rune_Keys and tool picker SHALL show the new glyphs without a change to HUD_3D code.
5. THE HUD_3D SHALL import the Rune_Palette without editing it.
6. THE HUD_3D SHALL draw each glyph by calling `drawRune(path: string): HTMLCanvasElement` with the `path` of the matching `RUNES` entry.
7. THE HUD_3D SHALL read the glyph size from the width and height of the canvas returned by `drawRune`, and SHALL NOT assume a 64 px canvas.
8. THE HUD_3D SHALL use the canvas returned by `drawRune` as drawn, and SHALL NOT depend on a stroke style or a fill style of the glyph.
9. THE HUD_3D SHALL read each rune colour from `RUNES[i].color`, and SHALL NOT depend on specific colour values.
10. IF HUD_3D needs a note-glow mask that `drawRune` does not provide, THEN THE HUD_3D work SHALL request a new Rune_Palette export as a Needs_List entry (Requirement 24) and SHALL NOT request a change to `drawRune`.
11. WHERE the Rune_Palette exports a note-glow mask, THE HUD_3D SHALL take the Rune_Key note glow from that export or from the canvas returned by `drawRune`.

### Requirement 26: Settings subscription contract

**User Story:** As zenquessence, I want the settings subscription that sendori adds to `src/audio/` written down as a contract, so that HUD_3D and DOM_HUD stay in sync with the Audio_State without update loops.

#### Acceptance Criteria

1. THE Settings_Subscription SHALL be implemented by sendori in `src/audio/` with the signature `onChannelSettingsChange(listener: (change: ChannelSettingsChange) => void): () => void`.
2. THE Settings_Subscription SHALL return an unsubscribe function that removes the listener when called.
3. WHEN a setting of one critter channel changes, THE Settings_Subscription SHALL call each listener with `{ kind: 'channel', type, settings }`, where `type` is the critter type and `settings` are the new settings of that channel.
4. WHEN the master volume changes, THE Settings_Subscription SHALL call each listener with `{ kind: 'master', volume }`.
5. WHEN a reset or a Mixer_Preset_Import has been applied, THE Settings_Subscription SHALL call each listener exactly once, with `{ kind: 'all' }`.
6. WHEN a setter has applied a change, THE Settings_Subscription SHALL call the listeners synchronously, before the setter returns.
7. IF a setter call leaves every value unchanged, THEN THE Settings_Subscription SHALL NOT call the listeners, so the DOM_HUD mixer and HUD_3D cannot start an update loop.
8. THE Settings_Subscription SHALL notify the listeners for every channel setting (preset, volume, mute, solo, octave, pan and reverb send) and for the master volume.
9. IF a listener throws an error, THEN THE Settings_Subscription SHALL catch the error and continue calling the remaining listeners.

## Assumptions and Open Questions

### Assumptions

1. The existing `lighting.ts` key light (x = -6, y = 11, z = 5) is the "upper left" direction of the brief.
2. The Mixer_Preset_Import is a planned feature. Requirement 18 criterion 13 and Requirement 26 criterion 5 apply to it only once it exists.
3. Share copies the current URL including its query string, so a Share link made with the HUD_Query_Parameter opens the same HUD, while the hash content stays `#v1` (Requirement 1 criterion 13). The design phase settles this.
4. Viewports between the Mobile_Viewport and the Desktop_Viewport follow the desktop or the mobile default by a layout breakpoint that the design phase chooses.

### Open Questions

1. **Design reference commit.** The commit of `tombspad-engraved-mixer.html` at `.kiro/specs/three-hud-mixer/tombspad-engraved-mixer.html` is pending from nabotz. Stage 1 stays blocked until it exists (Requirement 23 criterion 14).
2. **Phone device details.** Device details are pending from sendori and any other team member with an Android phone. The least powerful phone becomes the Reference_Phone, and its Device_Record goes into every phone Verification_Record.
3. **Grid Pattern wiring handoff.** sendori takes the Grid Pattern wiring in `toolbar.ts` and `startApp.ts` once nabotz's format and validation module is ready. Those files return to part B after PR #33 through the Ownership_Map_Change, so the wiring needs a handoff entry in the Needs_List (Requirement 24). Confirm who edits which part.
4. **Context loss on the phone.** What actually happens to the WebGL context when TombsPad is backgrounded and reopened on the Reference_Phone? No repro exists yet; Requirement 19 criterion 9 records the result.
