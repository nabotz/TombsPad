# Requirements Document

## Introduction

This spec covers the onboarding and playback controls that turn the wired-up TombsPad prototype into something a first-time visitor can use without being told how. It adds a start screen, a play/pause toggle, a tempo control, a scale picker, and a share button, plus two team-lead review fixes (reload on a changed share link, a smoother beat-boundary hold). Tooltips and ready-to-play example paintings are optional and come last.

The feature freeze is tomorrow, so the scope is small and buildable in one evening. The heavy lifting (the data model, the step function, the audio engine, the scheduler, the canvas, the share encoder, and the critter rendering) already exists and is read-only to this spec. The job here is to add Part B's UI surface in `src/ui/` and to wire it into `startApp`.

**Ownership:** this spec is owned by B (`zenquessence`). Its tasks only touch `.kiro/specs/ui-onboarding/`, `src/ui/`, and `tests/ui/`. Everything in `src/audio/`, `src/render/scene/`, `src/core/model/`, `src/core/share/`, `index.html`, and `package.json` is read-only. `src/main.ts` stays unchanged; its first-pointerdown `startAudio()` call is harmless once the start screen exists.

**Testing boundary:** pure logic (the pausable step, tempo and scale validation, and the share URL builder) lives in its own `src/ui/` modules with unit and property tests in `tests/ui/`, run in Vitest's Node environment. DOM code (the overlay and the new toolbar controls) is checked in the browser, not in Vitest.

## Glossary

- **App_Wiring**: The `startApp(container)` function in `src/ui/startApp.ts` (Part B) that wires the canvas, scheduler, renderer, toolbar, and onboarding together and keeps the local `State` mirror.
- **State**: One full creation (grid, critters, scale, tempo, seed, version), defined in `src/core/model/` (Part C). Read-only here.
- **Step_Function**: The pure `step(state) → { state, notes }` from `src/core/model/` (Part C) that the scheduler runs once per beat.
- **Scheduler**: The audio-clock step loop in `src/audio/scheduler.ts` (Part A). Reads `tempo` and `scaleId` from its own game state each beat. Exposes `setStepFn`, `setGameState`, and `getBeatPhase`. Has no pause API. Read-only here.
- **startAudio**: `startAudio(): Promise<void>` in `src/audio/AudioEngine.ts` (Part A). Creates or resumes the AudioContext and must run inside a user gesture. Read-only here.
- **Start_Screen**: A full-window overlay (Part B DOM) shown at load that explains the toy and starts audio when the user presses Start.
- **Playback_Controls**: The play/pause toggle button in the toolbar (Part B).
- **Pausable_Step**: The pure `createPausableStep(step)` wrapper (Part B) that gates the Step_Function so that, while paused, it returns the input state with no notes.
- **Tempo_Control**: The number input and decrement/increment buttons in the toolbar that set the tempo (Part B).
- **Tempo_Validator**: The pure helper (Part B) that turns a raw tempo input into a valid tempo or rejects it.
- **Scale_Selector**: The select element in the toolbar that sets the scale (Part B).
- **Scale_Validator**: The pure helper (Part B) that accepts a scale value only when it is a member of SCALE_IDS.
- **Share_Button**: The Share button in the toolbar (Part B) that writes the share hash, copies the link, and reports feedback.
- **Share_Url_Builder**: The pure `buildShareUrl(baseUrl, state)` helper (Part B) that returns the base URL without its hash, followed by `'#'` and `encodeState(state)`.
- **encodeState**: `encodeState(state): string` from `src/core/share/` (Part C). Throws a RangeError on an invalid State. Read-only here.
- **resolveInitialState**: `resolveInitialState(hash)` in `src/ui/initialState.ts` (Part B). Decodes a hash into the starting State; returns `source: 'link'` when a valid 16x16 link was used, otherwise `source: 'new'`.
- **SCALE_IDS**: The readonly list of valid scale identifiers exported from `src/core/model/`: `pentatonic_minor`, `harmonic_minor`, `phrygian`.
- **TEMPO_MIN / TEMPO_MAX / DEFAULT_TEMPO**: Integer tempo bounds from `src/core/model/`: 20, 300, 120.
- **Beat_Phase**: The 0.0-to-1.0 progress through the current beat from the Scheduler's `getBeatPhase()`.
- **Steps_Taken**: A counter in App_Wiring that increments each time the installed step wrapper runs, used to tell whether the current beat's step has run.
- **Tooltips** (optional): `title` plus `aria-label` text on each toolbar control.
- **Example_Paintings** (optional): Two or three hardcoded preset States built in code and loaded through the share-link path.

