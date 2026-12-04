/**
 * UI_Scene builder for HUD_3D (task 6.10).
 *
 * `createUiScene` builds the second scene the Frame_Manager draws after the altar composite:
 * - an `OrthographicCamera` facing the scene straight on (rotation 0 on every axis, looking down
 *   -z), so button height, text and panel positions never depend on the World_Camera or Freecam
 *   (Requirements 6.1, 6.2, 16.1, 16.3);
 * - the UI_Scene's own lights: a soft DirectionalLight along the altar key direction
 *   `x=-6, y=11, z=5` plus a low AmbientLight. The altar lights (`setupLighting`) are never
 *   imported or shared (Requirements 6.3, 6.4);
 * - one Tombstone_View per entry in `channels` (`hud3d` passes `['pumpkin']` until stage 3).
 *
 * Scale: the camera keeps a fixed `UI_PX_PER_UNIT` CSS px per world unit, so a button or the
 * fader travel has the same on-screen size in every Mixer_Area. Only when the visible
 * tombstones plus `UI_MARGIN_PX` do not fit the Mixer_Area does the scale shrink to fit
 * (`fitFrustum`). Frames are in world units; each Tombstone_View root is moved by position only.
 *
 * `applyVisualState` returns early, touching no mesh, when the new state is structurally equal
 * to the last one (Requirement 21.4); otherwise it forwards each channel's entry to its view,
 * which only writes numbers and existing material references (Requirement 21.3). The stored
 * `last` is the caller's object: `buildVisualState` returns a fresh, read-only value each frame.
 *
 * Nothing THREE is created at import time, so the module imports cleanly in Node.
 */

import * as THREE from 'three';
import type { CritterType } from '../../core/model/index.js';
import type { ViewportClass } from './hudMode.js';
import type { OverlayAnchor } from './overlay.js';
import type { Anchor3 } from './overlayProject.js';
import { disposeStoneMaterials, getStoneMaterials } from './stoneMaterial.js';
import {
  createTombstoneView,
  disposeTombstoneShared,
  HANDLE_WIDTH,
  TOMBSTONE_CONTROLS,
  TOMBSTONE_LAYOUT,
  type FaceRect,
  type TombstoneControl,
  type TombstoneLayout,
  type TombstoneView,
} from './tombstone.js';
import {
  disposeTombstoneGeometry,
  PLINTH_HEIGHT,
  PLINTH_WIDTH,
  TOMBSTONE_BODY_HEIGHT,
} from './tombstoneGeometry.js';
import { channelControlId, visualStateEqual, type HudVisualState } from './visualState.js';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

/**
 * CSS px per world unit at full size. The camera scales down to keep the row inside its viewport.
 */
export const UI_PX_PER_UNIT = 98;
/** Free space kept around the visible tombstones, CSS px. */
export const UI_MARGIN_PX = 12;
/** Gap between neighbouring plinths in the desktop row, world units. */
export const TOMBSTONE_GAP = 0.3;
/** Camera z and clip planes: the HUD lies within z in [-1, 1]. */
export const UI_CAMERA_Z = 10;
export const UI_CAMERA_NEAR = 0.1;
export const UI_CAMERA_FAR = 20;

/** The altar key light direction from `startApp.ts` (`x=-6, y=11, z=5`). */
export const UI_KEY_DIRECTION = Object.freeze({ x: -6, y: 11, z: 5 });
export const UI_KEY_COLOR = 0xffe1bf;
export const UI_KEY_INTENSITY = 3.8;
export const UI_AMBIENT_COLOR = 0xbcb7ae;
export const UI_AMBIENT_INTENSITY = 1.65;

/** Height of one tombstone from the plinth bottom to the head top, world units. */
const TOMBSTONE_TOTAL_HEIGHT = PLINTH_HEIGHT + TOMBSTONE_BODY_HEIGHT;

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface SizePx {
  readonly w: number;
  readonly h: number;
}

/** Axis-aligned box in world units (x/y only; the camera looks down -z). */
export interface Box2 {
  readonly minX: number;
  readonly maxX: number;
  readonly minY: number;
  readonly maxY: number;
}

/** Camera frustum (relative to the camera position) plus the camera centre and scale. */
export interface UiFrustum {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
  readonly centerX: number;
  readonly centerY: number;
  /** CSS px per world unit actually used. */
  readonly pxPerUnit: number;
}

