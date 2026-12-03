# Design Document: UI Polish

## Overview

This feature replaces the look and structure of the TombsPad HUD while keeping the owner's 3D stage intact. The guiding idea is a **tight, Hades-style HUD made of Inscryption-style materials**: compact and high contrast, with strong type hierarchy, minimal chrome, corner anchoring, few but decisive controls, icon-forward with text where it matters (Hades), rendered as dark worn stone, candlelight, and physical tactile objects (Inscryption).

The work is split so Part B can start before the owner's branch is ready:

- **1A PREP** adds new, dependency-injected `src/ui/` modules that compile on `main`: the port types, a design-token module, an inline-SVG icon set, the popover placement maths, a generic popover primitive, a settings popover, a slim mixer panel, and a copy table. None of them import `src/audio/` or the owner's HUD files; they take plain getters and callbacks (the ports in `ports.ts`). Because PREP only adds files, rebasing onto the owner's rebased branch later is trivial.
- **1B INTEGRATION** rebases onto the owner's rebased branch and rewires the owner's HUD files to the PREP modules: restyle `spookyHudStyles.ts`, restructure `toolbar.ts`, swap the mixer cards for the slim panel, simplify the start overlay, collapse status to one toast, rewrite copy, and apply the typography rule, keeping every merged behaviour.
- **Round 2** (outline only) scales the critters up and gives them a note-colour glow, after the Round 1 screenshot.

The feature is visual and structural only. It does not change `State`, `step()`, or the share format, and it does not touch `src/render/scene/` (Canvas.ts included), `src/audio/`, `src/core/`, `index.html`, `src/main.ts`, `package.json`, or `.kiro/steering/`.