## Requirements

### Requirement 1: Start Screen

**User Story:** As a first-time visitor, I want a start screen that explains the toy and begins sound when I am ready, so that I know what to do and audio starts inside a user gesture.

#### Acceptance Criteria

1. WHEN App_Wiring runs, THE Start_Screen SHALL display a full-window overlay containing the title, a one-line explanation, three steps (paint a cell, place a critter, press Start), and a Start button.
2. WHILE the Start_Screen is displayed, THE Start_Screen SHALL place initial keyboard focus on the Start button.
3. WHEN the Start button is activated, THE Start_Screen SHALL call startAudio within the same click handler.
4. WHEN the Start button is activated, THE Start_Screen SHALL hide the overlay and move keyboard focus to the toolbar.
5. WHILE the Start_Screen is displayed, WHEN the user presses the Enter key, THE Start_Screen SHALL perform the same action as activating the Start button.
6. WHILE the Start_Screen is displayed, WHEN the user presses the Escape key, THE Start_Screen SHALL perform the same action as activating the Start button.
7. WHEN App_Wiring runs, THE App_Wiring SHALL present the Start_Screen as the prompt that starts sound in place of the toolbar "click anywhere to start sound" hint.

### Requirement 2: Play and Pause

**User Story:** As a user, I want to pause and resume the beat, so that I can edit the grid without critters moving and resume when I am ready.

#### Acceptance Criteria

1. THE Playback_Controls SHALL present a play/pause toggle button in the toolbar.
2. WHILE playback is paused, WHEN the Scheduler requests a step, THE Pausable_Step SHALL return the input state unchanged with an empty note list, without calling the Step_Function.
3. WHILE playback is not paused, WHEN the Scheduler requests a step, THE Pausable_Step SHALL return the result of the Step_Function applied to the input state.
4. WHEN the user activates the play/pause toggle, THE Playback_Controls SHALL invert the paused flag and set the button's `aria-pressed` attribute to match.
5. WHEN playback becomes paused, THE App_Wiring SHALL hold creature interpolation at 1 once so critters rest on their current cell.
6. WHILE playback is paused, THE App_Wiring SHALL hold creature interpolation at 1 on every frame.

### Requirement 3: Tempo Control

**User Story:** As a user, I want to change the tempo, so that my pattern plays faster or slower.

#### Acceptance Criteria

1. THE Tempo_Control SHALL present a number input together with a decrement button and an increment button that change the tempo by 5 beats per minute.
2. WHEN the user submits a tempo value that is a finite number, THE Tempo_Validator SHALL round the value to the nearest integer and clamp it to the range TEMPO_MIN (20) to TEMPO_MAX (300).
3. IF the user submits a tempo value that is not a finite number, THEN THE Tempo_Validator SHALL reject the value and leave the tempo of the State unchanged.
4. WHEN the Tempo_Validator produces a valid tempo, THE App_Wiring SHALL build the next State with that tempo and push it to the Scheduler with setGameState.
5. WHEN the tempo of the State changes, THE Tempo_Control SHALL display the resulting tempo value.

### Requirement 4: Scale Choice

**User Story:** As a user, I want to pick the musical scale, so that my painting sounds the way I want while staying in key.

#### Acceptance Criteria

1. THE Scale_Selector SHALL present a select element whose options are the members of SCALE_IDS.
2. WHEN the user chooses a scale value that is a member of SCALE_IDS, THE Scale_Validator SHALL accept the value.
3. IF the user chooses a scale value that is not a member of SCALE_IDS, THEN THE Scale_Validator SHALL reject the value and leave the scaleId of the State unchanged.
4. WHEN the Scale_Validator accepts a scale value, THE App_Wiring SHALL build the next State with that scaleId and push it to the Scheduler with setGameState.
5. WHEN the scaleId of the State changes, THE Scale_Selector SHALL display the selected scale.

### Requirement 5: Share

**User Story:** As a user, I want a share button that copies a link to my exact creation, so that I can send it to someone and they see the same painting and critters.

#### Acceptance Criteria

