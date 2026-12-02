# Requirements Document

## Introduction

This spec covers the visual polish for the TombsPad demo video. It ships as five small pull requests, merged in this order:

1. **PR 1, Note glow:** when a critter lands on a painted cell, that cell and the critter light up and bloom in the cell's colour, then fade. Nothing glows while idle, including the yellow and white cells that glow all the time today.
2. **PR 2, Lighting:** a cool moonlight plus a warm key light, so the ghost reads white-ish and the pumpkin reads orange instead of brown.
3. **PR 3a, Ghost and pumpkin for a top-down camera:** both models redesigned so their silhouette and features read from above, plus facing the direction of travel and a small hop on the beat.
4. **PR 3b, Bat and spider for a top-down camera:** the same for the other two models, with glowing eyes and a lighter rim so they stand out from the background.
5. **PR 4, Board decoration (optional):** a frame, ground, tombstones and fog around the board.

**Ownership:** this spec is owned by B (`zenquessence`). Its tasks only touch `src/render/effects/`, `src/render/creatures/`, `src/ui/startApp.ts`, `tests/render/effects/`, `tests/render/creatures/`, and this spec folder (which falls under the shared `.kiro/specs/` entry). Everything else is read-only, in particular `src/render/scene/Canvas.ts` and `src/audio/` (A), `src/core/` (A, B, C), `src/main.ts`, `index.html`, and `package.json`.

**Team lead's conditions (binding):**

- Visual polish lands after the UI PR #22 (start screen, play/pause, tempo, scale, Share). The merge deadline is **Friday 10:00 WIB**. After that the look is frozen for the demo video.
- Visual only: `State`, `step()`, and the share-link format stay unchanged.
- The grid cells are meshes in `src/render/scene/Canvas.ts` (sendori, Part A). Painting and raycasting depend on them, so any change to the cells themselves goes through sendori. Decoration around the board and overlays belong in `src/render/effects/`, because Canvas only raycasts its own cell meshes (`raycaster.intersectObjects(meshGrid)`). The cells use `MeshBasicMaterial`, so B's lights do not affect them.
- Small PRs (creature models separate from the board) so each one can be reverted alone.
- Three.js procedural geometry only, no outside assets. If an outside asset (model, texture, font) is ever used, its PR lists the source and licence and is reviewed by the `compliance-reviewer` agent.
- Performance: the frame rate stays smooth on an ordinary laptop, especially with bloom. Canvas renders at `setPixelRatio(min(dpr, 2))`.

**Testing boundary:** pure helpers get unit tests and property tests. Three.js render objects get Node-runnable tests in `tests/render/` (Three.js objects only, no WebGL renderer, DOM, or Web Audio), like the existing bloom, lighting, and model tests. The look on screen and the frame rate are checked in the browser at each PR's checkpoint.

**Checkpoint 2 retune (PR 1):** in the browser the first note glow was too strong. It glared and looked like a camera flash, where the user wanted a warm, soft glow. These requirements now describe the retuned version. The flash tops its cell up to a fixed on-screen luminance (Flash_Target 1.25) instead of adding a 1.5 glow on top of the cell. Every glow fades in over 0.06 s before it decays, and flash and pulse both last 0.45 s. The flash is a soft radial spot 1.3 cells wide instead of a full-cell square. The pulse peaks at 1.15, the particles at 1.2, and bloom is gentler (strength 0.5, radius 0.3). The design's "Checkpoint 2 retune" section has the measured numbers.

## Glossary

