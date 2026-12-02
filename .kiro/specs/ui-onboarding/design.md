# Design Document: UI & Onboarding

## Overview

This feature adds Part B's onboarding and playback surface to the already-wired TombsPad app: a start screen, a play/pause toggle, a tempo control, a scale picker, and a share button, plus two review fixes in the frame loop. The guiding rule is the repo's architecture: pure, testable logic stays in small `src/ui/` modules with no DOM, and the impure glue (DOM, clipboard, history, audio gesture, Three.js frame loop) lives in `startApp`, the toolbar, and the start screen, which are checked in the browser.

Three pure modules carry the logic worth testing:

- `createPausableStep(step)` gates the step function so a paused pad does not advance.
- `normalizeTempo` / `isScaleId` validate tempo and scale inputs.
- `buildShareUrl(baseUrl, state)` composes the share link from the current URL and `encodeState`.

Everything else is wiring. `src/main.ts` is not touched. All of `src/audio/`, `src/render/scene/`, `src/core/model/`, `src/core/share/`, `index.html`, and `package.json` are read-only to this spec.

Code examples are TypeScript (the repo's language, strict mode).

## Architecture

### Module organization

```
src/ui/
  pausableStep.ts      # NEW (B) pure: createPausableStep(step) -> { stepFn, setPaused, isPaused }
  playbackSettings.ts  # NEW (B) pure: normalizeTempo(raw), isScaleId(value)
  shareUrl.ts          # NEW (B) pure: buildShareUrl(baseUrl, state)
  startScreen.ts       # NEW (B) DOM: full-window start overlay
  examplePaintings.ts  # NEW (B, optional) pure: preset States
  toolbar.ts           # EXTEND (B) add play/pause, tempo, scale, share controls
  startApp.ts          # EDIT (B) install pausable step, holds, hashchange reload, setters
  critterTool.ts       # unchanged
  initialState.ts      # unchanged (consumed by the share round-trip property)

tests/ui/
  pausableStep.test.ts          # NEW unit
  pausableStep.prop.test.ts     # NEW property
  playbackSettings.test.ts      # NEW unit
  playbackSettings.prop.test.ts # NEW property
  shareUrl.test.ts              # NEW unit
  shareUrl.prop.test.ts         # NEW property (Property 5, required)
  examplePaintings.test.ts      # NEW unit (optional, with the optional task)
```

### Data flow

`startApp` keeps a local `state: State` mirror of the scheduler's game state, exactly as it does today. Every control change follows the same path the paint/erase/critter edits already use:

1. Build the next `State` (new `tempo`, new `scaleId`, or an unchanged state when paused).
2. Assign it to the mirror.
3. Push it to the scheduler with `setGameState(state)`.

The scheduler reads `tempo` and `scaleId` from its own game state every beat, so no scheduler change is needed for tempo or scale. Pause is handled one level up, in the step wrapper, because the scheduler has no pause API.

## Data Models

This feature introduces no persisted data and does not change the shared model. `State`, `Grid`, `Cell`, `Critter`, `NoteEvent`, `ScaleId`, and `StepFunction` are owned by Part C in `src/core/model/` and consumed read-only. The tempo and scale fields this feature edits already exist on `State`:

```typescript
// From src/core/model/ (Part C), read-only here:
interface State {
  readonly version: number;
  readonly grid: Grid;
  readonly critters: ReadonlyArray<Critter>;
  readonly scaleId: ScaleId;   // 'pentatonic_minor' | 'harmonic_minor' | 'phrygian'
  readonly tempo: number;      // integer, TEMPO_MIN (20) .. TEMPO_MAX (300)
  readonly seed: number;
  readonly nextCritterId: number;
}
```

The only new shapes are the interfaces of the new UI modules, defined in full under Components and Interfaces:

- `PausableStep` — `{ stepFn: StepFunction; setPaused(paused: boolean): void; isPaused(): boolean }` (`pausableStep.ts`).
- `StartScreenOptions` / `StartScreenHandle` — the start screen's input and teardown handle (`startScreen.ts`).
- `ToolbarPlayback` — the playback getters/setters `startApp` passes to `toolbar.connect` (`toolbar.ts`).
- `ExamplePainting` — `{ name: string; state: State }` for the optional presets (`examplePaintings.ts`).

The pure validators return plain values: `normalizeTempo` returns `number | null`, `isScaleId` is a type guard returning `boolean`, and `buildShareUrl` returns a `string`.

## Decisions (already settled; recorded here, not re-opened)

1. **Pause without touching the scheduler.** A pure `createPausableStep(step)` returns `{ stepFn, setPaused, isPaused }`. While paused, `stepFn(s)` returns `{ state: s, notes: [] }` without calling `step`. `startApp` installs `stepFn` through its existing `setStepFn` wrapper. Visual catch: on the pause transition, `startApp` calls `creatures.interpolate(1)` once, and the frame loop holds interpolation at 1 while paused, so critters rest on their current cell instead of sliding.
2. **Tempo and scale go through the state mirror.** Build the next state with the new `tempo` / `scaleId`, then `setGameState`. Validate with pure helpers before building.
3. **Share is a pure URL plus impure side effects.** `buildShareUrl(baseUrl, state)` returns the base URL without its hash plus `'#' + encodeState(state)`. The button writes the hash with `history.replaceState` (which does not fire `hashchange`), copies the URL with `navigator.clipboard.writeText`, and falls back to a selectable text field when the clipboard is unavailable. Status line: "Link copied".
4. **Reopen a link in an open tab.** `startApp` adds `window.addEventListener('hashchange', () => location.reload())`.
5. **Beat-boundary hold.** The frame loop holds interpolation at 1 until `stepsTaken` changes, rather than for a single frame.
6. **Start screen.** A full-window overlay inside Part B's DOM: title, one-line explanation, three steps, Start button. Start calls `startAudio()` inside the click handler, hides the overlay, and moves focus to the toolbar. Enter and Escape both trigger Start; focus starts on the Start button. The toolbar's "click anywhere" audio hint is removed.
7. **Controls placement.** Play/Pause, a tempo control (number input plus −/+ buttons, step 5), and a scale select are added to the existing toolbar, styled the same way.
8. **Optional, last.** Tooltips: `title` plus `aria-label` on each control, no library. Example paintings: two or three hardcoded presets built with `createInitialState` + `withCell`, loaded through the share-link path.

## Components and Interfaces

### 1. Pausable step (`src/ui/pausableStep.ts`, pure)

**Responsibility:** Gate the step function so a paused pad produces no movement and no notes, without changing the scheduler.

**Public API:**
```typescript
import type { State, StepFunction } from '../core/model/index.js';

export interface PausableStep {
  readonly stepFn: StepFunction;
  setPaused(paused: boolean): void;
  isPaused(): boolean;
}

export function createPausableStep(step: StepFunction): PausableStep;
```

**Algorithm:**
```
function createPausableStep(step):
  paused = false
  stepFn = (state) =>
    paused ? { state, notes: [] } : step(state)
  return {
    stepFn,
    setPaused: (next) => { paused = next },
    isPaused: () => paused,
  }
```

Notes: `stepFn` is a closure over the `paused` flag, so the scheduler keeps calling the same function reference while pausing and resuming change behavior. While paused the input `state` is returned unchanged (same reference) with a fresh empty notes array, so the scheduler's game state is left exactly as it was.

### 2. Playback settings validation (`src/ui/playbackSettings.ts`, pure)

**Responsibility:** Turn raw control inputs into a valid tempo or scale, or reject them.

**Public API:**
```typescript
import type { ScaleId } from '../core/model/index.js';

/** Finite input is rounded to the nearest integer and clamped to [TEMPO_MIN, TEMPO_MAX]. Non-finite input returns null (caller keeps the current tempo). */
export function normalizeTempo(raw: number): number | null;

/** True only when value is one of SCALE_IDS. */
export function isScaleId(value: unknown): value is ScaleId;
```

**Algorithm:**
```
function normalizeTempo(raw):
  if not Number.isFinite(raw): return null
  rounded = Math.round(raw)
  return Math.min(TEMPO_MAX, Math.max(TEMPO_MIN, rounded))

function isScaleId(value):
  return typeof value === 'string' and SCALE_IDS includes value
```

`TEMPO_MIN`, `TEMPO_MAX`, and `SCALE_IDS` are imported from `src/core/model/index.js`; the helpers never hardcode the bounds or the list.

### 3. Share URL builder (`src/ui/shareUrl.ts`, pure)

**Responsibility:** Compose a share link from the current page URL and the current State.

**Public API:**
```typescript
import type { State } from '../core/model/index.js';

export function buildShareUrl(baseUrl: string, state: State): string;
```

**Algorithm:**
```
function buildShareUrl(baseUrl, state):
  hashIndex = baseUrl.indexOf('#')
  base = hashIndex === -1 ? baseUrl : baseUrl.slice(0, hashIndex)
  return base + '#' + encodeState(state)   # encodeState throws RangeError on an invalid State
```

The returned hash is `'#' + encodeState(state)`. `resolveInitialState` accepts a hash with or without the leading `'#'` and strips one, so the share link round-trips through the loader (see Property 5).

### 4. Start screen (`src/ui/startScreen.ts`, DOM, browser-checked)

**Responsibility:** Show the full-window onboarding overlay and start audio inside the user's click gesture.

**Public API:**
```typescript
export interface StartScreenOptions {
  /** Runs synchronously inside the Start click/keydown handler, so startAudio() is called inside the user gesture. startApp passes a handler that calls startAudio() and focuses the toolbar. */
  onStart(): void;
}

export interface StartScreenHandle {
  dispose(): void;
}

export function mountStartScreen(container: HTMLElement, options: StartScreenOptions): StartScreenHandle;
```

**Behavior:**
- Builds an overlay element positioned over the whole window, in the toolbar's visual style (reuse the injected `<style>` approach; add the overlay's rules to it).
- Content: title, a one-line explanation, an ordered list of three steps (paint a cell, place a critter, press Start), and a native `<button>` labelled Start.
- Initial focus is set on the Start button after mounting.
- The Start button's `click` handler and a window `keydown` handler for `Enter` and `Escape` all call one internal `start()` routine: call `options.onStart()`, then remove the overlay and its listeners.
- Calling `onStart()` first, inside the handler, keeps `startAudio()` inside the user gesture required by the browser autoplay policy.