/** The design's MeshAnchor: one overlay control and its world anchor. */
export interface MeshAnchor {
  readonly channel: CritterType | null;
  readonly control: string;
  readonly anchor: Anchor3;
}

export interface UiSceneOptions {
  /** One Tombstone_View per channel, in this order; duplicates are ignored. */
  readonly channels: readonly CritterType[];
  /** Mixer_Area size in CSS px. */
  readonly viewport: SizePx;
  /** Initial layout; defaults to `'desktop'`. */
  readonly mode?: ViewportClass;
  /** Index into `channels` shown by the mobile layout; defaults to 0. */
  readonly visibleChannel?: number;
  readonly layout?: TombstoneLayout;
}

export interface UiSceneHandle {
  readonly scene: THREE.Scene;
  readonly camera: THREE.OrthographicCamera;
  readonly tombstones: readonly TombstoneView[];
  /** The scene's own lights (never the altar lights). */
  readonly lights: { readonly key: THREE.DirectionalLight; readonly ambient: THREE.AmbientLight };
  /**
   * World anchors of every control on a visible tombstone, keyed `${channel}:${control}`, with
   * the control's world extent in `w`/`h`. This is the shape `createControlOverlay` reads.
   */
  anchors(): ReadonlyMap<string, OverlayAnchor>;
  /** The same anchors as the design's `MeshAnchor[]`. */
  meshAnchors(): readonly MeshAnchor[];
  /**
   * Apply one frame's visual state. Returns false and touches no mesh when the state equals the
   * last applied one; true when the meshes were updated.
   */
  applyVisualState(view: HudVisualState): boolean;
  /** Place the tombstones for a layout and refit the camera. */
  layout(viewport: ViewportClass, visibleChannel?: number): void;
  /** Refit the camera to a new Mixer_Area size in CSS px. */
  resize(viewport: SizePx): void;
  /** Dispose views, shared HUD resources and lights. Safe to call twice. */
  dispose(): void;
}

// ---------------------------------------------------------------------------
// Pure helpers
// ---------------------------------------------------------------------------

