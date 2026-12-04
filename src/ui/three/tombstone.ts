/**
 * Tombstone_View: one channel's tombstone in the HUD_3D UI_Scene (task 6.4).
 *
 * Builds a stepped plinth and a headstone from the shared stone materials, with a fader slot
 * cut through its front slab. The handle is placed by `levelToHandle`; the remaining meshes are
 * the Instrument/Octave/Reverb plates,
 * the Mute/Solo/Audition seats placed by `buttonPress` offsets, a Pin in the channel accent,
 * an engraved face and contact shadows
 * under the stone.
 *
 * Frames (world units, see `tombstoneGeometry.ts`):
 * - `root` is the bottom-centre of the plinth front face; the plinth mesh sits at its origin.
 * - `face` sits at `TOMBSTONE_BODY_ON_PLINTH` and is the slab's local frame: base on y = 0,
 *   front face on z = 0, stone towards -z. `TOMBSTONE_LAYOUT` is given in this frame.
 * Every object has rotation 0 on every axis, so the view faces the UI_Camera straight on
 * (Requirement 7.6). Shapes come from unit geometries scaled per mesh, never rotated.
 *
 * The backing, plinth and stone materials are shared. The view disposes its own geometries,
 * and pin material; `disposeTombstoneShared()` frees the shared slot and
 * contact-shadow materials.
 *
 * `applyState` only writes numbers, booleans and existing material references, so it
 * allocates nothing per frame (Requirement 21.3).
 * Requirements 7.4, 7.5, 7.6, 7.7, 8.6, 9.1, 9.2, 9.6, 9.7, 9.11, 9.12, 21.3.
 */

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { CritterType } from '../../core/model/index.js';
import { createCarvedSlate } from './engraving.js';
import { levelToHandle } from './faderMap.js';
import { PRESS_DEPTH, SEAT_DEPTH } from './buttonPress.js';
import { createPlinthGrass } from './mixerTurf.js';
import type { Anchor3 } from './overlayProject.js';
import { getStoneMaterials } from './stoneMaterial.js';
import {
  createTombstoneFaceGeometry,
  getPlinthGeometry,
  getTombstoneBodyGeometry,
  PLINTH_TOTAL_DEPTH,
  PLINTH_WIDTH,
  TOMBSTONE_BODY_ON_PLINTH,
  TOMBSTONE_BODY_WIDTH,
} from './tombstoneGeometry.js';
import { channelControlId, type ChannelVisual } from './visualState.js';

/** Pin colours: the channel accents of `CHANNELS` in `dawMixer.ts` (Requirement 7.5). */
export const CHANNEL_ACCENTS: Readonly<Record<CritterType, number>> = {
  ghost: 0xb4c9e4,
  pumpkin: 0xe8aa70,
  bat: 0x8bc7bb,
  spider: 0xd49bac,
};

/** A rectangular control on the face: centre and size in the body's local units. */
export interface FaceRect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/** The fader slot: `y` is the handle centre at Level 0, `y + travel` at Level 1. */
export interface FaderLayout {
  readonly x: number;
  readonly y: number;
  readonly travel: number;
  /** Width of the opening at the back of the bevel. */
  readonly width: number;
}

export interface TombstoneLayout {
  readonly titlePlate: FaceRect;
  readonly pin: { readonly x: number; readonly y: number; readonly radius: number };
  readonly instrument: FaceRect;
  readonly octave: FaceRect;
  readonly reverb: FaceRect;
  readonly fader: FaderLayout;
  readonly mute: FaceRect;
  readonly solo: FaceRect;
  readonly audition: FaceRect;
}

/**
 * The one control layout shared by every tombstone (Requirements 9.11, 9.12): name plate and
 * Pin in the head, with the fader beside Instrument/Octave/Reverb and
 * Mute/Solo/Audition in one row at the base.
 */
export const TOMBSTONE_LAYOUT: TombstoneLayout = {
  titlePlate: { x: 0, y: 2.46, w: 1.76, h: 0.44 },
  pin: { x: 0, y: 2.77, radius: 0.058 },
  instrument: { x: 0.34, y: 1.83, w: 1.16, h: 0.25 },
  octave: { x: 0.34, y: 1.29, w: 1.16, h: 0.24 },
  reverb: { x: 0.34, y: 0.75, w: 0.82, h: 0.055 },
  fader: { x: -0.68, y: 0.84, travel: 0.78, width: 0.18 },
  mute: { x: -0.68, y: 0.23, w: 0.52, h: 0.22 },
  solo: { x: -0.03, y: 0.23, w: 0.52, h: 0.22 },
  audition: { x: 0.66, y: 0.23, w: 0.63, h: 0.22 },
};