### 5. Toolbar extensions (`src/ui/toolbar.ts`, DOM, browser-checked)

The existing toolbar already injects one `<style>`, exposes `connect`, `setMessage`, and `setHint`, and lays out groups of toggle buttons. This feature extends it.

**Extended public API:**
```typescript
export interface ToolbarPlayback {
  isPaused(): boolean;
  setPaused(paused: boolean): void;
  getTempo(): number;
  /** Sends the raw input value to startApp, which validates and updates the state. */
  setTempo(rawValue: number): void;
  getScale(): ScaleId;
  setScale(rawValue: string): void;
  share(): void;
}

export interface Toolbar {
  connect(canvas: ToolbarCanvas, critterTool: CritterToolHandle, playback: ToolbarPlayback): void;
  setMessage(text: string | null): void;
  setHint(text: string | null): void;
  /** Moves focus to the first toolbar control (used by the start screen on dismissal). */
  focusFirstControl(): void;
  /** Re-reads tempo/scale/paused from `playback` and updates the controls' shown values. */
  syncPlayback(): void;
}
```

**New controls (same styling as the existing groups):**
- **Play/Pause:** a single `<button type="button">` toggle with `aria-pressed`. Click calls `playback.setPaused(!playback.isPaused())`, then `syncPlayback()` to re-read and reflect the pressed state and label (Play when paused, Pause when running).
- **Tempo:** a group with a `−` button, a `<input type="number" min="20" max="300" step="5">`, and a `+` button. The `−`/`+` buttons call `playback.setTempo(playback.getTempo() ∓ 5)`; the input's `change` calls `playback.setTempo(input.valueAsNumber)`. After any change, `syncPlayback()` reads `playback.getTempo()` and writes it back into the input, so an out-of-range or non-integer entry snaps to the clamped value.
- **Scale:** a `<select>` whose `<option>` values are the members of `SCALE_IDS` (labels are human-readable). `change` calls `playback.setScale(select.value)` then `syncPlayback()`.
- **Share:** a `<button type="button">` that calls `playback.share()`.