function positive(n: number, fallback: number): number {
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

/**
 * Frustum that shows `content` centred in a `viewport` of CSS px at `pxPerUnit`, shrinking the
 * scale only when the content plus `marginPx` on each side would not fit. A degenerate viewport
 * gives a 1 x 1 px frustum so the camera never gets a zero or NaN projection.
 */
export function fitFrustum(
  viewport: SizePx,
  content: Box2,
  pxPerUnit: number = UI_PX_PER_UNIT,
  marginPx: number = UI_MARGIN_PX,
): UiFrustum {
  const w = positive(viewport.w, 1);
  const h = positive(viewport.h, 1);
  const contentW = Math.max(0, content.maxX - content.minX);
  const contentH = Math.max(0, content.maxY - content.minY);
  const margin = Number.isFinite(marginPx) ? Math.max(0, marginPx) : 0;
  let scale = positive(pxPerUnit, UI_PX_PER_UNIT);
  if (contentW > 0) scale = Math.min(scale, Math.max(1, w - 2 * margin) / contentW);
  if (contentH > 0) scale = Math.min(scale, Math.max(1, h - 2 * margin) / contentH);
  const hw = w / (2 * scale);
  const hh = h / (2 * scale);
  const centerX = Number.isFinite(content.minX + content.maxX)
    ? (content.minX + content.maxX) / 2
    : 0;
  const centerY = Number.isFinite(content.minY + content.maxY)
    ? (content.minY + content.maxY) / 2
    : 0;
  return { left: -hw, right: hw, top: hh, bottom: -hh, centerX, centerY, pxPerUnit: scale };
}

/** Root x of each tombstone in a row of `count`, centred on x = 0. */
export function rowPositions(count: number, gap: number = TOMBSTONE_GAP): number[] {
  const step = PLINTH_WIDTH + gap;
  const out: number[] = [];
  for (let i = 0; i < count; i++) out.push((i - (count - 1) / 2) * step);
  return out;
}

/** World extent of each control's overlay hit area, from the shared layout. */
function controlExtents(layout: TombstoneLayout): Readonly<Record<TombstoneControl, SizePx>> {
  const rect = (r: FaceRect): SizePx => ({ w: r.w, h: r.h });
  return {
    title: rect(layout.titlePlate),
    instrument: rect(layout.instrument),
    octave: rect(layout.octave),
    reverb: rect(layout.reverb),
    // The handle's full sweep, so the range thumb tracks the handle along the slot.
    volume: { w: HANDLE_WIDTH, h: layout.fader.travel },
    mute: rect(layout.mute),
    solo: rect(layout.solo),
    audition: rect(layout.audition),
  };
}

// ---------------------------------------------------------------------------
// Builder
// ---------------------------------------------------------------------------

/** Build the UI_Scene, its camera, its own lights and one Tombstone_View per channel. */
export function createUiScene(options: UiSceneOptions): UiSceneHandle {
  const layoutSpec = options.layout ?? TOMBSTONE_LAYOUT;
  const channels = options.channels.filter((c, i, all) => all.indexOf(c) === i);
  const extents = controlExtents(layoutSpec);

  const scene = new THREE.Scene();
  scene.name = 'ui-scene';
  scene.background = new THREE.Color(0x25271f);
  const groundGrain = getStoneMaterials().body.map!.clone();
  groundGrain.needsUpdate = true;
  const groundGeometry = new THREE.PlaneGeometry(1, 1);
  const groundMaterial = new THREE.MeshStandardMaterial({
    color: 0x303529,
    map: groundGrain,
    roughness: 1,
  });
  const ground = new THREE.Mesh(groundGeometry, groundMaterial);
  ground.name = 'mixer-ground';
  scene.add(ground);

  // Own lights. The key target is left unparented, so it stays at the origin and the light
  // shines along (-6, 11, 5) towards it; only the direction matters for a DirectionalLight.
  const key = new THREE.DirectionalLight(UI_KEY_COLOR, UI_KEY_INTENSITY);
  key.name = 'ui-light-key';
  key.position.set(UI_KEY_DIRECTION.x, UI_KEY_DIRECTION.y, UI_KEY_DIRECTION.z);
  key.castShadow = true;
  const shadowSpan = Math.max(2.5, (channels.length * (PLINTH_WIDTH + TOMBSTONE_GAP)) / 2);
  key.shadow.camera.left = -shadowSpan;
  key.shadow.camera.right = shadowSpan;
  key.shadow.camera.top = 3;
  key.shadow.camera.bottom = -3;
  key.shadow.camera.far = 30;
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.mapSize.set(1024, 512);
  key.shadow.bias = -0.00025;
  key.shadow.normalBias = 0.008;
  key.shadow.autoUpdate = false;
  const ambient = new THREE.AmbientLight(UI_AMBIENT_COLOR, UI_AMBIENT_INTENSITY);
  ambient.name = 'ui-light-ambient';
  scene.add(key, ambient);

  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, UI_CAMERA_NEAR, UI_CAMERA_FAR);
  camera.name = 'ui-camera';
  camera.position.set(0, 0, UI_CAMERA_Z);
  // Default orientation looks down -z; rotation stays (0, 0, 0) and is never changed.

  const views = channels.map((channel) => {
    const view = createTombstoneView(channel, layoutSpec);
    scene.add(view.root);
    return view;
  });

  let mode: ViewportClass = options.mode ?? 'desktop';
  let visibleIndex = 0;
  let size: SizePx = { w: options.viewport.w, h: options.viewport.h };
  let last: HudVisualState | null = null;
  let disposed = false;

  /** World box of the visible tombstones; a single 1 x 1 box at the origin when none. */
  const contentBox = (): Box2 => {
    let minX = Infinity;
    let maxX = -Infinity;
    for (const view of views) {
      if (!view.root.visible) continue;
      minX = Math.min(minX, view.root.position.x - PLINTH_WIDTH / 2);
      maxX = Math.max(maxX, view.root.position.x + PLINTH_WIDTH / 2);
    }
    if (minX > maxX) return { minX: -0.5, maxX: 0.5, minY: 0, maxY: 1 };
    return { minX, maxX, minY: 0, maxY: TOMBSTONE_TOTAL_HEIGHT };
  };

  const fitCamera = (): void => {
    const f = fitFrustum(size, contentBox());
    camera.left = f.left;
    camera.right = f.right;
    camera.top = f.top;
    camera.bottom = f.bottom;
    camera.zoom = 1;
    camera.position.set(f.centerX, f.centerY, UI_CAMERA_Z);
    ground.position.set(f.centerX, f.centerY, -0.83);
    ground.scale.set(f.right - f.left + 0.02, f.top - f.bottom + 0.02, 1);
    groundGrain.repeat.set(ground.scale.x * 0.75, ground.scale.y * 0.75);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  };

  const clampIndex = (i: number | undefined): number => {
    if (views.length === 0) return 0;
    const n = i !== undefined && Number.isFinite(i) ? Math.trunc(i) : 0;
    return Math.min(views.length - 1, Math.max(0, n));
  };

  const placeViews = (): void => {
    if (mode === 'mobile') {
      views.forEach((view, i) => {
        view.root.visible = i === visibleIndex;
        view.root.position.set(0, 0, 0);
      });
    } else {
      const xs = rowPositions(views.length);
      views.forEach((view, i) => {
        view.root.visible = true;
        view.root.position.set(xs[i] ?? 0, 0, 0);
      });
    }
    scene.updateMatrixWorld();
    key.shadow.needsUpdate = true;
  };

  const applyLayout = (next: ViewportClass, index?: number): void => {
    mode = next;
    visibleIndex = clampIndex(index ?? visibleIndex);
    placeViews();
    fitCamera();
  };

  visibleIndex = clampIndex(options.visibleChannel);
  applyLayout(mode, visibleIndex);

  const anchors = (): ReadonlyMap<string, OverlayAnchor> => {
    const out = new Map<string, OverlayAnchor>();
    if (disposed) return out;
    for (const view of views) {
      if (!view.root.visible) continue;
      const own = view.anchors();
      for (const control of TOMBSTONE_CONTROLS) {
        const id = channelControlId(view.channel, control);
        const a = own.get(id);
        if (!a) continue;
        const e = extents[control];
        out.set(id, { x: a.x, y: a.y, z: a.z, w: e.w, h: e.h });
      }
    }
    return out;
  };

  const meshAnchors = (): readonly MeshAnchor[] => {
    const out: MeshAnchor[] = [];
    for (const [id, a] of anchors()) {
      const sep = id.indexOf(':');
      const channel = sep > 0 ? channels.find((c) => c === id.slice(0, sep)) : undefined;
      out.push({
        channel: channel ?? null,
        control: channel ? id.slice(sep + 1) : id,
        anchor: { x: a.x, y: a.y, z: a.z },
      });
    }
    return out;
  };

  const applyVisualState = (view: HudVisualState): boolean => {
    if (disposed) return false;
    if (last !== null && visualStateEqual(view, last)) return false;
    for (const tomb of views) {
      const beforeY = tomb.handle.position.y;
      const beforeX = tomb.reverbHandle.position.x;
      const { mute, solo, audition } = tomb.seats;
      const beforeMute = mute.position.z;
      const beforeSolo = solo.position.z;
      const beforeAudition = audition.position.z;
      const ch = view.channels.find((c) => c.type === tomb.channel);
      if (ch) tomb.applyState(ch);
      if (
        tomb.root.visible &&
        (tomb.handle.position.y !== beforeY ||
          tomb.reverbHandle.position.x !== beforeX ||
          mute.position.z !== beforeMute ||
          solo.position.z !== beforeSolo ||
          audition.position.z !== beforeAudition)
      ) {
        key.shadow.needsUpdate = true;
      }
    }
    last = view;
    return true;
  };

  return {
    scene,
    camera,
    tombstones: views,
    lights: { key, ambient },
    anchors,
    meshAnchors,
    applyVisualState,
    layout(viewport: ViewportClass, visibleChannel?: number): void {
      if (disposed) return;
      applyLayout(viewport, visibleChannel);
    },
    resize(viewport: SizePx): void {
      if (disposed) return;
      size = { w: viewport.w, h: viewport.h };
      fitCamera();
    },
    dispose(): void {
      if (disposed) return;
      disposed = true;
      for (const view of views) view.dispose();
      ground.removeFromParent();
      groundGeometry.dispose();
      groundMaterial.dispose();
      groundGrain.dispose();
      disposeTombstoneShared();
      // The stone materials and tombstone geometry are HUD_3D's own caches; the getters rebuild
      // them on next use (Requirement 7.7).
      disposeStoneMaterials();
      disposeTombstoneGeometry();
      for (const light of [key, ambient]) {
        light.removeFromParent();
        light.dispose();
      }
      last = null;
    },
  };
}