1. THE Share_Button SHALL present a Share button in the toolbar.
2. WHEN the Share button is activated, THE Share_Url_Builder SHALL return the current page URL without its hash, followed by `'#'` and the result of encodeState applied to the current State.
3. WHEN the Share button is activated, THE Share_Button SHALL write the hash part of the built URL to the address bar with history.replaceState.
4. WHEN the Share button is activated AND the clipboard API is available, THE Share_Button SHALL copy the built URL with navigator.clipboard.writeText.
5. IF the clipboard API is unavailable, THEN THE Share_Button SHALL display a selectable text field containing the built URL.
6. WHEN the built URL is copied to the clipboard, THE Share_Button SHALL show the text "Link copied" in the toolbar status line.

### Requirement 6: Reopen a Shared Link in an Open Tab

**User Story:** As a user who already has TombsPad open, I want pasting a share link into the address bar to load that creation, so that reviewing a friend's link does not need a manual refresh.

#### Acceptance Criteria

1. WHEN the URL hash changes, THE App_Wiring SHALL reload the page so the new share link is read through resolveInitialState.

### Requirement 7: Beat-Boundary Interpolation Hold

**User Story:** As a user watching the critters, I want each critter to arrive at its target cell and wait there until the next step, so that it never slides backward for a frame at the start of a beat.

#### Acceptance Criteria

1. WHEN the Beat_Phase in a frame is less than the Beat_Phase in the previous frame AND Steps_Taken has not changed since the previous frame, THE App_Wiring SHALL hold creature interpolation at 1.
2. WHILE App_Wiring is holding at a beat boundary, WHEN Steps_Taken changes, THE App_Wiring SHALL resume creature interpolation at the current Beat_Phase.
3. WHILE neither the beat-boundary hold nor the pause hold applies, THE App_Wiring SHALL set creature interpolation to the current Beat_Phase.

### Requirement 8: Share Round-Trip Testing Support

**User Story:** As a developer, I want a property test proving that a built share URL reopens to the same creation, so that the share button and the initial-state loader stay in agreement.

#### Acceptance Criteria

1. FOR ALL valid 16x16 States, applying resolveInitialState to the hash of the URL built by Share_Url_Builder for that State SHALL return a result whose State equals the input State and whose source is `link`.

### Requirement 9: Accessibility of Controls

**User Story:** As a keyboard or screen-reader user, I want the controls to be real, labelled, and focusable, so that I can operate TombsPad without a mouse.

#### Acceptance Criteria

1. THE Playback_Controls, Tempo_Control, Scale_Selector, and Share_Button SHALL be built from native button, input, and select elements.
2. THE play/pause toggle SHALL set its `aria-pressed` attribute to reflect whether playback is paused.
3. WHEN a toolbar control receives keyboard focus, THE toolbar SHALL show a visible focus outline on that control.
4. THE Start button SHALL be a native button element that is reachable and operable by keyboard.

### Requirement 10: Control Tooltips (Optional)

**User Story:** As a user, I want a short label on each control when I hover or use a screen reader, so that I can tell the controls apart.

#### Acceptance Criteria

1. WHERE tooltips are enabled, THE Tooltips feature SHALL set a `title` attribute and an `aria-label` attribute with matching text on each toolbar control, using no external library.

### Requirement 11: Example Paintings (Optional)

**User Story:** As a new user, I want ready-to-play example paintings, so that I can hear what TombsPad does before making my own.

#### Acceptance Criteria

1. WHERE example paintings are enabled, THE Example_Paintings feature SHALL provide two or three preset States built in code with createInitialState and withCell-style pure helpers inside `src/ui/`.
2. WHERE example paintings are enabled, WHEN the user selects a preset, THE Example_Paintings feature SHALL load that preset through the same path used for a share link.

---

## Dependency Notes

- **Read-only inputs from other parts:** The Scheduler (`setStepFn`, `setGameState`, `getBeatPhase`), startAudio, the Step_Function, encodeState, and the shared model constants (SCALE_IDS, TEMPO_MIN, TEMPO_MAX, DEFAULT_TEMPO) are consumed as they are. This spec does not change any of those files.
- **No new dependencies:** All UI is plain DOM in the existing toolbar style; no packages are added.
- **main.ts stays shared and unchanged:** The first-pointerdown `startAudio()` in `src/main.ts` remains. It is a harmless no-op once the Start button has already started audio.