`connect` stores `playback`, builds the new controls, and calls `syncPlayback()` once to show current values. The toolbar reads values back through the getters rather than trusting its own inputs, so the pure validators remain the single source of truth.

### 6. startApp integration (`src/ui/startApp.ts`, browser-checked)

**Pause wiring.** Build the pausable step once and install its `stepFn` through the existing wrapper:
```typescript
const pausable = createPausableStep(step);
let stepsTaken = 0;
setStepFn((s) => {
  stepsTaken += 1;
  const result = pausable.stepFn(s);  // identity + no notes while paused
  state = result.state;
  creatures.interpolate(1);
  creatures.update(state);
  for (const note of result.notes) creatures.triggerNoteEffect(note);
  return result;
});
```

**Playback object passed to the toolbar.** `startApp` builds the `ToolbarPlayback` that validates and applies changes:
```typescript
let paused = false;
const playback: ToolbarPlayback = {
  isPaused: () => paused,
  setPaused: (next) => {
    paused = next;
    pausable.setPaused(next);
    if (next) creatures.interpolate(1); // snap to the current target once, decision 1
  },
  getTempo: () => state.tempo,
  setTempo: (rawValue) => {
    const tempo = normalizeTempo(rawValue);
    if (tempo === null) return;          // keep current tempo
    state = { ...state, tempo };
    setGameState(state);
  },
  getScale: () => state.scaleId,
  setScale: (rawValue) => {
    if (!isScaleId(rawValue)) return;    // keep current scale
    state = { ...state, scaleId: rawValue };
    setGameState(state);
  },
  share: () => {
    const url = buildShareUrl(window.location.href, state);
    const hash = url.slice(url.indexOf('#'));
    history.replaceState(null, '', hash); // does not fire hashchange
    copyShareUrl(url, toolbar);           // clipboard with a selectable-field fallback
  },
};
toolbar.connect(canvas, critterTool, playback);
```