/** Control names of one tombstone; ids are `${channel}:${control}` (`channelControlId`). */
export const TOMBSTONE_CONTROLS = [
  'title',
  'instrument',
  'octave',
  'reverb',
  'volume',
  'mute',
  'solo',
  'audition',
] as const;
export type TombstoneControl = (typeof TOMBSTONE_CONTROLS)[number];

const SLOT_DEPTH = 0.105;
const REVERB_HANDLE_WIDTH = 0.15;
/** Fader handle size; its back sits on the front face. */
export const HANDLE_WIDTH = 0.34;
export const HANDLE_HEIGHT = 0.14;
export const HANDLE_DEPTH = 0.13;
/** Seat well under each button, and the button block that moves in it. */
export const SEAT_WELL_MARGIN = 0.014;
export const SEAT_WELL_DEPTH = 0.02;
export const SEAT_BUTTON_DEPTH = 0.06;
/** Centre z of a cap at rest. Its sides slide into the well when pressed. */
export const SEAT_REST_Z = SEAT_WELL_DEPTH + 0.002;

/** Dark slate inside the fader recess. */
const SLOT_FLOOR_COLOR = 0x211e26;
const SLOT_ROUGHNESS = 0.95;

/** Contact-shadow alpha texture size and peak opacity. */
export const SHADOW_TEXTURE_SIZE = 32;
export const SHADOW_OPACITY = 0.55;

/* Small z steps that keep coplanar layers apart. */
const Z_TITLE = 0.004;
const Z_BODY_SHADOW = 0.004;

export interface TombstoneSeats {
  readonly mute: THREE.Mesh;
  readonly solo: THREE.Mesh;
  readonly audition: THREE.Mesh;
}

export interface TombstoneView {
  readonly channel: CritterType;
  readonly layout: TombstoneLayout;
  /** Root group; place it in the UI_Scene by position only (rotation stays 0). */
  readonly root: THREE.Group;
  /** Body-local frame on top of the plinth; parent of every face control. */
  readonly face: THREE.Group;
  readonly body: THREE.Mesh;
  readonly plinth: THREE.Mesh;
  readonly handle: THREE.Mesh;
  readonly seats: TombstoneSeats;
  readonly pin: THREE.Mesh;
  readonly reverbHandle: THREE.Mesh;
  /** Fader travel in world units (handle centre from Level 0 to Level 1). */
  readonly travel: number;
  /** Move and recolour existing meshes from one frame's visual state; allocates nothing. */
  applyState(view: ChannelVisual): void;
  /** World-space anchor of each control, keyed by `${channel}:${control}`. */
  anchors(): ReadonlyMap<string, Anchor3>;
  /** Free this view's own geometries and materials and detach it; shared resources stay. */
  dispose(): void;
}

interface TombstoneShared {
  readonly floor: THREE.MeshStandardMaterial;
  readonly grass: THREE.MeshStandardMaterial;
  readonly shadowTexture: THREE.DataTexture;
  readonly shadow: THREE.MeshBasicMaterial;
}

let shared: TombstoneShared | null = null;

/** RGBA bytes of a soft round shadow: black, alpha falling from the centre to 0 at the rim. */
export function radialShadowPixels(size: number): Uint8Array<ArrayBuffer> {
  const n = Math.max(1, Math.floor(size));
  const pixels = new Uint8Array(n * n * 4);
  const c = (n - 1) / 2;
  const radius = Math.max(c, 0.5);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const d = Math.hypot(x - c, y - c) / radius;
      const fall = d >= 1 ? 0 : (1 - d) * (1 - d);
      pixels[(y * n + x) * 4 + 3] = Math.round(fall * 255);
    }
  }
  return pixels;
}