- **Bloom_Pass**: `setupBloom` in `src/render/effects/bloom.ts` (B): the chain RenderPass, UnrealBloomPass, OutputPass, configured by `DEFAULT_BLOOM`.
- **Linear_Luminance**: `0.2126 R + 0.7152 G + 0.0722 B` of a linear-RGB colour. UnrealBloomPass's high-pass filter uses these weights.
- **Bloom_Weight**: `smoothstep(threshold, threshold + 0.01, L)` for a pixel of Linear_Luminance `L`: the share of that pixel UnrealBloomPass sends to its blur.
- **Note_Palette**: The eight sRGB colours for ColorIndex 0 to 7 (0xff6b00, 0x8b00ff, 0x00ff41, 0xff0040, 0xffff00, 0x00cfff, 0xff69b4, 0xffffff), mirrored from `COLOR_PALETTE` in Canvas.ts (A).
- **Note_Color_Index**: An integer from 0 to 7 (`COLOR_COUNT - 1`).
- **Unpainted_Color**: The colour of an unpainted cell, 0x1a0a2e.
- **Flash_Target**: `FLASH_TARGET` in `noteGlow.ts`, 1.25: the Linear_Luminance of the centre of a flashed cell (the cell plus the flash) at the Glow_Envelope peak.
- **Pulse_Target**: `PULSE_TARGET` in `noteGlow.ts`, 1.15: the Linear_Luminance of a pulsing critter's emissive colour at the Glow_Envelope peak.
- **Particle_Target**: `PARTICLE_TARGET` in `noteGlow.ts`, 1.2: the Linear_Luminance of a note particle's colour when it spawns.
- **Glow_Attack**: `GLOW_ATTACK` in `noteGlow.ts`, 0.06 s: the fade-in time of the Glow_Envelope.
- **Glow_Color_Helper**: `noteGlowColor(colorIndex, targetLuminance)` in `src/render/effects/noteGlow.ts` (B). The target has no default.
- **Glow_Color**: The result of the Glow_Color_Helper for a note's colorIndex at a given target.
- **Cell_Flash_Color_Helper**: `cellFlashColor(colorIndex, targetLuminance)` in `noteGlow.ts` (B): the additive part that brings a cell painted with that colour to targetLuminance.
- **Flash_Color**: The result of the Cell_Flash_Color_Helper for a note's colorIndex at the Flash_Target.
- **Glow_Envelope**: `glowEnvelope(age, lifetime, attack = Glow_Attack)` in `noteGlow.ts`, with attack clamped to `[0, lifetime]`: `smoothstep(0, attack, age)` for `0 < age < attack`; `(1 - u)²` with `u = (age - attack) / (lifetime - attack)` for `attack <= age < lifetime`; 0 at or after `lifetime`; 0 at `age <= 0` when attack is above 0. With attack 0 it is `(1 - age / lifetime)²`, 1 at `age <= 0`. It is 0 for a non-finite argument or a lifetime of 0 or less.
- **Note_Flash**: The cell flash layer `createNoteFlash(scene, gridSize)` in `src/render/effects/noteFlash.ts` (B).
- **Flash_Falloff_Map**: The 65 x 65 `THREE.DataTexture` the Note_Flash builds in code (no image file), with linear data (`NoColorSpace`) and linear filtering. Its RGB is `(1 - smoothstep(0, 1, r))²`, where r is the texel centre's distance from the quad centre, normalised so the middle of a quad edge is 1. Its alpha is 1. The centre texel is 1.0 and the edge texels are 0.
- **Critter_Pulse**: The emissive pulse on a critter model, run by the Creature_Renderer.
- **Creature_Renderer**: `CreatureRenderer` in `src/render/creatures/CreatureRenderer.ts` (B).
- **Creature_Model**: One of the four procedural models (ghost, pumpkin, bat, spider) in `src/render/creatures/models/` (B).
- **Particle_System**: `ParticleSystem` in `src/render/creatures/particles.ts` (B).
- **App_Wiring**: `startApp` in `src/ui/startApp.ts` (B), which installs the step wrapper and runs the frame loop.
- **NoteEvent**: `{ critterId, critterType, x, y, colorIndex }` from `src/core/model/` (C). Read-only here.
- **Lighting_Rig**: `setupLighting` and `DEFAULT_LIGHTING` in `src/render/effects/lighting.ts` (B).
- **Lit_Estimate**: `estimateLitColor(material, lights, normal)` in `src/render/effects/luminance.ts` (B): Lambert diffuse (every light divided by PI) plus emissive in linear RGB for a given surface normal, which is required. The Lit_Estimate upper bound is `estimateLitUpperBound(material, lights)` in the same file: the bound over all normals, with each light at its most favourable normal.
- **Idle_Limit**: 0.9, the highest Linear_Luminance a Lit_Estimate may reach. The 10% headroom below the bloom threshold covers the specular term the estimate leaves out.
- **Idle_Scene**: The app paused for at least 0.5 s (the longest effect lifetime), with all eight colours painted and at least one critter of each type placed.
- **White_Ish**: An sRGB colour whose largest channel is at most 1.25 times its smallest channel and whose Linear_Luminance is at least 0.35.
- **Contrast_Ratio**: The WCAG 2.1 ratio `(L1 + 0.05) / (L2 + 0.05)` of two relative luminances, lighter over darker.
- **Heading_Helper**: `directionToAngle(direction)` in `src/render/creatures/facing.ts` (B).
- **Hop_Height**: `hopHeight(beatProgress)` in `src/render/creatures/facing.ts` (B).
- **Board_Decor**: `createBoardDecor(scene, gridSize)` in `src/render/effects/boardDecor.ts` (B, optional).
- **Cell_Meshes**: The 256 `MeshBasicMaterial` meshes Canvas.ts (A) creates, one per cell. They are the only objects Canvas raycasts.
- **Frame_Rate_Check**: The browser measurement defined in the design's Testing Strategy: 20 critters on painted cells, 120 BPM, bloom on, 10 seconds, compared with main before the PR.