**Frame loop: combined pause hold and beat-boundary hold (decisions 1 and 5).**
```typescript
let holding = false;
let lastPhase = 0;
let lastSeenSteps = stepsTaken;
const frame = (now: number): void => {
  const dt = lastFrame === null ? 0 : (now - lastFrame) / 1000;
  lastFrame = now;
  const phase = getBeatPhase();
  if (stepsTaken !== lastSeenSteps) holding = false;   // a new step ran: release the hold
  else if (phase < lastPhase) holding = true;          // phase wrapped before the step: hold
  lastPhase = phase;
  lastSeenSteps = stepsTaken;
  creatures.interpolate(paused || holding ? 1 : phase);
  creatures.updateParticles(Math.min(dt, MAX_FRAME_DT));
  bloom.render();
  requestAnimationFrame(frame);
};
```

**Start screen and hint.** `startApp` mounts the start screen and stops showing the old audio hint:
```typescript
mountStartScreen(container, {
  onStart: () => {
    void startAudio();          // inside the user gesture
    toolbar.focusFirstControl();
  },
});
window.addEventListener('hashchange', () => location.reload()); // decision 4
```
The line `toolbar.setHint(AUDIO_HINT)` and its one-shot `pointerdown` listener are removed; the start screen is now the prompt that starts sound.