function getShared(): TombstoneShared {
  if (shared) return shared;
  const shadowTexture = new THREE.DataTexture(
    radialShadowPixels(SHADOW_TEXTURE_SIZE),
    SHADOW_TEXTURE_SIZE,
    SHADOW_TEXTURE_SIZE,
  );
  shadowTexture.magFilter = THREE.LinearFilter;
  shadowTexture.minFilter = THREE.LinearFilter;
  shadowTexture.needsUpdate = true;
  shared = {
    floor: new THREE.MeshStandardMaterial({ color: SLOT_FLOOR_COLOR, roughness: SLOT_ROUGHNESS }),
    grass: new THREE.MeshStandardMaterial({
      vertexColors: true,
      side: THREE.DoubleSide,
      roughness: 1,
    }),
    shadowTexture,
    shadow: new THREE.MeshBasicMaterial({
      map: shadowTexture,
      transparent: true,
      opacity: SHADOW_OPACITY,
      depthWrite: false,
    }),
  };
  return shared;
}

/** Dispose the slot materials and contact-shadow texture/material shared by all views. */
export function disposeTombstoneShared(): void {
  if (!shared) return;
  const { floor, grass, shadowTexture, shadow } = shared;
  shared = null;
  floor.dispose();
  grass.dispose();
  shadow.dispose();
  shadowTexture.dispose();
}

/** Offset of the momentary press on `control`, or 0 when none is in motion. */
function pressFor(view: ChannelVisual, control: string): number {
  const presses = view.presses;
  for (let i = 0; i < presses.length; i++) {
    const press = presses[i];
    if (press && press.control === control) {
      const offset = press.offset;
      return Number.isFinite(offset) ? Math.max(-PRESS_DEPTH, Math.min(0, offset)) : 0;
    }
  }
  return 0;
}

/** A seat offset from the visual state, clamped to the seat's travel. */
function seatValue(offset: number): number {
  return Number.isFinite(offset) ? Math.max(-SEAT_DEPTH, Math.min(0, offset)) : 0;
}