## Requirements

### Requirement 1: Bloom Only Above 1.0 (PR 1)

**User Story:** As a viewer, I want only the short note flashes to bloom, so that the board stays crisp and free of grey haze while nothing plays.

#### Acceptance Criteria

1. THE Bloom_Pass SHALL use a `DEFAULT_BLOOM` threshold of 1.0.
2. THE Bloom_Pass SHALL use a `DEFAULT_BLOOM` radius of 0.3 (retuned at the PR 1 checkpoint 2 from the original 0.15 to 0.20 band, which gave a tight, harsh halo).
3. THE Bloom_Pass SHALL use a `DEFAULT_BLOOM` strength that is finite, greater than 0, and equal to the value recorded at the PR 1 checkpoint, 0.5.
4. THE Bloom_Pass SHALL keep the pass order RenderPass, UnrealBloomPass, OutputPass and the existing option validation.

### Requirement 2: Nothing Static Blooms (PR 1, guards PR 2 to PR 4)

**User Story:** As a viewer, I want an idle board to show no glow at all, so that the glow always means a note just played.

#### Acceptance Criteria

1. THE Note_Palette colours and the Unpainted_Color SHALL each have a Linear_Luminance less than or equal to 1.0, so that each Bloom_Weight at threshold 1.0 is 0.
2. THE Creature_Models SHALL use materials whose Lit_Estimate upper bound under the default Lighting_Rig, at the peak of the beat animation (beatProgress 1), has a Linear_Luminance below the Idle_Limit.
3. WHILE the scene is an Idle_Scene, THE app SHALL show no bloom halo around any cell, critter, or decoration.

### Requirement 3: Note Glow Colour (PR 1)

**User Story:** As a developer, I want pure functions that turn a palette colour into an HDR glow colour, so that the flash, the critter pulse, and the particles glow in the same hue and every cell colour flashes equally bright.

#### Acceptance Criteria

1. WHEN the Glow_Color_Helper receives a Note_Color_Index and a finite targetLuminance greater than 0, THE Glow_Color_Helper SHALL return the linear RGB of that Note_Palette colour multiplied by one positive factor.
2. WHEN the Glow_Color_Helper receives a Note_Color_Index and a finite targetLuminance greater than 0, THE Glow_Color_Helper SHALL return a colour whose Linear_Luminance equals targetLuminance within a relative error of 1e-9.
3. WHEN the Cell_Flash_Color_Helper receives a Note_Color_Index and a finite targetLuminance greater than that Note_Palette colour's Linear_Luminance, THE Cell_Flash_Color_Helper SHALL return the linear RGB of that Note_Palette colour multiplied by one positive factor, such that the Note_Palette colour plus the result has a Linear_Luminance equal to targetLuminance within a relative error of 1e-9.
4. IF the Glow_Color_Helper or the Cell_Flash_Color_Helper receives a colorIndex that is not a Note_Color_Index, or a targetLuminance that is not a finite number greater than 0, THEN that helper SHALL throw a RangeError.
5. IF the Cell_Flash_Color_Helper receives a Note_Color_Index and a finite targetLuminance greater than 0 and at most that Note_Palette colour's Linear_Luminance, THEN THE Cell_Flash_Color_Helper SHALL return black.