**Clipboard helper (impure, inside startApp or a small local function):**
```
function copyShareUrl(url, toolbar):
  if navigator.clipboard?.writeText exists:
    navigator.clipboard.writeText(url)
      .then(() => toolbar.setMessage('Link copied'))
      .catch(() => showSelectableField(url))   // fallback
  else:
    showSelectableField(url)
```
`showSelectableField` reveals a read-only text input containing the URL with its text selected, so the user can copy manually.

### 7. Example paintings (`src/ui/examplePaintings.ts`, pure, optional)

**Public API:**
```typescript
import type { State } from '../core/model/index.js';

export interface ExamplePainting {
  readonly name: string;
  readonly state: State; // 16x16, built with createInitialState + withCell
}

export function getExamplePaintings(): ReadonlyArray<ExamplePainting>;
```

Each preset is built from `createInitialState()` and repeated `withCell(...)` edits plus a few placed critters, so every preset is a valid 16x16 State by construction. `startApp` loads a chosen preset through the same routine that applies `resolveInitialState`'s result at load (set the mirror, `canvas.restoreState`, `setGameState`, `creatures.update`), which is "the same path as a share link". A small preset picker (a group of buttons) is added to the toolbar under the optional task.

## Needs From Other Parts

None. This feature only reads already-published APIs: the Scheduler (`setStepFn`, `setGameState`, `getBeatPhase`), `startAudio`, the Step_Function, `encodeState`, `resolveInitialState`, and the model constants (`SCALE_IDS`, `TEMPO_MIN`, `TEMPO_MAX`, `DEFAULT_TEMPO`). No other part has to change, and `src/main.ts` stays as it is.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — a formal statement about what the system should do. Properties bridge the human-readable specification and machine-verifiable tests.*

The three pure modules carry all the property-testable logic. The DOM controls, the start screen, the clipboard/history side effects, the `hashchange` reload, and the frame-loop holds are verified in the browser (see Testing Strategy). The share round-trip (Property 5) uses the shared fast-check arbitraries, which produce 16x16 States with `stateArb({ width: 16, height: 16 })`.

### Property 1: Paused step is the identity with no notes

*For any* State `s`, the `stepFn` returned by `createPausableStep(step)` while paused returns `{ state: s, notes: [] }` and never invokes the wrapped `step`.

**Validates: Requirements 2.2**

### Property 2: Running step passes through to the wrapped step

*For any* State `s`, the `stepFn` returned by `createPausableStep(step)` while not paused returns a result deep-equal to `step(s)`.

**Validates: Requirements 2.3**

### Property 3: Tempo normalization stays an integer within bounds

*For any* finite number `r`, `normalizeTempo(r)` returns an integer in the range `[TEMPO_MIN, TEMPO_MAX]` equal to `r` rounded then clamped, and `normalizeTempo` is idempotent on its own output; *for any* non-finite number, `normalizeTempo` returns `null`.

**Validates: Requirements 3.2, 3.3**

### Property 4: Scale validation matches SCALE_IDS membership

*For any* value `v`, `isScaleId(v)` is true exactly when `v` is a member of `SCALE_IDS`.

**Validates: Requirements 4.2, 4.3**

### Property 5: Share link round-trips to an equal state

*For any* valid 16x16 State `s` and any base URL, applying `resolveInitialState` to the hash of `buildShareUrl(baseUrl, s)` returns a result whose `source` is `'link'` and whose `state` deep-equals `s`.

**Validates: Requirements 8.1, 5.2**

## Error Handling