/** Build the Tombstone_View for `channel` with the shared `layout`. */
export function createTombstoneView(
  channel: CritterType,
  layout: TombstoneLayout = TOMBSTONE_LAYOUT,
): TombstoneView {
  const stone = getStoneMaterials();
  const common = getShared();
  const accent = CHANNEL_ACCENTS[channel];

  // Per-view resources, all freed by dispose().
  const box = new RoundedBoxGeometry(1, 1, 1, 2, 0.14);
  const plane = new THREE.PlaneGeometry(1, 1);
  const pinGeometry = new THREE.SphereGeometry(1, 16, 12);
  const gripGeometry = new RoundedBoxGeometry(HANDLE_WIDTH, HANDLE_HEIGHT, HANDLE_DEPTH, 2, 0.03);
  const grassGeometry = createPlinthGrass(accent);
  const pinMaterial = new THREE.MeshStandardMaterial({
    color: accent,
    emissive: accent,
    emissiveIntensity: 0,
    roughness: 0.6,
    metalness: 0,
  });

  const root = new THREE.Group();
  root.name = `tombstone:${channel}`;
  const face = new THREE.Group();
  face.position.set(
    TOMBSTONE_BODY_ON_PLINTH.x,
    TOMBSTONE_BODY_ON_PLINTH.y,
    TOMBSTONE_BODY_ON_PLINTH.z,
  );
  root.add(face);

  const plinth = new THREE.Mesh(getPlinthGeometry(), stone.perimeter);
  plinth.name = 'plinth';
  plinth.receiveShadow = true;
  const plinthCap = new THREE.Mesh(getPlinthGeometry(), stone.body);
  plinthCap.name = 'plinth-cap';
  plinthCap.position.set(0, 0.115, 0.023);
  plinthCap.scale.set(0.95, 0.52, 0.88);
  plinthCap.castShadow = true;
  plinthCap.receiveShadow = true;
  const grass = new THREE.Mesh(grassGeometry, common.grass);
  grass.name = 'plinth-grass';
  grass.receiveShadow = true;
  root.add(plinth, plinthCap, grass);

  const fader = layout.fader;
  const travel = fader.travel;
  const floorW = fader.width;
  const floorH = travel + HANDLE_HEIGHT + 0.1;
  const floorY = fader.y + travel / 2;
  const octaveWell = {
    ...layout.octave,
    x: layout.octave.x + layout.octave.w * 0.26,
    w: layout.octave.w * 0.48,
    h: layout.octave.h * 0.85,
  };
  const buttonRects = [layout.mute, layout.solo, layout.audition];
  const carved = createCarvedSlate(channel.toUpperCase(), layout.titlePlate, accent);
  const slab = createTombstoneFaceGeometry([
    { x: fader.x, y: floorY, w: floorW, h: floorH },
    layout.instrument,
    octaveWell,
    { ...layout.reverb, w: layout.reverb.w + REVERB_HANDLE_WIDTH },
    ...buttonRects.map((r) => ({
      ...r,
      w: r.w + 2 * SEAT_WELL_MARGIN,
      h: r.h + 2 * SEAT_WELL_MARGIN,
    })),
  ]);
  const body = new THREE.Mesh(slab, [carved.material, stone.slabEdges]);
  body.name = 'body';
  body.castShadow = true;
  body.receiveShadow = true;
  const backing = new THREE.Mesh(getTombstoneBodyGeometry(), common.floor);
  backing.name = 'backing';
  backing.position.z = -SLOT_DEPTH;
  backing.receiveShadow = true;
  face.add(backing, body);

  /** A scaled unit box whose back face lies on `z0` and front face on `z0 + d`. */
  const addBox = (
    name: string,
    material: THREE.Material,
    x: number,
    y: number,
    w: number,
    h: number,
    d: number,
    z0: number,
  ): THREE.Mesh => {
    const mesh = new THREE.Mesh(box, material);
    mesh.name = name;
    mesh.position.set(x, y, z0 + d / 2);
    mesh.scale.set(w, h, d);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    face.add(mesh);
    return mesh;
  };
  const addPlane = (
    name: string,
    material: THREE.Material,
    parent: THREE.Object3D,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
  ): THREE.Mesh => {
    const mesh = new THREE.Mesh(plane, material);
    mesh.name = name;
    mesh.position.set(x, y, z);
    mesh.scale.set(w, h, 1);
    parent.add(mesh);
    return mesh;
  };

  const title = layout.titlePlate;
  for (const [name, well] of [
    ['instrument-inset', layout.instrument],
    ['octave-inset', octaveWell],
    ...buttonRects.map((r) => ['button-inset', r] as const),
  ] as const) {
    const base = addPlane(
      name,
      stone.inset,
      face,
      well.x,
      well.y,
      -0.06,
      well.w + 0.07,
      well.h + 0.07,
    );
    base.receiveShadow = true;
  }
  const rv = layout.reverb;
  addBox('level-rail', stone.rail, fader.x, floorY, 0.048, floorH * 0.93, 0.018, -0.084);
  addBox(
    'reverb-rail',
    stone.rail,
    rv.x,
    rv.y,
    rv.w + REVERB_HANDLE_WIDTH * 0.64,
    0.021,
    0.012,
    -0.062,
  );
  const reverbHandle = addBox(
    'reverb-handle',
    stone.grip,
    rv.x - rv.w / 2,
    rv.y,
    REVERB_HANDLE_WIDTH,
    0.12,
    0.085,
    -0.015,
  );

  const handle = new THREE.Mesh(gripGeometry, stone.grip);
  handle.name = 'handle';
  handle.position.set(fader.x, fader.y, HANDLE_DEPTH / 2 - 0.022);
  handle.castShadow = true;
  handle.receiveShadow = true;
  face.add(handle);
  addPlane('handle-notch', common.floor, handle, 0, 0, HANDLE_DEPTH / 2 + 0.001, 0.17, 0.018);
  for (let i = 0; i <= 4; i++) {
    addPlane(
      'fader-tick',
      stone.grip,
      face,
      fader.x + floorW / 2 + 0.09,
      fader.y + (i * travel) / 4,
      Z_TITLE,
      i % 2 === 0 ? 0.074 : 0.045,
      0.016,
    );
  }

  // Button caps drop into the openings cut in the slab.
  const seat = (name: TombstoneControl, r: FaceRect): THREE.Mesh => {
    const mesh = addBox(name, stone.writing, r.x, r.y, r.w, r.h, SEAT_BUTTON_DEPTH, 0);
    mesh.position.z = SEAT_REST_Z;
    return mesh;
  };
  const seats: TombstoneSeats = {
    mute: seat('mute', layout.mute),
    solo: seat('solo', layout.solo),
    audition: seat('audition', layout.audition),
  };

  // Pin: a flattened accent peg in the head.
  const pin = new THREE.Mesh(pinGeometry, pinMaterial);
  pin.name = 'pin';
  const pr = layout.pin.radius;
  pin.position.set(layout.pin.x, layout.pin.y, pr * 0.4);
  pin.scale.set(pr, pr, pr * 0.85);
  pin.castShadow = true;
  pin.receiveShadow = true;
  face.add(pin);

  // Contact shadows at the base: on the body where it meets the plinth, and behind the plinth.
  addPlane(
    'shadow-body-base',
    common.shadow,
    face,
    0,
    0,
    Z_BODY_SHADOW,
    TOMBSTONE_BODY_WIDTH * 0.96,
    0.16,
  );
  addPlane(
    'shadow-ground',
    common.shadow,
    root,
    0,
    0.02,
    -PLINTH_TOTAL_DEPTH - 0.005,
    PLINTH_WIDTH * 1.35,
    0.3,
  );

  // `volume` uses the centre of the whole slot.
  const wellPad = SEAT_WELL_MARGIN;
  const grow = (r: FaceRect, pad: number): FaceRect => ({
    x: r.x,
    y: r.y,
    w: r.w + 2 * pad,
    h: r.h + 2 * pad,
  });
  const controlRects: Readonly<Record<TombstoneControl, FaceRect>> = {
    title,
    instrument: layout.instrument,
    octave: layout.octave,
    reverb: layout.reverb,
    volume: { x: fader.x, y: floorY, w: HANDLE_WIDTH, h: floorH },
    mute: grow(layout.mute, wellPad),
    solo: grow(layout.solo, wellPad),
    audition: grow(layout.audition, wellPad),
  };

  // Anchor points (front centre of each control) in the face frame.
  const anchorZ: Readonly<Record<TombstoneControl, number>> = {
    title: Z_TITLE,
    instrument: 0,
    octave: 0,
    reverb: 0.07,
    volume: HANDLE_DEPTH,
    mute: SEAT_REST_Z + SEAT_BUTTON_DEPTH / 2,
    solo: SEAT_REST_Z + SEAT_BUTTON_DEPTH / 2,
    audition: SEAT_REST_Z + SEAT_BUTTON_DEPTH / 2,
  };
  const scratch = new THREE.Vector3();
  let disposed = false;

  function applyState(view: ChannelVisual): void {
    if (disposed) return;
    handle.position.y = fader.y + levelToHandle(view.level, travel);
    reverbHandle.position.x = rv.x - rv.w / 2 + levelToHandle(view.reverbSend, rv.w);
    seats.mute.position.z = SEAT_REST_Z + seatValue(view.muteSeat) + pressFor(view, 'mute');
    seats.solo.position.z = SEAT_REST_Z + seatValue(view.soloSeat) + pressFor(view, 'solo');
    seats.audition.position.z = SEAT_REST_Z + pressFor(view, 'audition');
    seats.mute.material = view.muted ? stone.perimeter : stone.inset;
    seats.solo.material = view.solo ? stone.perimeter : stone.inset;
    const lit = view.pin;
    pinMaterial.emissiveIntensity = Number.isFinite(lit) ? Math.max(0, Math.min(1, lit)) : 0;
  }

  function anchors(): ReadonlyMap<string, Anchor3> {
    face.updateWorldMatrix(true, false);
    const out = new Map<string, Anchor3>();
    for (const control of TOMBSTONE_CONTROLS) {
      const r = controlRects[control];
      scratch.set(r.x, r.y, anchorZ[control]).applyMatrix4(face.matrixWorld);
      out.set(channelControlId(channel, control), { x: scratch.x, y: scratch.y, z: scratch.z });
    }
    return out;
  }

  function dispose(): void {
    if (disposed) return;
    disposed = true;
    root.removeFromParent();
    box.dispose();
    gripGeometry.dispose();
    slab.dispose();
    carved.dispose();
    grassGeometry.dispose();
    plane.dispose();
    pinGeometry.dispose();
    pinMaterial.dispose();
  }

  return {
    channel,
    layout,
    root,
    face,
    body,
    plinth,
    handle,
    seats,
    pin,
    reverbHandle,
    travel,
    applyState,
    anchors,
    dispose,
  };
}