### Requirement 4: Cell Flash (PR 1)

**User Story:** As a viewer, I want the cell a critter just played to flash in its colour and fade, so that I can see which cell made the sound.

#### Acceptance Criteria

1. WHEN the App_Wiring receives a NoteEvent from a step, THE Note_Flash SHALL start a flash on cell (x, y) in the Flash_Color of the note's colorIndex.
2. THE Note_Flash SHALL draw each flash as a 1.3 x 1.3 world-unit quad centred on its cell (world x = x - width / 2 + 0.5, world z = y - height / 2 + 0.5) at world y = 0.005, textured with the Flash_Falloff_Map, so that the light sits in the cell centre and spills only faintly past the cell edges.
3. WHILE a flash is active, THE Note_Flash SHALL set the flash's instance colour to the Flash_Color multiplied by the Glow_Envelope of the flash age over a lifetime of 0.45 s, so that the added colour is that instance colour times the Flash_Falloff_Map.
4. WHEN a flash age reaches 0.45 s, THE Note_Flash SHALL set the flash colour to black and free its slot.
5. THE Note_Flash SHALL take time only from the dt argument of `update(dt)`.
6. IF `update` receives a dt that is not a finite number greater than 0, THEN THE Note_Flash SHALL leave every flash unchanged.
7. WHEN a flash is triggered while all 64 (`MAX_CRITTERS`) slots are active, THE Note_Flash SHALL reuse the slot of the oldest flash.
8. IF a note has a colorIndex that is not a Note_Color_Index or a cell outside the grid, THEN THE Note_Flash SHALL ignore the note.
9. THE Note_Flash SHALL draw all flashes with one InstancedMesh that uses additive blending with depth writes turned off.
10. WHILE no flash is active, THE Note_Flash SHALL keep its mesh invisible.
11. WHEN a ray is cast against the Note_Flash mesh, THE Note_Flash SHALL report no intersection.
12. WHEN `dispose` is called, THE Note_Flash SHALL remove its mesh from the scene and dispose its geometry, material, and Flash_Falloff_Map.
13. WHEN `trigger`, `update`, or `dispose` is called after `dispose`, THE Note_Flash SHALL do nothing.

### Requirement 5: Critter Pulse (PR 1)

**User Story:** As a viewer, I want the critter that played a note to light up in the note's colour, so that I can see which critter played it.

#### Acceptance Criteria

1. WHEN `triggerNoteEffect(note)` runs and a model exists for `note.critterId`, THE Critter_Pulse SHALL start a pulse at age 0 toward the note's Glow_Color at the Pulse_Target, and SHALL set every MeshStandardMaterial in that model to the blend of criterion 2 at age 0, with an emissiveIntensity of 1. Because the Glow_Envelope is 0 at age 0, that blend is the material's base emissive.
2. WHILE a pulse is active, THE Critter_Pulse SHALL set each material's emissive colour to the blend from its base emissive (base colour times base intensity) to the Glow_Color at the Pulse_Target, weighted by the Glow_Envelope of the pulse age over a lifetime of 0.45 s, with an emissiveIntensity of 1.
3. WHEN a pulse age reaches 0.45 s, THE Critter_Pulse SHALL restore each material's base emissive colour and base emissiveIntensity.
4. THE Creature_Renderer SHALL record each material's base emissive colour and base emissiveIntensity once, when it creates the critter's model.
5. WHEN a pulse is triggered for a critter that is already pulsing, THE Critter_Pulse SHALL restart the pulse at age 0 with the new Glow_Color.
6. WHEN `update(state)` removes a critter, THE Creature_Renderer SHALL discard that critter's pulse together with its model.
7. IF no model exists for `note.critterId`, THEN THE Critter_Pulse SHALL skip the pulse.
8. THE Creature_Renderer SHALL advance particles and pulses in one per-frame method, `updateEffects(dt)`, which replaces `updateParticles(dt)`.
9. IF `updateEffects` receives a dt that is not a finite number greater than 0, THEN THE Creature_Renderer SHALL leave particles and pulses unchanged.

