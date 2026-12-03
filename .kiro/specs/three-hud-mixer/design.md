# Design Document

## Overview

Three HUD Mixer draws the TombsPad HUD and mixer as Three.js objects: four tombstones (Ghost, Pumpkin, Bat, Spider) carved from the same stone as the graves, each with a fader slot, button seats, a coloured Pin and an engraved name. The altar keeps rendering as it does today; the mixer stops being DOM/CSS and becomes a second scene drawn through the **same** `WebGLRenderer`. Semantic HTML stays on top as a Control_Overlay so keyboard, touch and screen-reader access and the long menus keep working.

All HUD_3D code is new and lives under `src/ui/three/` (part B, `zenquessence`), with tests under `tests/ui/three/`. The feature needs three changes in other parts, each made by its owner (see [Needs from other parts](#needs-from-other-parts)): sendori gives up renderer ownership and adds context-loss handling in `src/render/scene/Canvas.ts`, sendori adds `onChannelSettingsChange` to `src/audio/`, and nabotz returns the four Shared_UI_Files after PR #33. This design specifies the part B modules in full and specifies the Canvas change as a minimal seam request; it never edits a part A file.

**Delivery and rollout.** The feature ships after the Friday 10:00 WIB video (Requirement 1). While a viewport's Rollout_Step is unmerged, TombsPad starts in DOM_HUD and opens HUD_3D only with `?hud=3d`. DOM_HUD stays the fallback after rollout and whenever a Fallback_Trigger fires. Desktop and mobile each get a separate Rollout_Step behind its own gate.

**Branch assumptions.** This design is written against the current `feature/altar-update` (HEAD `cd6a31a`), which already exposes the Canvas seams `setGridSize`, `setCameraPose` and `setPaintingEnabled`. The local branch is one commit behind origin (`87eed7b`, sendori's `startApp.ts` wiring for grid size and Freecam, plus the 8–32 share-link range in `initialState.ts`). This design assumes `87eed7b`'s wiring is present: `startApp` returns `AltarControls`, `sizeAltar`/`applyGridSize` drive `canvas.setGridSize`, and Freecam drives `canvas.setCameraPose`/`setPaintingEnabled` from the frame loop. Where HUD_3D needs those seams (camera pose per frame, painting toggle, grid size) it reuses that same wiring rather than adding a parallel path.

### What is reused unchanged

| Concern | Current source | HUD_3D use |
| --- | --- | --- |
| Single renderer, camera, raycast, DPR cap (2) | `src/render/scene/Canvas.ts` | Renderer moves to Frame_Manager via the Canvas seam; raycast and painting toggle reused |
| Bloom (`strength` 0.45, `radius` 0.32, `threshold` 0.83) | `setupBloom` in `src/render/effects/bloom.ts`, wired in `startApp.ts` | Reused for the altar pass only, into an altar-sized target |
| Key light `x=-6, y=11, z=5` | `setupLighting` in `src/render/effects/lighting.ts`, called in `startApp.ts` | UI_Scene gets its **own** lights matching this direction |
| Stone colours `0x3b3944 / 0x57535e / 0x74717a`, grain | `src/render/scene/spookyStage.ts`, `src/render/scene/slateGrain.ts` | Tombstone material and grain imported, not copied |
| Headstone silhouette (`THREE.Shape` + `ExtrudeGeometry`) | grave profile in `spookyStage.ts` | Same profile family for the Tombstone_View body |
| Rune glyphs | `RUNES`, `drawRune` in `src/render/scene/runePalette.ts` | Imported; selected by `colorIndex` only |
| Mixer semantics, class names, ARIA | `src/ui/dawMixer.ts`, `src/ui/toolbar.ts` | Control_Overlay keeps class names, ARIA and handlers |
| Channel accents, status mapping | `dawMixer.ts` (`CHANNELS`, `syncChannelUI`) | Pin colours and status text ported as a pure function |
| Particle scale | `applyParticleScale` in `startApp.ts` (`bufferSize.y / getViewportWorldHeight()`) | Same rule, using the altar viewport height in buffer pixels |
| Audio setters, `getAllChannelSettings` | `src/audio/AudioEngine.ts` | Called as-is; read all state from `getAllChannelSettings()` |
| Share `#v1` hash, `?hud=3d` query | `buildShareUrl`, `resolveInitialState` | Query parsed separately; hash format unchanged |

## Architecture

One `WebGLRenderer`, owned by a **Frame_Manager** in `src/ui/three/`, draws two scenes in a fixed pass order into the regions that DOM Layout_Areas reserve on screen.

```mermaid
flowchart TD
  subgraph DOM["DOM layout (reserves screen space)"]
    AA["Altar_Area"]
    HA["HUD_Area"]
    MA["Mixer_Area (skipped when closed/off-screen)"]
    OV["Control_Overlay (semantic button / input / select)"]
  end
  subgraph FM["Frame_Manager (src/ui/three/, zenquessence)"]
    R["single WebGLRenderer (from Canvas seam)"]
    VP["viewport.ts: area+clip+dpr -> viewport/scissor (buffer px)"]
    PASS["pass scheduler (autoClear/scissor)"]
  end
  AS["Altar_Scene + World_Camera (Canvas)"]
  US["UI_Scene + UI_Camera (Orthographic) + own lights"]
  BLOOM["altar-sized bloom target -> composite"]

  DOM --> VP --> PASS
  PASS --> AS --> BLOOM --> R
  PASS --> US --> R
  R --> OV
```

Per-frame pass order (one `requestAnimationFrame`, merged into the loop `startApp.ts` already runs):

```mermaid
sequenceDiagram
  participant Loop as frame(now)
  participant FM as Frame_Manager
  participant R as WebGLRenderer
  Loop->>FM: beginFrame(dt) (resize/dpr check first)
  Note over FM: if container or dpr changed,<br/>update canvas size, every viewport,<br/>every scissor, bloom target size
  FM->>R: set Altar_Area viewport+scissor, autoClear
  FM->>R: Pass 1 - render Altar_Scene (World_Camera)
  FM->>R: Pass 2 - bloom into altar-sized target, composite into altar viewport
  Note over FM: colour convert + tone map once, on the altar path
  alt Mixer/HUD area visible
    FM->>R: set UI_Area viewport+scissor (no autoClear colour)
    FM->>R: Pass 3 - render UI_Scene (UI_Camera, own lights), outside bloom
  else area closed or fully off screen
    Note over FM: skip the UI draw call for that area
  end
  FM->>Loop: Control_Overlay positions updated before paint
```

Key architecture decisions:

- **One renderer, one owner.** The Frame_Manager owns the canvas pixel size, each pass's viewport and scissor rectangle, the pass order and the `autoClear`/clear-order state (Requirement 4.1, 4.2, 4.10). The altar pass clears colour+depth; the UI pass clears depth only (its own lights, drawn after the composite) so the three passes do not erase each other.
- **Viewport from the full area, clipped by scissor.** Each pass's viewport is computed from the **Full_Area_Size** of its Layout_Area (its unclipped bounding rectangle), and the scissor rectangle is the Visible_Rect after the browser viewport, scroll or the mobile Rail clips it (Requirement 4.3, 4.4). This keeps the projection stable when an area is partly scrolled off, so the altar raycast and the mixer do not shift (Requirement 5.8).
- **UI camera is orthographic, straight on.** The UI_Scene is drawn with an `OrthographicCamera` facing it head-on, so button height, text and panel positions do not change with the World_Camera or Freecam (Requirement 6.1, 6.2, 16.1–16.3). The UI_Scene carries its own key light matching the altar key direction (upper-left, same sense as `x=-6, y=11, z=5`) and never uses the altar lights (Requirement 6.3, 6.4).
- **Bloom stays on the altar only.** Bloom renders into a target sized to the Altar_Area in buffer pixels and composites into the altar viewport; colour conversion and tone mapping happen exactly once on that path (Requirement 5.2, 5.3). The UI pass draws after the composite, outside bloom, so engraving stays sharp (Requirement 6.1). The same `setupBloom` options as today are kept so the altar matches the Visual_Baseline (Requirement 5.4).
- **Particle scale rule unchanged.** `CreatureRenderer.setParticlePixelsPerUnit` is fed `altarViewportHeightBufferPx / canvas.getViewportWorldHeight()`, the same rule as `applyParticleScale` in `startApp.ts`, now using the altar viewport height in buffer pixels (Requirement 5.5).
- **DPR cap 2.** The Frame_Manager caps device pixel ratio at 2, matching `Canvas.ts`, and updates the drawing buffer and bloom target when DPR changes (Requirement 4.6, 4.7).
- **Skip invisible passes.** When the Mixer_Panel is closed or fully off screen, or a HUD/Altar area is fully off screen, the Frame_Manager skips that draw call (Requirement 5.5 of UI, 6.5, 6.6, 21.5).

### Breakpoint for the viewport default (Assumption 4)

The desktop-vs-mobile default for HUD_3D switches at **`min-width: 850px`**, reusing the existing breakpoint where `toolbar.ts` already flips the mixer between the desktop grid and the mobile Rail (`window.matchMedia('(min-width: 850px)')`) and where `spookyHudStyles.ts` turns `.tp-ch-rail` into a scroll-snap rail and shows the channel picker (the `@media (max-width: 849px)` block). Choosing the same line keeps DOM_HUD and HUD_3D switching layout at one shared threshold, so there is no band where the two HUDs disagree on which layout is "mobile". Viewports `>= 850px` follow the Desktop layout (Requirement 14) and the Desktop_Rollout_Step default; viewports `< 850px` follow the Mobile Rail layout (Requirement 15) and the Mobile_Rollout_Step default. The named check viewports (Mobile_Viewport 390×844, Desktop_Viewport `>= 1280×720`) both fall cleanly on their side of 850px. The existing `540px` phone-budget and `1200px` wide-panel breakpoints stay as sub-breakpoints inside each layout and are not the default switch.

## Components and Interfaces

All modules below are new and live under `src/ui/three/` unless marked otherwise. Pure modules (no DOM, no `THREE.WebGLRenderer`) are listed in [Pure modules](#pure-modules-property-testable) and import neither the DOM nor the renderer so Vitest runs them in Node (Requirement 22.1, 22.5).

### Frame_Manager — `src/ui/three/FrameManager.ts`

Owns the renderer handed over by the Canvas seam and drives all passes.

```typescript
import * as THREE from 'three';
import type { Rect, BufferRect } from './viewport.js';

/** One drawn region, backed by a DOM element that reserves its screen box. */
export interface LayoutArea {
  readonly id: 'altar' | 'hud' | 'mixer';
  /** Full, unclipped bounding rectangle in CSS px (getBoundingClientRect of the reserve element). */
  fullRect(): Rect;
  /** Visible part after viewport/scroll/Rail clipping, in CSS px; null when fully off screen. */
  visibleRect(): Rect | null;
  isOpen(): boolean;
}

export interface FrameManagerDeps {
  readonly renderer: THREE.WebGLRenderer; // from Canvas seam, single instance
  readonly altarScene: THREE.Scene;
  readonly worldCamera: THREE.PerspectiveCamera;
  readonly uiScene: THREE.Scene;
  readonly uiCamera: THREE.OrthographicCamera;
  /** Renders the altar with bloom into the current viewport; wraps the existing setupBloom. */
  renderAltarWithBloom(target: THREE.WebGLRenderTarget | null, viewport: BufferRect): void;
  readonly maxPixelRatio?: number; // default 2, matching Canvas.ts
}

export interface FrameManager {
  /** Recompute canvas size, every viewport/scissor and the bloom target if size or dpr changed. */
  syncSizes(): void;
  /** Draw one frame: altar pass, bloom composite, UI pass (skipping closed/off-screen areas). */
  renderFrame(): void;
  /** Altar viewport height in buffer px, for the particle-scale rule (Requirement 5.5). */
  altarViewportHeightBufferPx(): number;
  /** Rebuild render targets after a context restore (Requirement 19.3). */
  rebuildTargets(): void;
  /** Dispose every target, geometry, material and texture this manager created (Requirement 7.7). */
  dispose(): void;
}

export function createFrameManager(deps: FrameManagerDeps, areas: readonly LayoutArea[]): FrameManager;
```

The Frame_Manager uses `viewport.ts` (pure) to turn each area's `fullRect()`/`visibleRect()` and the DPR into buffer-pixel viewport and scissor rectangles, then sets `renderer.setViewport`/`setScissor`/`setScissorTest(true)` per pass. It owns no DOM beyond reading the areas' rectangles.

### UI_Scene builder — `src/ui/three/uiScene.ts`

Builds the `OrthographicCamera`, the UI lights (own key light matching the altar direction) and the four Tombstone_Views, the control rack, the transport and the tool picker, from shared geometry and material. See [Tombstone model](#tombstone-model) for the geometry. Exposes mesh anchors for the Control_Overlay.

```typescript
export interface UiSceneHandle {
  readonly scene: THREE.Scene;
  readonly camera: THREE.OrthographicCamera;
  readonly tombstones: readonly TombstoneView[];
  /** Mesh anchors (world positions) for every overlay control, by channel and control id. */
  anchors(): readonly MeshAnchor[];
  /** Apply the latest Audio_State + transient (focus/press/pin) state to the meshes for one frame. */
  applyVisualState(view: HudVisualState): void;
  layout(viewport: 'desktop' | 'mobile', visibleChannel: number): void;
  dispose(): void;
}
```

### Tombstone_View — `src/ui/three/tombstone.ts`

See [Tombstone model](#tombstone-model). Holds body, plinth, fader slot (lip/walls/floor), handle mesh, button seats (Mute, Solo, Audition, Play/Pause as shared control-rack seats), Pin and engraving. Exposes the control meshes for state changes and the handle for the fader mapping.

### Control_Overlay — `src/ui/three/overlay.ts`

See [DOM overlay](#dom-overlay). Builds the semantic HTML controls, keeps the DOM_HUD class names and ARIA, positions each control at its projected mesh anchor via `overlayProject.ts` (pure), and forwards focus/press/disabled/value both ways.

### Audio binding — `src/ui/three/audioBinding.ts`

See [Audio binding](#audio-binding). Wraps `getAllChannelSettings()` and the AudioEngine setters, subscribes to `onChannelSettingsChange` through a small adapter, and coalesces changes to the next frame via `settingsCoalesce.ts` (pure).

### Rune glyphs — `src/ui/three/runeGlyphs.ts`

See [Rune glyphs](#rune-glyphs). Thin reader over `RUNES`/`drawRune` from the Rune_Palette; selects by `colorIndex` and reads the canvas size at runtime.

### HUD bootstrap and fallback — `src/ui/three/hud3d.ts`

Entry point called from the Shared_UI wiring (`startApp.ts`, after the Ownership_Map_Change this becomes a part B file). Reads `?hud=3d` and the viewport default via `hudMode.ts` (pure), starts HUD_3D when enabled and WebGL is available, and falls back to DOM_HUD on any Fallback_Trigger. See [Fallback and context loss](#fallback-and-context-loss).

## Canvas.ts seam request

These are the only changes part B needs in `src/render/scene/Canvas.ts`. They are made by **sendori** in the Frame_Manager_Canvas_PR, opened **after PR #33 and after the Rune_Palette_Update have merged** (Requirement 3.1, 3.8), as a separate PR so `Canvas.ts` stays reviewable (Requirement 3.6). Part B never edits `Canvas.ts` (Requirement 2.3, 2.5, 2.10).

| # | Canvas gives up / exposes | Signature | Serves |
| --- | --- | --- | --- |
| 1 | Hand renderer control to a caller: let the Frame_Manager own `setSize`, `setViewport`/`setScissor`, the `render` call and resize handling, while keeping the current public API working for existing callers until the Frame_Manager is the default | `setRenderManager(manager: { renderFrame(): void; syncSizes(): void } \| null): void` (null restores Canvas's own render path) | 4.1, 4.2, 3.2, 3.3 |
| 2 | Context-loss events (Canvas handles neither today) | `onContextLost(cb: () => void): () => void`, `onContextRestored(cb: () => void): () => void` (register `webglcontextlost`/`webglcontextrestored` on the canvas element; the first `preventDefault`s so the context can restore) | 19.2, 19.3, 3.7 |
| 3 | Altar viewport for picking and framing (agreed by sendori on PR #33, comment 7384637578). The drawing-buffer size needs no new seam: `getSceneHandles().renderer.getDrawingBufferSize(v)` already gives it | `setAltarViewport(rect: { x: number; y: number; width: number; height: number } \| null): void`. CSS px relative to the canvas top-left; Canvas maps pointer events to NDC inside the rect (a pointer outside hits nothing), frames the camera aspect and fov to the rect, and fires `onResize` with the rect size; `null` is the whole canvas, as today | 5.5, 5.6, 5.7, 5.8, 4.6 |

Unchanged and kept working for current callers (Requirement 3.3): `getSceneHandles`, `setRenderOverride`, `setCameraPose`, `setPaintingEnabled`, `setGridSize`, `onResize`, `getViewportWorldHeight`. The `TILT_DEG` value and Freecam pose conventions from altar-update are **not** changed (Requirement 3.4). Until this seam lands, part B ships only Requirement 23 stage 1 prototype code under `src/ui/three/` that does not modify `Canvas.ts` (Requirement 3.5) — the prototype draws its single renderer through `getSceneHandles().renderer` and `setRenderOverride`, without owning resize.

## Tombstone model

The Tombstone_View body is a `THREE.Shape` profile — flat base, straight sides, shoulders, curved head — extruded with `ExtrudeGeometry` and a thin bevel (`<= 0.06` world units), the same silhouette family as the graves in `spookyStage.ts` (Requirement 7.1, 7.2). One shared body geometry and one shared `MeshStandardMaterial` back all four tombstones (Requirement 7.3); channels differ only by engraved name, Pin colour and control-feedback colour (Requirement 7.4).

| Part | Build | Requirement |
| --- | --- | --- |
| Body + plinth | shared `ExtrudeGeometry` from the headstone profile; extrusion depth `> 0`, bevel `<= 0.06` | 7.1, 7.2 |
| Stone material | `MeshStandardMaterial`, matte `roughness >= 0.9`, base colour from `spookyStage` (`0x3b3944/0x57535e/0x74717a`), grain `DataTexture` from `slateGrain.createSlateGrain()` imported unedited; perimeter grain higher-contrast than the writing plane | 8.1–8.5, 8.3 |
| Fader slot | lip + inner walls + floor darker than the lip; handle mesh moves along the slot axis by Level (0 bottom → 1 top); travel `>= 60px` at Mobile_Viewport | 9.1, 9.2, 9.3 |
| Button seats | Mute/Solo sink to a pressed-in position while active; Audition and Play/Pause play an 80–200 ms press and return; reduced motion → position change without animation | 9.6–9.10 |
| Control layout | Instrument/Octave/Reverb at one shared position per tombstone; Mute/Solo/Audition at the base; four views share one layout so faders and button rows align | 9.11, 9.12 |
| Pin | small coloured peg; accents Ghost `#b4c9e4`, Pumpkin `#e8aa70`, Bat `#8bc7bb`, Spider `#d49bac` (the `dawMixer.ts` `CHANNELS` accents); lights 150–400 ms on a note (default 220 ms); muted/suppressed → no light; reduced motion → static lit state | 7.5, 12.1–12.5, 12.12 |
| Engraving | `CanvasTexture` mask of the channel name in Cinzel 600, drawn only after `document.fonts.load` for Cinzel resolves; feeds both colour and bump; groove fill darker than the writing plane; serif fallback + one warning on font-load failure; redrawn on DPR/zoom change | 10.1–10.8 |
| Control rack / transport / tool picker | same bevel shape, light direction and material family as the tombstones | 8.7, 13.1 |

Fonts: Cinzel (`public/fonts/cinzel/cinzel-latin-600-normal.woff2`) for names/titles, Source Sans 3 (`public/fonts/source-sans-3/...`) for labels/status/values; both loaded from `public/fonts/`, no cross-origin font (Requirement 11.1, 11.2). The engraving texture is drawn large enough to keep strokes `>= 1` device pixel at Mobile_Viewport and 200% zoom (Requirement 10.6). On teardown every geometry, material and texture the HUD created is disposed (Requirement 7.7).

## DOM overlay

The Control_Overlay places semantic `button`, `input[type="range"]` and `select` elements at the projected position of each Mesh_Control (Requirement 17.1), computed by `overlayProject.ts` from the mesh anchor, the Layout_Area rect and the UI_Camera. Hit areas may be larger than the mesh (Requirement 17.2) and are at least 44×44 px (Requirement 15.11). When the Mixer_Panel moves, scrolls or resizes, every control position updates before the next frame is drawn (Requirement 17.3).

Forwarding is two-way: a focused/pressed/disabled/changed overlay element drives the matching Mesh_Control's focus ring, pressed seat, disabled look and value (Requirement 17.6, 17.7, 17.12); and mesh state reads from the Audio_State so meshes never hold their own copy (Requirement 18.8). Instrument and Octave are native `select` menus (Requirement 17.8); Mute/Solo set `aria-pressed` from the Audio_State (Requirement 17.10); each control gets an accessible name like `Pumpkin volume` (Requirement 17.9).

DOM_HUD class names and ARIA are preserved so the fallback is byte-compatible with `dawMixer.ts`/`toolbar.ts`/`spookyHudStyles.ts`: `.tomb`, `.tomb-title`, `.well`, `.chip`, `.playing`, and `aria-pressed`, `aria-current`, `aria-live`, `aria-orientation` (Requirement 19.4). The channel picker keeps its `aria-current="true"` on the visible channel.

Layout:

| Viewport (`>= / < 850px`) | Behaviour | Requirement |
| --- | --- | --- |
| Desktop (`>= 850px`) | four Tombstone_Views side by side below the altar, one base line / fader axis / button row; long preset names ellipsed on the stone with the full name in the `select` options, accessible name and tooltip | 14.1–14.5 |
| Mobile (`< 850px`) | Mixer_Panel starts **closed**; opens inline below the altar; Rail shows one full tombstone plus four named buttons (Ghost/Pumpkin/Bat/Spider); Altar_Area `>= 303px`, Mixer_Panel 285–300px; no horizontal page scroll | 15.1–15.4, 15.10 |
| Mobile gestures | vertical drag on a fader changes Level and does **not** scroll the Rail; a swipe started in the gap between tombstones scrolls to the neighbour; a channel button or swipe sets `aria-current` and scrolls; vertical page scroll returns to the altar; focus stays on the same control position across channel changes | 15.5–15.9 |

The Share toast, critter popover and start card stay DOM elements and are not drawn as 3D stone (Requirement 12.11, 13.5).

## Audio binding

HUD_3D never keeps its own copy of channel settings (Requirement 18.8). All display reads come from `getAllChannelSettings()`; all changes call the existing setters in `src/audio/AudioEngine.ts`: `setChannelPreset`, `setChannelVolume`, `setChannelMuted`, `setChannelSolo`, `setChannelOctave`, `setChannelReverbSend` and `previewInstrument` (Requirement 18.1, 18.2). Instrument changes call `onChannelChange` so sample-loading status and the popover update (Requirement 18.7); a kit instrument disables the Octave control with a dash placeholder (Requirement 18.6); Audition on a muted channel calls `previewInstrument` and plays the press without changing mute (Requirement 18.5).

**Subscription.** When sendori's `onChannelSettingsChange` exists, HUD_3D subscribes on start and unsubscribes on teardown (Requirement 18.10, 18.11, 26.1, 26.2):

```typescript
// Provided by sendori in src/audio/ (Requirement 26); consumed here.
type ChannelSettingsChange =
  | { kind: 'channel'; type: CritterType; settings: ChannelSettings }
  | { kind: 'master'; volume: number }
  | { kind: 'all' };
type Unsubscribe = () => void;
function onChannelSettingsChange(listener: (change: ChannelSettingsChange) => void): Unsubscribe;
```

The listener never calls a setter (Requirement 18.16) and only enqueues the change. Many notifications in one frame coalesce to a single re-render in the next animation frame (Requirement 18.14) via `settingsCoalesce.ts`; a `kind: 'all'` change forces a full re-read of every channel through `getAllChannelSettings()` before the re-render (Requirement 18.15). Throwing listeners are the subscription's concern (Requirement 26.9), and the subscription fires only on real change (Requirement 26.7), so HUD_3D and the DOM mixer cannot start an update loop.

**Adapter so the switch is one place.** A single `createSettingsSource()` adapter hides whether the subscription exists:

```typescript
export interface SettingsSource {
  snapshot(): Readonly<Record<CritterType, ChannelSettings>>; // always getAllChannelSettings()
  subscribe(onChange: (change: ChannelSettingsChange) => void): Unsubscribe;
}
```

- When `onChannelSettingsChange` is present, `subscribe` delegates to it.
- Until it exists, `subscribe` returns a no-op unsubscribe and HUD_3D re-reads `getAllChannelSettings()` after each of **its own** setter calls — a temporary measure that does not satisfy Requirement 18.3 for external changes (Requirement 18.12). Only this adapter changes when the subscription lands; the rest of the binding is unaffected.

## Rune glyphs

The tool picker and Rune_Keys draw each glyph from `RUNES` and `drawRune` imported from `src/render/scene/runePalette.ts`, without editing it (Requirement 25.1, 25.5). HUD_3D keeps no copy of rune paths or colours (Requirement 25.2) and selects a rune for a Rune_Key **only** by its `colorIndex` position in `RUNES`, never by `name` or `path` (Requirement 25.3), so when sendori redraws the glyphs keeping the `colorIndex` order the HUD shows the new glyphs with no code change (Requirement 25.4). Each glyph is drawn by calling `drawRune(RUNES[i].path)` and using the returned canvas as-is; the glyph size is read from the returned canvas `width`/`height` (today 64px, but not assumed), and no stroke/fill style is relied on (Requirement 25.6, 25.7, 25.8). Each colour is read from `RUNES[i].color` (Requirement 25.9). If HUD_3D needs a note-glow mask `drawRune` does not provide, it is requested as a Needs_List entry for a new Rune_Palette export, not a change to `drawRune` (Requirement 25.10, 25.11).

## Fallback and context loss

DOM_HUD is the default during prototyping and the fallback after rollout (Requirement 1.8, 19.1). The bootstrap switches to DOM_HUD on any Fallback_Trigger:

| Trigger | Response | Requirement |
| --- | --- | --- |
| WebGL fails to start | show DOM_HUD, every control works | 19.1 |
| `webglcontextlost` | show DOM_HUD within 1s, every control works; `preventDefault` so restore is possible | 19.2 |
| `webglcontextrestored` | Frame_Manager rebuilds render targets and textures; return to HUD_3D only if it was enabled before the loss | 19.3 |
| user opts out | start in DOM_HUD after the Rollout_Step | 1.9 |

Switching views never changes the Audio_State, altar state or playback, and never restarts playback or resets tempo/scale/channels/Undo (Requirement 19.5, 19.6); settings survive a loss/restore and a phone background/reopen because they live in the AudioEngine, not in HUD_3D (Requirement 19.10). The lifecycle code counts created vs disposed render targets and listeners so repeated loss/restore does not leak (Requirement 19.7). Verification forces loss/restore with the `WEBGL_lose_context` extension's `loseContext()`/`restoreContext()` in a browser (Requirement 19.8) and records a Reference_Phone background/reopen run in the Verification_Record (Requirement 19.9).

## Rollout

`?hud=3d` is the opt-in while a Rollout_Step is unmerged; it lives in the query string, outside the `#v1` hash (Requirement 1.3, 1.13). DOM_HUD and HUD_3D ship from one build, selected at startup by the query parameter or the Rollout_Step default (Requirement 1.14). The Desktop_Rollout_Step and Mobile_Rollout_Step are separate PRs, each merged only after its gate passes (Requirement 1.6, 1.7, 1.11, 1.12); the Mobile step also waits for the Mobile_Gate on the Reference_Phone. Share copies the current URL including its query string, so a Share link made with `?hud=3d` reopens the same HUD while the hash content stays `#v1` (Requirement 1.13, 20.2); `buildShareUrl` already preserves the query string and only rewrites the hash, so no change to the share format is needed.

## Pure modules (property-testable)

All import neither the DOM nor `THREE.WebGLRenderer` and run in the Node Vitest environment (Requirement 22.1, 22.5). Tests live under `tests/ui/three/`.

```typescript
// src/ui/three/viewport.ts
export interface Rect { readonly x: number; readonly y: number; readonly w: number; readonly h: number; }
export interface BufferRect { readonly x: number; readonly y: number; readonly w: number; readonly h: number; }
/**
 * Map a Layout_Area rect and its clip rect (both CSS px) and a device pixel ratio to a viewport
 * rect and a scissor rect in buffer px. The viewport encodes the FULL area (projection from
 * Full_Area_Size); the scissor is the intersection of area and clip, so it always lies inside the
 * viewport. dpr is capped at `maxDpr` (default 2). (Requirements 4.3, 4.4, 4.7, 4.8, 4.9)
 */
export function viewportScissor(
  area: Rect, clip: Rect, dpr: number, maxDpr?: number,
): { readonly viewport: BufferRect; readonly scissor: BufferRect };

// src/ui/three/faderMap.ts
/** Level in [0,1] -> handle offset along a slot of length `travel`; 0 at bottom, travel at top. */
export function levelToHandle(level: number, travel: number): number;
/** Inverse: handle offset -> Level in [0,1]. (Requirement 9.4) */
export function handleToLevel(offset: number, travel: number): number;

// src/ui/three/channelStatus.ts
export type ChannelStatus = 'Muted' | 'Solo' | 'Other channel soloed' | '';
/**
 * Status text from a channel's muted/solo and the anySolo flag. Mirrors the `state` mapping in
 * syncChannelUI of dawMixer.ts: muted -> 'Muted', else solo -> 'Solo', else anySolo ->
 * 'Other channel soloed', else ''. (Requirements 22.2, 22.3, 22.4, 12.6-12.9, 18.4)
 */
export function statusText(muted: boolean, solo: boolean, anySolo: boolean): ChannelStatus;

// src/ui/three/hudMode.ts
export type ViewportClass = 'mobile' | 'desktop';
export interface RolloutState { readonly desktopMerged: boolean; readonly mobileMerged: boolean; readonly optedOut: boolean; }
/** True when the query string carries hud=3d. */
export function hasHudParam(search: string): boolean;
/**
 * Resolve the startup view. ?hud=3d forces HUD_3D while a Rollout_Step is unmerged; otherwise the
 * viewport's Rollout_Step default decides, and an opt-out after rollout starts DOM_HUD.
 * (Requirements 1.2, 1.3, 1.9, 1.12, 1.14)
 */
export function resolveHudView(search: string, viewport: ViewportClass, rollout: RolloutState): 'dom' | '3d';

// src/ui/three/overlayProject.ts
export interface OrthoParams { readonly left: number; readonly right: number; readonly top: number; readonly bottom: number; }
export interface Anchor3 { readonly x: number; readonly y: number; readonly z: number; }
/**
 * Project a mesh anchor through an orthographic UI camera into a CSS-pixel rect inside the
 * Layout_Area. For anchors inside the frustum the returned rect lies inside `area`.
 * (Requirements 17.4, 17.5)
 */
export function projectAnchor(anchor: Anchor3, area: Rect, cam: OrthoParams, size?: { w: number; h: number }): Rect;

// src/ui/three/pinPulse.ts
export const PIN_PULSE_MS = 220; // default, inside 150..400 (Requirement 12.12)
/** Lit intensity in [0,1] at `elapsedMs` since trigger. reducedMotion -> step (no ramp), same duration. */
export function pinLevel(elapsedMs: number, reducedMotion: boolean, durationMs?: number): number;

// src/ui/three/settingsCoalesce.ts
export interface Coalesced { readonly channels: ReadonlySet<CritterType>; readonly master: boolean; readonly fullReread: boolean; }
/** Fold a batch of ChannelSettingsChange into the work for one re-render. (Requirements 18.14, 18.15) */
export function coalesce(changes: readonly ChannelSettingsChange[]): Coalesced;
```

## Data Models

- **Rect / BufferRect** — plain `{x,y,w,h}` records (CSS px / buffer px), defined above.
- **ChannelSettings** — the existing `src/audio/presets.ts` type (`presetId`, `volume`, `muted`, `solo`, `octave`, `pan`, `reverbSend`), read via `getAllChannelSettings()`. HUD_3D does not redefine or store it (Requirement 18.8).
- **ChannelSettingsChange** — sendori's payload (`{kind:'channel',type,settings}` | `{kind:'master',volume}` | `{kind:'all'}`), defined in `src/audio/`; mirrored as a type-only import in HUD_3D.
- **HudVisualState** — per-frame view model built from the Audio_State snapshot plus transient focus/press/pin state; consumed by `UiSceneHandle.applyVisualState`. Never a source of truth for settings.
- **MeshAnchor** — `{ channel: CritterType | null; control: string; anchor: Anchor3 }` for the overlay projection.
- **Share payload** — unchanged `#v1` format; `?hud=3d` lives in the query string only.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — a formal statement about what the system should do. Properties bridge the human-readable spec and machine-verifiable guarantees.*

### Property 1: Scissor lies inside the viewport

*For all* Layout_Area rectangles, clip rectangles and device pixel ratios, the scissor rectangle returned by `viewportScissor` lies inside the viewport rectangle on every axis and has non-negative width and height.

**Validates: Requirements 4.8, 4.9**

### Property 2: Projection comes from the full area, clipping only moves the scissor

*For all* Layout_Area rectangles, the viewport returned by `viewportScissor` depends only on the area and the device pixel ratio, not on the clip rectangle; and clipping with a clip rectangle that covers the whole area returns a scissor equal to the viewport.

**Validates: Requirements 4.3, 4.4, 5.8**

### Property 3: Fader level ↔ handle round-trip

*For all* integer Level percents in 0..100 and all slot travels greater than 0, mapping the percent to a handle offset and back returns the same percent.

**Validates: Requirements 9.4, 9.5**

### Property 4: Overlay projection stays inside the Layout_Area

*For all* mesh anchor positions inside the UI_Camera frustum and all Layout_Area rectangles, the CSS pixel rectangle returned by `projectAnchor` lies inside the Layout_Area rectangle.

**Validates: Requirements 17.4, 17.5**

### Property 5: Status text matches the DOM mixer mapping

*For all* combinations of `muted`, `solo` and `anySolo`, `statusText` returns `Muted` whenever `muted` is true, and returns the same text as the `state` mapping in `syncChannelUI` of `dawMixer.ts` (`muted`→`Muted`, else `solo`→`Solo`, else `anySolo`→`Other channel soloed`, else empty).

**Validates: Requirements 22.2, 22.3, 22.4, 12.6, 12.7, 12.8, 12.9, 18.4**

### Property 6: HUD view selection follows opt-in, viewport default and opt-out

*For all* query strings, viewport classes and rollout states, `resolveHudView` returns HUD_3D when `?hud=3d` is present and the viewport's Rollout_Step is unmerged, returns the Rollout_Step default once that step is merged, and returns DOM_HUD when the user has opted out after rollout.

**Validates: Requirements 1.2, 1.3, 1.9, 1.12, 1.14**

### Property 7: Pin pulse timing and reduced motion

*For all* elapsed times from 0 to the pulse duration, `pinLevel` reports the Pin as lit, and after the duration it returns to the resting level; the default duration is 220 ms and lies within 150–400 ms; and with reduced motion the value changes as a step with no animated ramp over the same duration.

**Validates: Requirements 12.1, 12.5, 12.12**

### Property 8: Change coalescing and full re-read

*For all* batches of `ChannelSettingsChange`, `coalesce` reports `fullReread` true exactly when the batch contains a `kind:'all'` change, reports `master` true exactly when it contains a `kind:'master'` change, and reports the channel set equal to the union of the `kind:'channel'` types; folding the same batch twice equals folding it once (idempotent) and the result does not depend on the order of the changes.

**Validates: Requirements 18.14, 18.15**

## Error Handling

- **viewportScissor / projectAnchor / levelToHandle**: never throw on finite input; a clip rectangle that does not intersect the area yields a zero-area scissor (the pass is then skipped, Requirement 6.5, 6.6); non-finite inputs are clamped to a zero-area result rather than drawing out of bounds.
- **Engraving font**: if `document.fonts.load` for Cinzel rejects, draw the Engraving_Mask with the serif fallback and log exactly one warning (Requirement 10.2).
- **Rune glyphs**: read the canvas size from `drawRune`'s return value; never assume 64px or a particular stroke/fill (Requirement 25.7, 25.8).
- **Settings subscription**: a throwing listener is caught by sendori's subscription (Requirement 26.9); HUD_3D's listener itself only enqueues and cannot throw into the subscription. If the subscription is absent, the adapter falls back to re-read-after-own-setter (Requirement 18.12).
- **Context loss**: `webglcontextlost` is `preventDefault`ed and the view falls back to DOM_HUD within 1s; a restore rebuilds targets; repeated cycles do not leak (Requirement 19.2, 19.3, 19.7).
- **Overlay projection off screen**: an anchor outside the frustum yields a hidden overlay control rather than a mispositioned one.

## Testing Strategy

**Environment.** Vitest in the existing Node environment (`vite.config.ts` sets `environment: 'node'`), no jsdom. The pure modules above are fully exercisable in Node. DOM/WebGL surfaces (Frame_Manager passes, overlay DOM, engraving textures, stone look) are covered by `npm run lint`, `npm run build`, targeted example tests where a bare `THREE.Scene` suffices, and the browser/phone Verification_Record checks of Requirements 22 and 23.

**Dual approach.** Example/unit tests for specific behaviour and edge cases; property tests with **fast-check** (already a dev dependency, `^4.11.0`) for the universal properties. Minimum **100 iterations** per property test. Each property test is tagged `Feature: three-hud-mixer, Property {n}: {title}` and references the property above. One property is implemented by a single property-based test.

**Property test placement** (all under `zenquessence` folders, `tests/ui/three/`):

| Property | Module under test | Test file |
| --- | --- | --- |
| 1, 2 | `viewport.ts` | `tests/ui/three/viewport.prop.test.ts` |
| 3 | `faderMap.ts` | `tests/ui/three/faderMap.prop.test.ts` |
| 4 | `overlayProject.ts` | `tests/ui/three/overlayProject.prop.test.ts` |
| 5 | `channelStatus.ts` | `tests/ui/three/channelStatus.prop.test.ts` (reference mapping copied from `dawMixer.ts` `syncChannelUI`) |
| 6 | `hudMode.ts` | `tests/ui/three/hudMode.prop.test.ts` |
| 7 | `pinPulse.ts` | `tests/ui/three/pinPulse.prop.test.ts` |
| 8 | `settingsCoalesce.ts` | `tests/ui/three/settingsCoalesce.prop.test.ts` |

**Example/unit tests** (kept focused): `statusText` at all 8 boolean combinations; `levelToHandle`/`handleToLevel` at 0/50/100% and travel 60/300; `resolveHudView` at each rollout state and both viewports; `coalesce` on an empty batch, a single `all`, and a mixed batch; `viewportScissor` with a fully-off-screen clip (zero-area scissor).

**Browser/device checks** (Verification_Record names the viewport or Reference_Phone and the date, Requirement 22.6–22.9):

| Check | Where | Requirement |
| --- | --- | --- |
| Altar framing/colour/bloom vs Visual_Baseline (commit `9656fa6`); rune glyphs/slot colours vs Rune_Palette_Update | Desktop_Viewport + Mobile_Viewport browser | 5.9, 23.1, 23.16, 23.17 |
| Engraving readable; focus ring contrast; stone vs Design_Reference | browser + by hand | 10.8, 17.11, 23.15 |
| Four tombstones visible without scrolling | Desktop_Viewport | 14.5, 23.8 |
| Mixer starts closed, Rail reachable, Channel_Switch_Stress_Check (50 switches) | Mobile_Viewport browser | 15.12–15.14, 23.8 |
| Fader finger latency `< 100ms`; playback stable while dragging/scrolling | Reference_Phone | 21.2, 21.8, 23.10 |
| Frame_Pacing_Recording: avg `>= 30fps`, `<= 5%` of frames `> 50ms`, over 60s after warm-up | Reference_Phone | 21.1, 21.7, 21.10 |
| Forced context loss/restore via `WEBGL_lose_context`; phone background/reopen | browser + Reference_Phone | 19.8, 19.9 |

Screenshot comparison (e.g. Playwright) is an aid captured with the same browser/viewport/camera/demo state; the final visual decision is always by hand (Requirement 22.7–22.9).

## Prototype stages

The work goes in four stages, each with a gate; a failed stage keeps DOM_HUD the default (Requirement 23.12). Stage 1 cannot start until the Design_Reference commit exists (Requirement 23.14) and cannot pass until the Rune_Palette_Update has merged (Requirement 23.17).

| Stage | Proves | Components | Gate checks |
| --- | --- | --- | --- |
| **1** | one renderer, one Pumpkin tombstone, altar viewport share a renderer with no regression | `FrameManager`, `viewport.ts`, `overlayProject.ts`, minimal `tombstone.ts` (Pumpkin), `uiScene.ts` | Framing/colour/bloom/Paint vs Visual_Baseline; rune glyphs/colours vs Rune_Palette_Update; Control_Overlay projection on resize and scroll (Requirement 23.1–23.3, 23.13, 23.16) |
| **2** | the Pumpkin tombstone is complete and usable | fader slot + `faderMap.ts`, button relief, engraving, `channelStatus.ts` | Fader by finger, keyboard focus, long preset name, `Other channel soloed` status at Mobile_Viewport; stone/engraving/layout vs Design_Reference (Requirement 23.4–23.6, 23.15) |
| **3** | the shape scales to all four and to the transport/tools | three more tombstones, control rack, transport, tool picker, `runeGlyphs.ts` | Desktop: four tombstones visible; Mobile: mixer starts closed, all channels reachable, Channel_Switch_Stress_Check meets Requirement 15.12–15.14 (Requirement 23.7, 23.8) |
| **4** | the whole app works on HUD_3D | `audioBinding.ts` + `settingsCoalesce.ts`, `hudMode.ts`, fallback/context-loss, `pinPulse.ts` | Demo/Paint/Undo, critter placement, Play/Pause, 3D/2D/Freecam, Share, every audio control and preset; playback stability on the Reference_Phone; `npm test` + `npm run build` pass; DOM-mixer and Mixer_Preset_Import changes appear before the next frame (Requirement 23.9–23.11, 18.13) |

After the Stage 4 gate, the Mobile_Gate runs the Requirement 15 layout and stress checks in a browser at Mobile_Viewport and the touch/performance checks on the Reference_Phone (Requirement 23.18, 23.19), then the Desktop_Rollout_Step and Mobile_Rollout_Step ship as separate PRs.

## Ownership and sequencing

Per `.kiro/ownership.json` (longest-prefix match). The four Shared_UI_Files are sendori's until nabotz's Ownership_Map_Change returns them to part B after PR #33 merges (Requirement 2.6, 2.8).

| Path | Owner now | Feature touches it by |
| --- | --- | --- |
| `src/ui/three/**` (new) | zenquessence (`src/ui/`) | All HUD_3D modules written here |
| `tests/ui/three/**` (new) | zenquessence (`tests/ui/`) | All HUD_3D tests written here |
| `src/render/creatures/`, `src/render/effects/`, `public/` | zenquessence | Reuse bloom/lighting/particles; load fonts from `public/` |
| `src/render/scene/Canvas.ts` | sendori | **Seam request only** — sendori edits it in the Frame_Manager_Canvas_PR |
| `src/render/scene/runePalette.ts`, `spookyStage.ts`, `slateGrain.ts` | sendori | Imported, not edited (Requirement 8.3, 25.5) |
| `src/audio/AudioEngine.ts`, `src/audio/` | sendori | Setters/getters/subscription used, not edited (Requirement 2.3) |
| `src/ui/startApp.ts` | sendori → zenquessence after #33 | Bootstrap hook; edited by its current owner until the Ownership_Map_Change |
| `src/ui/toolbar.ts` | sendori → zenquessence after #33 | Mixer toggle / picker coordination; same rule |
| `src/ui/spookyHudStyles.ts` | sendori → zenquessence after #33 | DOM_HUD fallback styling; same rule |
| `src/ui/initialState.ts` | sendori → zenquessence after #33 | 8–32 range already landed on origin (`87eed7b`) |
| `.kiro/ownership.json` | nabotz | Ownership_Map_Change (nabotz) |
| `.kiro/specs/three-hud-mixer/` | shared | This spec and its follow-ups only (Requirement 2.7) |

Sequencing: PR #33 (Canvas seams for altar-update) merges → Rune_Palette_Update merges → Frame_Manager_Canvas_PR merges (Requirement 3.1, 3.8); each `Canvas.ts` change lands as its own PR (Requirement 3.6). Until PR #33 merges, HUD_3D work is limited to stage 1 prototype code under `src/ui/three/` that does not touch `Canvas.ts` (Requirement 3.5).

## Needs from other parts

Every request for a change to another part's files, per Requirement 24. Each entry is posted as a comment tagging the owner on the relevant PR and kept as a one-line record in `tasks.md` (Requirement 24.2, 24.3).

| File / artifact | Requested change | Owner | Status |
| --- | --- | --- | --- |
| `src/render/scene/Canvas.ts` | Frame_Manager seam: hand renderer control (`setRenderManager`), keep the current public API working; add `setAltarViewport(rect \| null)` for picking and framing; add `webglcontextlost`/`webglcontextrestored` handling (`onContextLost`/`onContextRestored`) | sendori | Agreed (PR #33, comments 7384579473 and 7384637578) — Frame_Manager_Canvas_PR, after the Rune_Palette_Update (#35) |
| `src/audio/` | Add `onChannelSettingsChange(listener): () => void` with the `ChannelSettingsChange` contract of Requirement 26 (synchronous, fires only on real change, catches throwing listeners) | sendori | Agreed (PR #33, comment 7383508584); not landed yet |
| `.kiro/ownership.json` | Ownership_Map_Change: return the four Shared_UI_Files (`startApp.ts`, `toolbar.ts`, `spookyHudStyles.ts`, `initialState.ts`) to part B after PR #33 merges | nabotz | Agreed; #33 merged on 2026-12-03, map change pending (PR #33, comment 7384901326) |
| `.kiro/specs/three-hud-mixer/tombspad-engraved-mixer.html` | Commit the Design_Reference and share the commit before stage 1 (Open Question 1; blocks stage 1 start, Requirement 23.14) | nabotz | Agreed; commit pending |
| `src/render/scene/runePalette.ts` | Note-glow mask as a **new** export (not a change to `drawRune`) (Requirement 25.10) | sendori | Provided as `drawRuneMask(path)` in PR #35 (open); HUD_3D uses it for the Rune_Key glow once #35 merges |
| `src/ui/toolbar.ts`, `src/ui/startApp.ts` | Coordinate the Grid Pattern wiring handoff (Open Question 3): confirm who edits which part once these return to part B after #33 | sendori ↔ zenquessence | Proposal posted (PR #33, comment 7385019912) |
| Reference_Phone Device_Record | Provide exact model, RAM, Android and Chrome versions; least-powerful phone becomes the Reference_Phone (Open Question 2) | team (sendori + any Android owner) | Requested (PR #33, comment 7385019912) |