Code examples are TypeScript (the repo's language, strict mode). The signatures below are copied from the PREP files as of checkpoint 3; the files are the source of truth.

## Budgets and their justification

All budgets are evaluated at the screenshot's **1024×549** viewport.

| Budget | Value | Why |
| --- | --- | --- |
| Stage height share, mixer collapsed (R3.1) | ≥ 70% | At 549 px that leaves ≤ ~165 px for chrome. A slim top cluster (~44 px) plus a slim bottom dock (~64 px) is ~108 px (~20%), so 70% is comfortably reachable and still a large jump from the experiment, where the always-shown mixer plus dock eat roughly 40% of the height. |
| Always-visible controls, collapsed (R3.2) | ≤ 16 | The decisive set is Play (1), Share (1), Settings (1), Paint/Erase/Critter/Undo (4), eight rune swatches (8), Mixer toggle (1) = 16. The eight swatches are the painting palette and cannot be hidden, so 16 is the tight floor, down from ~22+ on the experiment. |
| Mixer height share, expanded (R5.4) | ≤ 42% | Four compact one-line rows at ~38 px plus a header and padding fit in ~230 px (~42% of 549). With every row's disclosure open the rows are taller than that, so task 5.1 caps `.tp-mix-panel` at `max-height: 42vh` with `overflow-y: auto` (see Decisions). |
| Text-on-stone contrast (R1.4) | ≥ 4.5:1 | WCAG 2.x AA for normal-size text. |
| Distinct button styles (R1.3) | ≤ 3 | Three tiers: primary (Play), standard (dock tools, Share, Settings, mixer controls), and swatch (rune chips). Hades-style minimal chrome. |
| Elevation levels (R1.2) | ≤ 2 | One resting level for docked chrome, one raised level for the popover and the expanded mixer. Keeps the "19 gradients, 25 box-shadows" audit finding from returning. |

## Architecture

### Module organization

```
src/ui/
  # 1A PREP — new files only, compile on main, no audio/owner imports
  ports.ts               # NEW (B) types: SettingsPort, MixerChannel, InstrumentOption,
                         #   MixerChannelSettings, MixerPort
  designTokens.ts        # NEW (B) pure: stone neutrals, candle accent, 8 note colours, text on
                         #   note fills, spacing, type scale and roles, radii, 2 elevations,
                         #   motion, contrast maths, cssVariables()
  icons.ts               # NEW (B) ICON_PATHS (pure data) + icon() (builds an SVGSVGElement)
  popoverLayout.ts       # NEW (B) pure: placement and clamp maths for the popover
  popover.ts             # NEW (B) pure decision helpers + DOM shell: the popover primitive
  settingsPopover.ts     # NEW (B) pure helpers + DOM: Tempo −/+, Scale, Volume, 3D view
  mixerPanel.ts          # NEW (B) pure helpers + DOM: four compact Channel_Rows
  copy.ts                # NEW (B) pure: the nested, frozen COPY table and string helpers

  # 1B INTEGRATION — edits to the owner's rebased files
  spookyHudStyles.ts     # EDIT (B) one material language; cut gradients/shadows; tokens
  toolbar.ts             # EDIT (B) top-left cluster, top-right cluster, slim dock, settings control
  dawMixer.ts            # REPLACE use with mixerPanel.ts (remove the card mixer)
  startOverlay.ts        # EDIT (B) simplify
  startApp.ts            # EDIT (B) wire ports, one toast, remove duplicate status
  critterPopover.ts      # EDIT (B) restyle to the shared popover/material (optional within 1B)

tests/ui/                          # Vitest, environment 'node', no DOM
  designTokens.prop.test.ts        # property: P1 contrast, P2 accent membership, contrastRatio range
  popoverLayout.prop.test.ts       # property: P3 clamping, margin floor, non-finite fallback
  copy.prop.test.ts                # property: P4 well-formed copy, COPY deeply frozen
  icons.test.ts                    # unit: ICON_PATHS covers every IconName, coordinates in 0..24
  settingsPopover.helpers.test.ts  # unit: stepTempo, shouldCommitTempo, masterPercent, no-DOM import
  mixerPanel.helpers.test.ts       # unit: groupInstruments, level maths, octave, channelState, noteTint
  # Optional, not written yet: designTokens.test.ts (1.3), copy.test.ts (1.8),
  # popoverLayout.test.ts (1.11), settingsPopover.test.ts (2.3), mixerPanel.test.ts (2.5).
  # 2.3 and 2.5 build DOM and need a DOM test environment (see Testing Strategy).
```

Owner files not touched: `src/render/scene/**` (Canvas.ts, spookyStage.ts, graveyardGround.ts, runePalette.ts, slateGrain.ts), `src/audio/**`, `index.html`, `src/main.ts`.

### Dependency injection (compiles on main)

The PREP components never import the audio engine or the owner's files. They receive everything through the ports in `ports.ts`. The only other imports are read-only shared model types and constants from `src/core/model/` (`ScaleId`, `CritterType`, `ColorIndex`, `Direction`, `SCALE_IDS`, `TEMPO_MIN`, `TEMPO_MAX`, `COLOR_COUNT`, `MAX_CRITTERS`).

```typescript
import type { CritterType, ScaleId } from '../core/model/types.js';

/** What the Settings_Popover needs. Supplied by startApp during 1B. */
export interface SettingsPort {
  getTempo(): number;                 // BPM
  setTempo(rawValue: number): void;   // startApp keeps the tempo when normalizeTempo returns null
  getScale(): ScaleId;
  setScale(rawValue: string): void;   // startApp ignores it unless isScaleId accepts it
  getMaster(): number;                // 0..1
  setMaster(value: number): void;
  getTilt(): boolean;                 // true = 3D tilted camera, false = 2D top-down
  setTilt(on: boolean): void;
}

/** One mixer channel, named by critter. */
export interface MixerChannel {
  readonly id: CritterType;
  readonly name: string;              // human name from the Copy_Table, e.g. "Ghost"
  readonly noteColor: string;         // glyph tint; one of the eight Note_Colors
}

/** The owner's InstrumentCategory and InstrumentEngineKind values (src/audio/presets.ts). */
export type InstrumentGroup =
  'synth' | 'bass' | 'lead' | 'arpeggio' | 'harmony' | 'percussion' | 'effects';
export type InstrumentKind = 'synth' | 'sample' | 'kit';

/** One entry of the instrument select. The same list applies to every channel. */
export interface InstrumentOption {
  readonly id: string;                // preset id, passed to setInstrument
  readonly label: string;             // the catalog's own name (fallback label)
  readonly group: InstrumentGroup;
  readonly kind: InstrumentKind;      // 'kit' plays one sample per rune and ignores octave
}

/** A snapshot of one channel; field names match ChannelSettings in src/audio/presets.ts. */
export interface MixerChannelSettings {
  readonly presetId: string;
  readonly volume: number;            // 0..1
  readonly muted: boolean;
  readonly solo: boolean;
  readonly octave: number;            // integer −2..2
  readonly reverbSend: number;        // 0..1
}

/** What the Mixer_Panel needs. Supplied by startApp during 1B. */
export interface MixerPort {
  channels(): ReadonlyArray<MixerChannel>;          // the four channels, in display order
  instruments(): ReadonlyArray<InstrumentOption>;   // fixed for the app's lifetime
  getChannel(id: CritterType): MixerChannelSettings;
  setInstrument(id: CritterType, presetId: string): void; // also resets octave and reverbSend
  setLevel(id: CritterType, volume: number): void;
  setMuted(id: CritterType, muted: boolean): void;
  setSolo(id: CritterType, solo: boolean): void;
  setOctave(id: CritterType, octave: number): void;
  setReverb(id: CritterType, reverbSend: number): void;
  audition(id: CritterType): void;                  // fire and forget
}
```

Notes on the shape:

- **One channel getter.** `MixerPort.getChannel(id)` returns the whole `MixerChannelSettings` snapshot instead of one getter per field, so startApp can pass the owner's `getChannelSettings` straight through and tsc checks the field match in 1B.
- **No scale list on SettingsPort.** The Scale select is built from `SCALE_IDS` (a read-only model constant) with names from the Copy_Table. The port only reads and writes the current scale.
- **Pull, not subscribe.** After every setter the component re-reads through the getters, because the setter may clamp or reject the value (`normalizeTempo`, `isScaleId`, the engine's clamps) or change other fields (`setChannelPreset` resets octave and reverb; a solo silences the others). After an outside change (loading an example, the critter inspector) startApp calls `SettingsPopoverHandle.syncFromPort()` or `MixerPanelHandle.refresh()`. The owner's engine and Canvas emit no change events, so a `subscribe()` would add nothing.

The full wiring table (each port method to the owner API it maps to in task 6) is the header comment of `ports.ts`. Kept out of the ports on purpose: `setChannelPan` (no control on either branch), `getKitColorLabel` (the rune swatch hints stay in `toolbar.ts`), and the card mixer's `onInspectChannel` title button.

## Data Models

This feature introduces no persisted data and does not change the shared model. `State`, `Grid`, `Cell`, `Critter`, `NoteEvent`, `ScaleId`, and the step function are owned by Part C in `src/core/model/` and are consumed read-only; `ColorIndex` and the rune palette are Part A's. The HUD only reads already-published shapes and never serialises anything new, so the share format is untouched (Requirements 12.2, 12.3).

The only new shapes are UI-local and defined in full under Components and Interfaces:

- **Design tokens** (`designTokens.ts`): `NOTE_COLORS`, `STONE`, `CANDLE`, `SPACE`, `RADIUS`, `TYPE`, `ELEVATION` (two levels), `MOTION`, `ON_NOTE_COLORS`, `TextPair`, `TEXT_ON_STONE`, and `ACCENTS`.
- **Ports** (`ports.ts`): `SettingsPort`, `MixerChannel`, `InstrumentGroup`, `InstrumentKind`, `InstrumentOption`, `MixerChannelSettings`, and `MixerPort`.
- **Copy** (`copy.ts`): `COPY`, its type `CopyTable` (`typeof COPY`), and `CopyNode`.
- **Component handles**: `PopoverHandle`, `SettingsPopoverHandle`, and `MixerPanelHandle`.
- **Layout shapes** (`popoverLayout.ts`): `Rect` and `PopoverLayout`.

None of these cross the wire or persist; they exist only while the HUD is mounted.

## Components and Interfaces

### 1. Design tokens (`src/ui/designTokens.ts`, pure)

**Responsibility:** the single source of colour, spacing, type, radius, elevation, and motion values, so the stylesheet and the components share one material language. Every token is deeply frozen.

```typescript
/** The eight rune/note colours, in palette order (mirrors COLOR_PALETTE in Canvas.ts, Part A). */
export const NOTE_COLORS = [
  '#ff6b00', '#8b00ff', '#00ff41', '#ff0040',
  '#ffff00', '#00cfff', '#ff69b4', '#ffffff',
] as const;

/** Cool, desaturated stone (hue ~245-250°), next to the stage background #13131a. */
export const STONE = {
  ink: '#0c0c11',       // never a surface: dark text on bright note fills, shadow tint
  bg: '#1a1922',        // panel base: dock bed, corner clusters, start card
  face: '#23222c',      // resting control face
  faceRaise: '#2e2d39', // raised face: popover, expanded mixer, hovered or pressed control
  edge: '#3d3c48',      // hairline chisel edge
  highlight: '#53515f', // 1px top inner highlight
  text: '#ecebf2',      // primary text
  textMuted: '#b3b1c0', // secondary text
  textLabel: '#9c9aab', // micro-labels
} as const;

/** The orange note mixed 45% toward white: focus outlines, the beat, the BPM value. */
export const CANDLE = '#ffae73';

export const SPACE = [0, 4, 8, 12, 16, 24, 32] as const;  // px, 4px grid
export const RADIUS = { sm: 2, md: 3, lg: 4 } as const;   // px; chiselled, not pill-shaped

export const TYPE = {
  display: "'Cinzel', 'Trajan Pro', Georgia, 'Times New Roman', serif", // brand + titles only
  ui: "'Source Sans 3', 'Source Sans Pro', system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
  size: { xs: 11, sm: 13, md: 15, lg: 18, xl: 24 },
  weight: { regular: 400, semibold: 600 },
  lineHeight: { tight: 1, snug: 1.15, body: 1.35 },
  tracking: { none: '0', brand: '0.04em', title: '0.08em', label: '0.12em' },
  role: { brand, title, label, control, body, value }, // resolved styles per kind of HUD text
} as const;

/** The only two elevation levels (R1.2). Never animate these (R10.1). */
export const ELEVATION = {
  resting: 'inset 0 1px 0 #53515f, 0 2px 4px #0c0c1199',
  raised: 'inset 0 1px 0 #53515f, 0 8px 24px #0c0c11b3',
} as const;

export const MOTION = {
  fast: 120,  // press, hover, swatch light-up; popover.ts asks 5.1 to use it for the popover
  base: 180,  // open/close per the designTokens.ts comment; also PULSE_MS for the mixer glyph
  easing: 'cubic-bezier(0.2, 0, 0, 1)',
  reducedMotionQuery: '(prefers-reduced-motion: reduce)',
} as const;

/** Text colour on each note-coloured fill, by palette index: ink, except light text on purple. */
export const ON_NOTE_COLORS: readonly string[];
export function onNoteColor(index: ColorIndex): string; // RangeError outside 0..7

export interface TextPair { readonly role: string; readonly fg: string; readonly bg: string; }
/** Each text tone (text, textMuted, textLabel, CANDLE) on each surface (bg, face, faceRaise),
 *  plus ON_NOTE_COLORS[i] on NOTE_COLORS[i]: 20 pairs. */
export const TEXT_ON_STONE: ReadonlyArray<TextPair>;

/** Accent tokens the HUD may use: NOTE_COLORS then CANDLE (R2.2). */
export const ACCENTS: ReadonlyArray<string>;

export function relativeLuminance(hex: string): number;           // WCAG 2.x, in [0, 1]
export function contrastRatio(fgHex: string, bgHex: string): number; // in [1, 21], symmetric
export function cssVariables(): string;                           // CSS custom properties
```

`contrastRatio` is standard relative-luminance maths (sRGB linearisation then `(L1 + 0.05) / (L2 + 0.05)`) and accepts `#rgb` or `#rrggbb` (RangeError otherwise). The `STONE`, `CANDLE`, and `ON_NOTE_COLORS` values are chosen so every pair in `TEXT_ON_STONE` clears 4.5:1 (Property 1); red with ink text is the tightest pair.

`cssVariables()` returns one declaration per line with no selector, so the stylesheet wraps it in its own rule (for example `:root { … }`). The names are:

- `--tp-stone-ink`, `--tp-stone-bg`, `--tp-stone-face`, `--tp-stone-face-raise`, `--tp-stone-edge`, `--tp-stone-highlight`, `--tp-stone-text`, `--tp-stone-text-muted`, `--tp-stone-text-label`
- `--tp-candle`, `--tp-note-0` … `--tp-note-7`, `--tp-on-note-0` … `--tp-on-note-7`
- `--tp-space-0` … `--tp-space-6`, `--tp-radius-sm`, `--tp-radius-md`, `--tp-radius-lg`
- `--tp-font-display`, `--tp-font-ui`, `--tp-size-xs` … `--tp-size-xl`, `--tp-weight-regular`, `--tp-weight-semibold`, `--tp-leading-tight`, `--tp-leading-snug`, `--tp-leading-body`, `--tp-tracking-none`, `--tp-tracking-brand`, `--tp-tracking-title`, `--tp-tracking-label`
- `--tp-elevation-resting`, `--tp-elevation-raised`, `--tp-motion-fast`, `--tp-motion-base`, `--tp-ease`

The mixer also writes one per-row custom property inline, `--tp-note` (see the mixer panel).

### 2. Icon set (`src/ui/icons.ts`)

**Responsibility:** build inline SVG icons in code so the HUD is icon-forward with no image assets. The path data is original, drawn for TombsPad, with no third-party licence.

```typescript
export type IconName =
  | 'play' | 'pause' | 'share' | 'undo' | 'brush' | 'eraser' | 'paw'
  | 'settings' | 'mixer' | 'close' | 'chevron'
  | 'ghost' | 'pumpkin' | 'bat' | 'spider';

export interface IconOptions {
  readonly size?: number;      // CSS px, default 24
  readonly className?: string; // e.g. to rotate the chevron from CSS
}

/** One <path>: stroked outline (the default look) or a small solid detail. */
export interface IconPart { readonly d: string; readonly solid: boolean; }

/** Path data per icon, absolute commands on a 24-unit grid. Pure data, testable in Node. */
export const ICON_PATHS: Readonly<Record<IconName, ReadonlyArray<IconPart>>>;

/** A fresh <svg>: viewBox 0 0 24 24, stroke currentColor (1.75, round caps and joins),
 *  solids filled with currentColor, aria-hidden="true", focusable="false". */
export function icon(name: IconName, options?: IconOptions): SVGSVGElement;
```

Icons inherit the control's note colour or stone text colour and are ignored by assistive tech; the native control carries the label. `icon()` returns a new node per call and throws a RangeError for an unknown name or a non-positive size.

### 3. Popover layout (`src/ui/popoverLayout.ts`, pure)

**Responsibility:** the placement maths that keeps a popover inside the viewport. Field names match `computeAnchoredPopoverLayout` in the owner's `worldAnchor.ts`.

```typescript
export interface Rect { readonly x: number; readonly y: number; readonly width: number; readonly height: number; }
export interface PopoverLayout {
  readonly left: number;                  // never below the margin
  readonly top: number;                   // never below the margin
  readonly placement: 'above' | 'below';
  readonly overflow: boolean;             // did not fit on an axis, or non-finite input
}
export const DEFAULT_POPOVER_MARGIN = 12; // px to every viewport edge
export const POPOVER_GAP = 8;             // px between anchor and popover

export function computePopoverLayout(
  anchor: Rect,
  size: { width: number; height: number },
  viewport: { width: number; height: number },
  margin = DEFAULT_POPOVER_MARGIN,
): PopoverLayout;
```

Vertical: below the anchor when it fits there; otherwise above, unless there is even less room above, in which case it stays below. Horizontal: centred on the anchor. Both axes are then clamped to `[margin, viewport − size − margin]`. An axis where the popover cannot fit is pinned to `margin` and `overflow` is set; the caller then caps the popover at `viewport − 2·margin` and lets it scroll. A negative margin or size counts as 0. Non-finite input never throws: the result is `(margin, margin)`, `below`, `overflow: true`, with `DEFAULT_POPOVER_MARGIN` when the margin itself is not finite.

### 4. Popover primitive (`src/ui/popover.ts`)

**Responsibility:** a generic accessible, non-modal popover anchored to an opener button: open/close, Escape, outside press, focus handling, and viewport clamping via `computePopoverLayout`. The top of the file is pure decision helpers that Node tests can call: `isOutside`, `isEscapeKey`, `tabLeavesPanel`, `shouldRestoreFocus`, `overflowCaps`, and `dialogName`. The bottom, `createPopover()`, is a thin DOM shell. Importing the module touches no DOM.

```typescript
export interface PopoverOptions {
  readonly anchor: HTMLElement;   // gets aria-haspopup, aria-controls, aria-expanded; click toggles
  readonly content: HTMLElement;  // caller-built body
  readonly onClose?: () => void;  // runs once after every close, dispose() while open included
  readonly labelledBy?: string;   // id that names the dialog; default: named after the anchor
  readonly container?: HTMLElement; // where the panel is mounted; default document.body
  readonly margin?: number;       // default DEFAULT_POPOVER_MARGIN
}
export interface PopoverHandle {
  open(): void;          // no-op when open or disposed
  close(): void;         // returns focus to the anchor; no-op when closed
  toggle(): void;
  isOpen(): boolean;
  reposition(): void;    // re-measure and re-place now; no-op when closed
  readonly element: HTMLElement; // the role="dialog" panel
  dispose(): void;       // close, remove the panel, listeners and anchor attributes; idempotent
}
export type PopoverCloseReason = 'api' | 'toggle' | 'escape' | 'outside' | 'focus-out' | 'dispose';
export function createPopover(options: PopoverOptions): PopoverHandle;
```

Behaviour:

- **Mount and anchor.** `createPopover` mounts a hidden `<div role="dialog" tabindex="-1" class="tp-popover">` on `container` right away, so `aria-controls` always points at an element in the document. The primitive owns the anchor's click listener, which toggles; callers must not add their own.
- **Open.** Unhides the panel, measures it, places it, sets `data-state="open"` and `aria-expanded="true"`, and moves focus to the first tabbable element inside (or the panel). When the layout reports `overflow`, the panel is capped with `overflowCaps` and `overflow: auto`, then placed again.
- **While open** (one AbortController, aborted on close): document `keydown` (Escape closes; Tab handling below), document `pointerdown` in the capture phase (a press outside both the panel and the anchor closes), `focusin` (focus moving outside both closes), and window `resize` and `scroll` (re-place, coalesced to one pass per animation frame; scrolling inside the panel does not move it).
- **Focus return** (`shouldRestoreFocus`): Escape, toggle, and `close()` return focus to the anchor (R4.4). An outside press or focus leaving does not, because the user already put focus elsewhere. `dispose()` returns it only when focus was inside the panel.
- **Tab is not trapped.** Tab past the last tabbable element, or Shift+Tab before the first, closes the popover and lets the browser move focus. See Decisions for the Tab order this gives with the panel on `body`.
- **Styling hooks:** `.tp-popover`; `data-state="open" | "closed"` (open commits the closed style before switching, so an opacity/transform transition runs on open; close is instant via `hidden`); `data-motion="reduced" | "full"` from `MOTION.reducedMotionQuery`; `data-placement="above" | "below"`. The only inline styles are `position: fixed`, `box-sizing: border-box`, `left`/`top`, and the overflow cap.

### 5. Settings popover (`src/ui/settingsPopover.ts`)

**Responsibility:** the one popover that holds Tempo, Scale, Volume, and the 3D view toggle, built on the popover primitive and a `SettingsPort`. Pure helpers at the top: `TEMPO_STEP` (5), `stepTempo`, `shouldCommitTempo`, and `masterPercent`. Importing the module touches no DOM.

```typescript
export const TEMPO_STEP = 5;
/** current + delta, clamped to [TEMPO_MIN, TEMPO_MAX], not snapped (116 + 5 = 121). NaN stays NaN. */
export function stepTempo(current: number, delta: number): number;
/** False when the input's text already shows the stored tempo (Enter then change commits once). */
export function shouldCommitTempo(inputText: string, storedTempo: number): boolean;
/** 0..1 volume as a whole percent in 0..100; clamped; non-finite reads as 0. */
export function masterPercent(volume: number): number;

export interface SettingsPopoverHandle {
  readonly anchorButton: HTMLButtonElement; // the single settings control; the caller places it
  syncFromPort(): void;                      // re-read every value, update controls and summary
  dispose(): void;                           // close, remove panel, anchor and listeners; idempotent
}
export function createSettingsPopover(port: SettingsPort, labels?: CopyTable): SettingsPopoverHandle;
```

Content and behaviour:

- **Anchor:** a `<button>` with the `settings` icon and a live summary, `settingsSummary(tempo, scaleId)` from `copy.ts` (e.g. "116 · Harmonic minor"). Its accessible name is `aria-label="Settings"`; `aria-expanded` is managed by the primitive.
- **Tempo:** `−` and `+` buttons (visible text `COPY.settings.slowerGlyph` / `fasterGlyph`, names "Slower" / "Faster") that call `port.setTempo(stepTempo(port.getTempo(), ±TEMPO_STEP))`; a number input (`min` TEMPO_MIN, `max` TEMPO_MAX, `step` 5, `aria-valuetext` from `tempoValueText`) that commits on `change` and on Enter, never per keystroke; and a visible `BPM` unit that is `aria-hidden`.
- **Scale:** a native `<select>` built from `SCALE_IDS` with names from `COPY.settings.scales`.
- **Volume:** an `<input type="range">` 0..1, step 0.01, with a readout and `aria-valuetext` from `percentValueText(masterPercent(v))` (e.g. "75%").
- **3D view:** a `<button>` toggle with `aria-pressed`.
- After every setter the component calls `syncFromPort()`, so startApp's validation decides what is shown and a rejected entry snaps back. `syncFromPort()` also calls `popover.reposition()`, because the summary can change the anchor's width.
- Closing the popover commits a typed tempo (see Decisions). `dispose()` does not.

### 6. Mixer panel (`src/ui/mixerPanel.ts`)

**Responsibility:** the slim replacement for the four tombstone cards. Collapsed by default; four compact rows; octave, reverb, and audition behind a per-row disclosure. Pure helpers at the top: `groupInstruments` (with `INSTRUMENT_GROUP_ORDER`), `levelPercent`, `levelFromPercent`, `octaveOptions`, `octaveValue` (with `OCTAVE_MIN`/`OCTAVE_MAX` = −2/2), `channelState`, and `noteTint`. Importing the module touches no DOM.

```typescript
export interface MixerPanelHandle {
  readonly toggleButton: HTMLButtonElement; // the dock's Mixer toggle (aria-expanded, aria-controls)
  readonly element: HTMLElement;            // the panel region; the caller mounts both
  isExpanded(): boolean;
  setExpanded(expanded: boolean): void;      // updates aria-expanded; no-op when already there
  refresh(): void;                           // re-read every row from the port
  pulse(id: MixerChannel['id']): void;       // light the glyph for PULSE_MS (= MOTION.base)
  dispose(): void;                           // clear timers, listeners, remove panel and toggle
}
export function createMixerPanel(port: MixerPort, labels?: CopyTable): MixerPanelHandle;
```

Each Channel_Row's first line is: a critter glyph tinted through `--tp-note` (written only when the port's `noteColor` is one of the eight Note_Colors), the channel name, an instrument `<select>` with option groups (percussion and effects merge into one "Drum kits" group; labels via `instrumentLabel`, falling back to the catalog name), a level range (0..100, converted with `levelFromPercent`) with a `percentValueText` readout, a Mute and a Solo `<button>` with `aria-pressed` (visible text `COPY.mixer.muteShort` "M" and `soloShort` "S"; accessible names stay "Ghost: Mute" and "Ghost: Solo"), and a disclosure `<button>` (chevron, `aria-expanded`, `aria-controls`). The disclosure reveals octave (disabled with a kit tooltip when the preset is a kit), reverb, and Listen (audition); it starts closed.

Behaviour:

- The panel starts collapsed (`isExpanded()` is `false`). The toggle and the header's close button (named `COPY.mixer.close`, "Close mixer") expand and collapse it.
- Expanding re-reads every row and moves focus to the first row's instrument select. Collapsing moves focus to the toggle when focus was inside the panel, so a programmatic collapse never steals focus from the board.
- Escape collapses the panel while it is expanded. The listener sits on the panel and on the toggle, not on the document; it ignores an Escape that something else already handled and marks its own as handled.
- There is no outside-click collapse (see Decisions).
- After each setter the row is re-read through `port.getChannel`; a solo change re-reads every row. Each row carries `data-state="ready" | "muted" | "solo" | "suppressed"` from `channelState` (mute wins).
- `pulse(id)` sets `data-pulse` on the row's glyph and removes it 180 ms later, one timer per row, reset on retrigger. It writes one attribute and reads no layout. Muted and suppressed rows, and a collapsed panel, do not pulse. 5.1 styles `[data-pulse]` with opacity and transform only (R10.2).

### 7. Copy table (`src/ui/copy.ts`, pure)

**Responsibility:** all human-readable labels and messages, replacing developer copy. Voice: short, warm, a little spooky, never cute. Labels are one or two words; sentences appear only in tooltips and toasts. Every string is at most 90 characters, and "BPM" appears only as the bare unit label beside the tempo value.

```typescript
export type CopyNode = string | readonly CopyNode[] | { readonly [key: string]: CopyNode };

/** Deeply frozen, typed `as const`, so consumers get typed access with no `undefined`. */
export const COPY: {
  brand, start, transport, settings, tools, runes, critters,
  directions, modes, inspector, mixer, instruments, toast
};
export type CopyTable = typeof COPY;

/** The four developer strings the HUD must never show (R7.3). Test data, not copy. */
export const BANNED_PHRASES: readonly string[];
/** Lower-case jargon no copy string may contain: 'url hash', 'web audio', 'preset',
 *  'channel bus', '4-channel'. Matched case-insensitively. */
export const BANNED_JARGON: readonly string[];
/** Every leaf string under `node` (default: all of COPY), in declaration order. */
export function copyStrings(node?: CopyNode): string[];

// Parameterised strings
export function exampleLoaded(name: string): string;                 // "Graveyard Lullaby is on the altar."
export function runeLabel(index: ColorIndex): string;                // "Orange rune"
export function runeTip(index: ColorIndex, kitSound?: string): string; // "Orange rune: note 1 of 8 (lowest)."
export function critterControlLabel(critterName: string, control: string): string; // "Ghost: Mute"
export function inspectorTitle(critterName: string, id: number): string; // "Ghost #3"
export function octaveLabel(shift: number): string;                  // "+1", "0", "−1" (U+2212)
export function tempoValueText(tempo: number): string;               // "120 beats per minute"
export function settingsSummary(tempo: number, scaleId: ScaleId): string; // "116 · Harmonic minor"
export function percentValueText(percent: number): string;           // "75%"
export function soundsLoading(loaded: number, total: number): string; // "Gathering sounds… 3 of 12"
export function instrumentLabel(id: string, fallback: string): string; // player name or fallback
```

Tables keyed by a shared model type (critter names and tips, directions, turn labels, scale names, rune names) use `satisfies Record<…>`, so a missing or extra key fails to compile. `COPY.instruments.names` maps the owner's instrument ids to player names; the catalog's own names are not shown. Components take the table as their `labels` parameter, defaulting to `COPY`.

## Decisions

Recorded at checkpoint 3 (task 3), from the PREP code and the agents' notes.

1. **Mixer height cap (R5.4). Decided; implement in task 5.1.** With every row's disclosure open, the four rows plus the header are taller than 42% of the viewport. Task 5.1 sets `.tp-mix-panel { max-height: 42vh; overflow-y: auto; }`, so the expanded panel never exceeds the budget and scrolls instead. The task 7 browser pass measures it with all disclosures open.
2. **No outside-click collapse for the mixer. Decided in code.** The mixer collapses by its toggle, its close button, and Escape (with focus in the panel or on the toggle), not by a click elsewhere. The player keeps the mixer open while painting and placing critters and hears each change; an outside-click collapse would close it on every brush stroke. Requirement 5 never asked for an outside click; Requirement 5.5 is worded to match the Escape scope. Task 7's checklist reflects this.
3. **Tab order with the popover panel on `body`. Open; decide in task 5.2.** `createSettingsPopover` does not pass a `container`, so the panel is mounted at the end of `body`. Tab past the last control (or Shift+Tab before the first) closes the popover, and the browser continues from the panel's place at the end of `body`, not from the settings button, so focus can leave the HUD. Options for 5.2: (a) add a `container` pass-through to `createSettingsPopover` and mount the panel right after the settings button, so Tab continues to the next HUD control; this works as long as no ancestor creates a containing block for `position: fixed` (`transform`, `filter`, `contain`); or (b) keep the body mount and accept the jump. Task 7's keyboard pass checks the result either way.
4. **Closing the settings popover commits a typed tempo. Decided in code.** Closing for any reason (Escape, outside press, toggle, focus leaving) counts as leaving the field, like a blur: a typed but uncommitted tempo goes through `port.setTempo`, and startApp's validation still applies, so an invalid entry snaps back. Escape is not a cancel here. The reason: a browser may not fire `change` for a focused input that becomes hidden, so without this a typed tempo would be lost silently. `dispose()` does not commit.

## 1B integration plan (edits to the owner's rebased files)

- **`spookyHudStyles.ts`** (task 5.1): rebuild the injected CSS from the Design_Tokens, starting with `cssVariables()` in a `:root` (or HUD root) rule. One resting face and one raised face; hairline edges; flat fills instead of the ~19 gradients; at most two box-shadows (`ELEVATION.resting`, `ELEVATION.raised`). Focus outlines use the candle accent. Transitions limited to `opacity` and `transform` (R10); drop them under `[data-motion="reduced"]` and `prefers-reduced-motion`. Style the PREP class names below; the modules set no colours.
- **`toolbar.ts`** (task 5.2): lay out a top-left cluster (brand in Cinzel + one big Play), a top-right cluster (Share + `SettingsPopoverHandle.anchorButton`), and a slim bottom dock (Paint/Erase/Critter/Undo, the eight rune swatches lit in their Note_Colors when pressed, and `MixerPanelHandle.toggleButton`). Mount `MixerPanelHandle.element` in the HUD, collapsed. Move Tempo, Scale, Master, and 3D Tilt out of the top bar into the Settings_Popover. Settle Decision 3.
- **mixer**: replace `dawMixer.ts`'s card mixer with `mixerPanel.ts`, collapsed by default.
- **`startOverlay.ts`**: simplify to the new material and copy.
- **`startApp.ts`** (task 6): build the `SettingsPort` and `MixerPort` from the owner's audio/scene APIs, following the wiring table in `ports.ts`; call `syncFromPort()` and `refresh()` after outside changes; route all status through one toast; remove the separate beat LED and audio-status text; keep the pausable step, the catch-up guard, hashchange reload, Share with clipboard fallback, and example loading.
- **typography**: Cinzel only on the brand and section titles (`.tp-settings-title`, `.tp-mix-title`); Source Sans 3 everywhere else. `TYPE.role` gives the resolved style for each kind of text.

### Class names and state hooks for task 5.1

Copied from the PREP code. The `tp-mix-` prefix keeps clear of the owner's `.tp-mixer`, `.tp-mixer-toggle`, and `.tp-ch-*` rules, so both mixers can coexist until 5.1 rewrites the stylesheet.

Popover primitive (`popover.ts`):

- `.tp-popover` with `[data-state="open" | "closed"]`, `[data-motion="reduced" | "full"]`, `[data-placement="above" | "below"]`
- Give `.tp-popover` a z-index above the HUD layers. If 5.1 sets its `display`, keep `.tp-popover[hidden] { display: none }`. Use `MOTION.fast` (120 ms) for its motion; the popover budget is at most 160 ms.

Settings popover (`settingsPopover.ts`):

- Anchor: `.tp-settings-anchor`, `.tp-settings-anchor-icon` (the svg), `.tp-settings-summary` (give it tabular-nums)
- Body: `.tp-settings`, `.tp-settings-title`
- Rows: `.tp-settings-row[data-setting="tempo" | "scale" | "master" | "tilt"]`, each a `.tp-settings-label` then a `.tp-settings-control`
- Tempo: `.tp-settings-step` (− and +), `.tp-settings-tempo` (number input), `.tp-settings-unit` (BPM). `step=5` marks off-grid tempos such as 116 as `:invalid`, so do not style `:invalid` on the input.
- Scale: `.tp-settings-select`. Volume: `.tp-settings-range`, `.tp-settings-readout`.
- 3D view: `.tp-settings-switch[aria-pressed]` holding `.tp-settings-switch-thumb`

Mixer panel (`mixerPanel.ts`):

```
button.tp-mix-toggle [aria-expanded, aria-controls]
  svg.tp-mix-toggle-icon, span.tp-mix-toggle-label
section.tp-mix-panel [hidden while collapsed, aria-labelledby the title]
  div.tp-mix-header
    h2.tp-mix-title
    button.tp-mix-close
  ul.tp-mix-rows
    li.tp-mix-row [data-channel, data-state="ready|muted|solo|suppressed", style="--tp-note: <hex>"]
      div.tp-mix-line
        span.tp-mix-glyph [data-pulse while pulsing] > svg.tp-mix-glyph-icon
        span.tp-mix-name
        select.tp-mix-instrument
        span.tp-mix-level > input.tp-mix-range + span.tp-mix-value
        button.tp-mix-flag.tp-mix-mute [aria-pressed]
        button.tp-mix-flag.tp-mix-solo [aria-pressed]
        button.tp-mix-more [aria-expanded, aria-controls] > svg.tp-mix-chevron
      div.tp-mix-detail [hidden while closed]
        label.tp-mix-field.tp-mix-octave-field > span.tp-mix-field-label + select.tp-mix-octave
        label.tp-mix-field.tp-mix-reverb-field
          > span.tp-mix-field-label + input.tp-mix-range.tp-mix-reverb + span.tp-mix-value
        button.tp-mix-audition > svg.tp-mix-audition-icon + span.tp-mix-audition-label
```

- If 5.1 sets `display` on `.tp-mix-panel` or `.tp-mix-detail`, keep `[hidden] { display: none }` for both.
- Cap `.tp-mix-panel` at `max-height: 42vh; overflow-y: auto` (Decision 1).
- Style `.tp-mix-glyph[data-pulse]` with opacity and transform only.

## Needs From Other Parts

- **Base rebase (owner, Part C):** the owner rebases `experiment/spooky-3d-ui` onto `main` before 1B. 1B then rebases `feature/ui-polish` onto that.
- **Read-only during 1B:** the audio channel API (`getChannelSettings`, `setChannelPreset`, `setChannelVolume`, `setChannelMuted`, `setChannelSolo`, `setChannelOctave`, `setChannelReverbSend`, `previewInstrument`, `getInstrumentPresets`, `getMasterVolume`, `setMasterVolume`), the scheduler (`setStepFn`, `setGameState`, `getBeatPhase`, `setPlaying`, `isPlaying`), `startAudio`, the scene camera API (`getCameraMode`, `setCameraMode`), the model constants (`SCALE_IDS`, `TEMPO_MIN`, `TEMPO_MAX`, `DEFAULT_TEMPO`), and the share encoder. None are modified.
- B does not touch `src/render/scene/` (Canvas.ts included) or `index.html`.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — a formal statement about what the system should do. Properties bridge the human-readable specification and machine-verifiable tests.*

The pure modules (`designTokens.ts`, `popoverLayout.ts`, `copy.ts`) carry the property-testable logic. The DOM components, the CSS material language, the layout budgets, the focus behaviour, and the merged-behaviour regression are verified by the 1B browser checkpoint (see Testing Strategy).

### Property 1: Text on stone meets the contrast floor

*For all* pairs `{ fg, bg }` in `TEXT_ON_STONE`, and for `onNoteColor(i)` on `NOTE_COLORS[i]` for every `i` in 0..7, `contrastRatio(fg, bg)` is at least 4.5.

**Validates: Requirements 1.4**

### Property 2: Every accent is a note colour or the candle accent

*For all* accent values `a` in `ACCENTS`, `a` is a member of `NOTE_COLORS` or equals `CANDLE`, and `NOTE_COLORS` equals the eight specified hex values in order.

**Validates: Requirements 2.1, 2.2**

### Property 3: The popover stays inside the viewport

*For all* anchor rects, popover sizes, margins, and viewports in which the popover fits (`size.width + 2·margin ≤ viewport.width` and `size.height + 2·margin ≤ viewport.height`), `computePopoverLayout` returns `left` in `[margin, viewport.width − size.width − margin]`, `top` in `[margin, viewport.height − size.height − margin]`, and `overflow: false`, so the whole popover is within the viewport.

**Validates: Requirements 4.6**

### Property 4: The copy table is well formed

*For all* strings in `copyStrings()`, and all strings the parameterised helpers build from in-range arguments, the string is non-empty after trimming, is at most 90 characters, contains none of `BANNED_PHRASES` and none of `BANNED_JARGON` (case-insensitively), and contains "BPM" only when the whole string is the bare unit "BPM".

**Validates: Requirements 7.1, 7.3**

Supporting checks in the same test files, not numbered properties: `contrastRatio` is symmetric and stays in [1, 21] for random hex pairs; `computePopoverLayout` never returns `left` or `top` below the margin for any finite input, and never throws on non-finite input (it returns the margin corner with `overflow: true`); `COPY` is deeply frozen.

## Error Handling

- **Clipboard unavailable or denied (kept from `main`):** Share falls back to a selectable field with the link; no exception reaches the user.
- **Invalid tempo/scale input (kept from `main`):** `startApp` validates with `normalizeTempo` and `isScaleId` behind the `SettingsPort`; rejected input leaves the state unchanged and the shown value snaps back on the next `syncFromPort()`.
- **Popover cannot fit:** `computePopoverLayout` pins that axis to the margin and sets `overflow`; `popover.ts` then caps the panel at `viewport − 2·margin` with `overflow: auto` and places it again, so it never runs off-screen. This case is outside Property 3's "fits" precondition.
- **Non-finite layout input:** `computePopoverLayout` returns the margin corner, `below`, `overflow: true` instead of throwing.
- **Unknown icon or bad size:** `icon()` throws a RangeError; `onNoteColor()` throws a RangeError outside 0..7; `contrastRatio()` throws a RangeError on anything but `#rgb`/`#rrggbb`. These are programming errors, caught by tsc for typed callers.
- **Unknown instrument id:** `instrumentLabel` falls back to the catalog's own name; `groupInstruments` drops an option whose group is not an `InstrumentGroup`.
- **Port not yet wired (PREP on `main`):** components read the port once at construction, so in the app they are constructed only after `startApp` has the ports, and no control acts before it is wired.

## Testing Strategy

**Environment.** Vitest runs with `environment: 'node'` (`vite.config.ts`) and the repo has no DOM test library. Adding jsdom or happy-dom would be a new dependency, which this feature avoids. So every `tests/ui/` file is Node-only: it imports the PREP modules (which must not touch the DOM at import time, and a dedicated test checks that `document` and `window` are absent while they import) and calls their pure exports.

**Property tests** (`tests/ui/*.prop.test.ts`), each tagged `Feature: ui-polish, Property N: …` with a `**Validates: Requirements …**` comment, at least 100 fast-check runs:

- `designTokens.prop.test.ts`: Property 1 over `TEXT_ON_STONE` and over indices 0..7 for `onNoteColor`; Property 2 over `ACCENTS` plus the `NOTE_COLORS` equality. Both pass the full finite set as fast-check `examples`, so every pair is checked on every run. Also the `contrastRatio` symmetry and range check over random `#rgb`/`#rrggbb` pairs.
- `popoverLayout.prop.test.ts`: Property 3 over whole-pixel viewports, sizes, and margins built to fit (the margin omitted in some runs to cover the default), with fractional anchors anywhere from one viewport off-screen; the margin floor for arbitrary finite input; the non-finite fallback.
- `copy.prop.test.ts`: Property 4 over every `copyStrings()` entry and over each helper with generated in-range arguments; `COPY` deeply frozen.

**Unit tests** (`tests/ui/*.test.ts`, Node-only):

- `icons.test.ts`: `ICON_PATHS` has a non-empty entry for every `IconName`, uses absolute commands only, and keeps every coordinate (arc end points, not radii or flags) within 0..24.
- `settingsPopover.helpers.test.ts`: `stepTempo` clamping and no snapping, `shouldCommitTempo`, `masterPercent`, the `settingsSummary` and `percentValueText` strings, and that `settingsPopover.ts` and `popover.ts` import without a DOM.
- `mixerPanel.helpers.test.ts`: `groupInstruments` ordering and the percussion+effects kit group, the `levelPercent`/`levelFromPercent` round trip, `octaveOptions` and `octaveValue`, `channelState`, `noteTint`, and that `mixerPanel.ts` imports without a DOM.
- Still optional: `designTokens.test.ts` (1.3), `copy.test.ts` (1.8), and `popoverLayout.test.ts` (1.11) can run in Node. `settingsPopover.test.ts` (2.3), `mixerPanel.test.ts` (2.5), and the `<svg>` output of `icon()` (1.6 as written) construct DOM, so they need a DOM test environment; until the team adds one, those checks belong to the browser pass.

**Browser checks** (1B checkpoint, task 7, not Vitest): the stage ≥ 70% height and ≤ 16 always-visible controls with the mixer collapsed; the mixer ≤ 42% height when expanded, with every disclosure open; one material language (≤ 3 button styles, ≤ 2 elevations); the Settings_Popover opens and closes by click, Escape, and outside click, with focus back on the settings control after Escape; the Mixer_Panel expands and collapses by its toggle, its close button, and Escape, with focus back on the toggle, and stays open on an outside click; each component's structure and aria attributes (Tempo −/value/+, Scale, Volume, 3D view with `aria-pressed`; four rows with glyph, name, instrument, level, mute, solo; disclosures closed by default); pressed tools and swatches light in their Note_Color; Cinzel only on brand/titles; one toast and no duplicate status; visible focus, keyboard-only operation, and the Tab order after the popover (Decision 3); and a regression pass of the merged behaviour (start screen, pause/resume with no backward slide, tempo/scale, Share + fallback, hashchange reload, critter tool, tooltips, examples, catch-up guard).

**Gate for every task:** `tsc` (via `npm run build`'s type check), `npm run lint`, and `npm test` stay green. The existing core/share/ui tests, including the share round-trip property, confirm Requirements 12.2 and 12.3 by staying green, since this feature does not edit those paths.

## Implementation Notes

- No new dependencies; inline SVG and plain DOM only. fast-check and Vitest are already present.
- The only fonts loaded are the two existing OFL files in `public/fonts/` (Cinzel 600, Source Sans 3 variable). If any asset is ever added, record its source and licence and run the `compliance-reviewer` agent (R13).
- PREP modules add files only, so the rebase onto the owner's rebased branch is trivial.
- Text goes into the DOM through `textContent`, `value`, `label`, and attributes only; no PREP module uses `innerHTML`.
- Round 2 (`src/render/creatures/`, `src/render/effects/`) is outline-level and waits on the Round 1 screenshot.