### Requirement 6: Glowing Particles (PR 1)

**User Story:** As a viewer, I want the note particles to glow in the note's colour, so that they match the flash under the new threshold.

#### Acceptance Criteria

1. WHEN a particle burst is triggered, THE Particle_System SHALL colour the burst with the Glow_Color of the note's colorIndex at the Particle_Target.
2. IF a particle burst is triggered with a colorIndex that is not a Note_Color_Index, THEN THE Particle_System SHALL spawn no particles.

### Requirement 7: Wiring (PR 1)

**User Story:** As a developer, I want the flash and the pulse driven by the same step wrapper and frame loop as the particles, so that there is still one clock.

#### Acceptance Criteria

1. WHEN the step wrapper receives the notes of a step, THE App_Wiring SHALL call `flash.trigger(note)` for each note, next to `creatures.triggerNoteEffect(note)`.
2. WHEN a frame runs, THE App_Wiring SHALL call `creatures.updateEffects(dt)` and `flash.update(dt)` with the same clamped dt, after `creatures.interpolate`.
3. WHILE playback is paused, THE App_Wiring SHALL keep running the per-frame updates, so that active flashes, pulses, and particles finish fading.

### Requirement 8: Moonlight Lighting (PR 2)

**User Story:** As a viewer, I want the ghost to look white and the pumpkin to look orange under a moonlit mood, so that the creatures stop looking brown.

#### Acceptance Criteria

1. THE Lighting_Rig SHALL light the creatures with a cool sky light (a HemisphereLight) and a warm directional key light.
2. THE Lighting_Rig SHALL give the ghost body a Lit_Estimate, for a normal facing the camera, that is White_Ish.
3. THE Lighting_Rig SHALL give the pumpkin body a Lit_Estimate, for a normal facing the camera, whose sRGB hue is from 15 to 45 degrees.
4. THE Lighting_Rig SHALL give the ghost body and the pumpkin body each a Lit_Estimate, for a normal facing the camera, with a Contrast_Ratio of at least 3:1 against the background 0x0d0d1a.
5. THE Lighting_Rig SHALL keep the Lit_Estimate upper bound of every Creature_Model material below the Idle_Limit.
6. THE Lighting_Rig SHALL validate every option before it adds a light to the scene.
7. WHEN the LightingSetup is disposed, THE Lighting_Rig SHALL remove and dispose every light it added.

### Requirement 9: Heading and Hop (PR 3a)

**User Story:** As a viewer, I want each critter to face where it walks and hop on the beat, so that movement reads clearly from above.

#### Acceptance Criteria

1. THE Heading_Helper SHALL map each Direction to the rotation.y angle that turns the model's forward axis (+z) onto that Direction's grid step on the XZ plane (up to -z, down to +z, left to -x, right to +x).
2. WHEN `update(state)` sets a critter's target, THE Creature_Renderer SHALL set that critter model's rotation.y to the Heading_Helper angle of the critter's direction.
3. WHILE interpolating, THE Creature_Renderer SHALL raise each critter model by the Hop_Height of the beatProgress.
4. THE Hop_Height SHALL be 0 at beatProgress 0 and 1, from 0 to the hop amplitude of 0.08 for beatProgress between 0 and 1, and 0 for any input that is not a finite number in [0, 1].
5. THE Creature_Models SHALL animate only their child objects, leaving the group's position and rotation to the Creature_Renderer.

### Requirement 10: Top-Down Creature Models (PR 3a and PR 3b)

**User Story:** As a viewer looking straight down at the board, I want each creature to be recognisable by its outline and features, so that a pumpkin no longer looks like a plain ball and a bat no longer looks like a dark bar.

#### Acceptance Criteria