- **Invalid tempo input:** `normalizeTempo` returns `null` for non-finite values (`NaN`, `Infinity`, an empty number input read as `NaN`); `startApp` leaves the tempo unchanged. Out-of-range finite values are clamped, not rejected, so the control always lands on a legal tempo.
- **Invalid scale input:** `isScaleId` rejects any value outside `SCALE_IDS`; `startApp` leaves the scale unchanged. The `<select>` only offers valid options, so this guards against a stray programmatic value.
- **Clipboard unavailable or denied:** `navigator.clipboard` may be missing (insecure context) or its promise may reject (permission). Both paths fall back to a selectable read-only text field showing the URL; no exception reaches the user.
- **Share of an invalid State:** `encodeState` throws a `RangeError` on an invalid State. The state mirror is always valid by construction (built from `createInitialState` and validated edits), so this is not expected; if it ever threw, the share action would fail without writing the hash. No special handling is added for an impossible case.
- **Start screen double-start:** the `start()` routine removes its own listeners and the overlay on first use, so Enter, Escape, and a click cannot start audio more than once.

## Testing Strategy

**Dual approach.** Pure modules get unit tests (specific examples, edge cases) and property tests (universal properties, 100+ iterations with fast-check). DOM and frame-loop code is verified by a manual browser pass in the final checkpoint, because Vitest runs in Node with no DOM, Web Audio, or WebGL.

**Property tests** (`tests/ui/*.prop.test.ts`), each tagged `Feature: ui-onboarding, Property N: ...` and run with `{ numRuns: 100 }` minimum:
- Property 1 and 2 in `pausableStep.prop.test.ts`, using `stateArb()` and a spy `step`.
- Property 3 in `playbackSettings.prop.test.ts`, using `fc.double({ noNaN: false })` and a separate non-finite generator.
- Property 4 in `playbackSettings.prop.test.ts`, using `fc.string()` mixed with `fc.constantFrom(...SCALE_IDS)`.
- Property 5 in `shareUrl.prop.test.ts`, using `stateArb({ width: 16, height: 16 })` from `tests/core/model/arbitraries.ts` and an arbitrary base URL. The shared arbitraries already produce 16x16 States, so no new generator is needed.

**Unit tests** (`tests/ui/*.test.ts`):
- `pausableStep.test.ts`: pause then resume toggling, notes cleared while paused, `isPaused` reflects `setPaused`.
- `playbackSettings.test.ts`: `normalizeTempo` on 20, 300, 119.6, 10, 500, `NaN`, `Infinity`, `-Infinity`; `isScaleId` on each member and on non-members.
- `shareUrl.test.ts`: `buildShareUrl` on a base URL with no hash, with an existing hash, and with a query string; the result is `base + '#' + encodeState(state)`.
- `examplePaintings.test.ts` (optional task): each preset is a valid 16x16 State (`isValidState`) with the expected painted cells and critters.

**Browser checks** (final checkpoint, not Vitest): start screen (title, three steps, Start by click, Enter, and Escape; focus starts on Start and moves to the toolbar; no leftover audio hint); play/pause stops and resumes the beat with no backward slide; tempo `−`/`+` and the input change the beat speed and snap out-of-range entries; scale select changes the sound; Share writes the hash, copies the link, shows "Link copied", and falls back to a selectable field when the clipboard is blocked; pasting a different share link into the address bar reloads to that creation; keyboard focus is visible and `aria-pressed` tracks pause.

**Gate for every task.** Each task must leave `tsc` (via `npm run build`'s type check or `tsc --noEmit`), `npm run lint`, and `npm test` green.

## Implementation Notes

- Keep `src/main.ts` unchanged; its first-pointerdown `startAudio()` is a harmless no-op after the Start button runs.
- Add the overlay and new-control CSS to the toolbar's existing injected `<style>` block rather than a new stylesheet, matching decision 7.
- All new controls are native `<button>`, `<input>`, and `<select>` elements with `aria-pressed` on the toggle and `title` + `aria-label` once tooltips land (optional task).
- No new dependencies. fast-check and Vitest are already in `devDependencies`.