1. THE ghost model SHALL show from above a rounded blob body with a wavy tail behind it (toward the model's -z).
2. THE pumpkin model SHALL show from above a ribbed disc body, a green stem, and carved eyes and mouth on its top face.
3. THE bat model SHALL show from above spread wings that flap over animation time.
4. THE spider model SHALL show from above eight legs that twitch over animation time.
5. THE Creature_Models SHALL each have two eyes on the top side with a faint emissive glow whose Lit_Estimate upper bound stays below the Idle_Limit.
6. THE bat model and the spider model SHALL each have a lighter rim whose emissive colour alone has a Contrast_Ratio of at least 3:1 against the background 0x0d0d1a.
7. THE Creature_Models SHALL stay within 0.85 world units on X and on Z, and at or above y = 0, in every animated frame.
8. THE Creature_Models SHALL keep `userData.animate(time, beatProgress)` with two parameters.

### Requirement 11: Board Decoration (PR 4, Optional)

**User Story:** As a viewer, I want the board set in a small graveyard, so that the scene feels finished in the demo video.

#### Acceptance Criteria

1. WHERE board decoration is enabled, THE Board_Decor SHALL draw a frame around the board, a ground plane beneath it, and tombstones and fog in the margin outside the board.
2. WHERE board decoration is enabled, THE Board_Decor SHALL place every item at a fixed position derived only from the grid size.
3. WHERE board decoration is enabled, WHEN Canvas reports a resize through `onResize`, THE Board_Decor SHALL show the margin items that lie inside the refitted camera frustum and hide the others.
4. WHERE board decoration is enabled, THE Board_Decor SHALL keep every item that reaches y = 0 or higher outside the board rectangle on the XZ plane.
5. WHERE board decoration is enabled, WHEN a ray is cast against any Board_Decor object, THE Board_Decor SHALL report no intersection.
6. WHERE board decoration is enabled, THE Board_Decor SHALL use materials whose Lit_Estimate upper bound stays below the Idle_Limit.
7. WHERE board decoration is enabled, WHEN `dispose` is called, THE Board_Decor SHALL remove its objects from the scene and dispose their geometries and materials.

### Requirement 12: Scope and Delivery

**User Story:** As the team lead, I want the polish limited to visuals and split into small PRs on a fixed schedule, so that the demo build stays safe.

#### Acceptance Criteria

1. THE visual-polish PRs SHALL leave `State`, `step()`, and the share-link format unchanged.
2. THE visual-polish PRs SHALL change only `src/render/effects/`, `src/render/creatures/`, `src/ui/startApp.ts`, `tests/render/effects/`, `tests/render/creatures/`, and `.kiro/specs/visual-polish/`.
3. THE visual-polish PRs SHALL leave the Cell_Meshes in Canvas.ts unchanged, and any needed change to a cell SHALL go to sendori as a written proposal.
4. THE visual-polish work SHALL ship as five PRs, in the order PR 1, PR 2, PR 3a, PR 3b, PR 4, each on its own branch.
5. THE visual-polish PRs SHALL start after the UI PR #22 has merged.
6. THE visual-polish PRs SHALL be merged by Friday 10:00 WIB to appear in the demo video.
7. THE Creature_Models and the Board_Decor SHALL be built from Three.js procedural geometry only.
8. IF a PR uses an outside asset (model, texture, or font), THEN THE PR SHALL list the asset's source and licence and SHALL be reviewed by the `compliance-reviewer` agent.
9. WHEN any single visual-polish PR is reverted, THE remaining code SHALL pass the type check, `npm run lint`, and `npm test`.

### Requirement 13: Frame Rate

**User Story:** As a viewer of the demo video, I want the animation to stay smooth with bloom on, so that the video does not stutter.

#### Acceptance Criteria

1. WHILE 20 critters walk painted cells at 120 BPM with bloom on, THE app SHALL keep an average frame rate over 10 seconds of at least 90% of the Frame_Rate_Check result on main before the PR, and of at least 30 fps.
2. THE Note_Flash SHALL add at most one draw call per frame.

---

## Dependency Notes

- **Read-only inputs:** `NoteEvent`, `MAX_CRITTERS` (64), `COLOR_COUNT` (8), and `Direction` from `src/core/model/` (C); `canvas.getSceneHandles()` and `canvas.onResize` from Canvas.ts (A); the scheduler's `setStepFn` and `getBeatPhase` (A). None of these change.
- **No new dependencies:** everything uses the installed `three` (0.187), Vitest, and fast-check.
- **Palette mirror:** Canvas.ts keeps `COLOR_PALETTE` private, so B mirrors it in `noteGlow.ts`. That replaces the mirror in `particles.ts`, leaving one copy instead of two.
