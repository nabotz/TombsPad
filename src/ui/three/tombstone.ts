/**
 * Tombstone_View: one channel's tombstone in the HUD_3D UI_Scene (task 6.4).
 *
 * Builds a plinth and a headstone body from the shared geometry and stone materials (tasks
 * 6.1, 6.2), then adds on the front face: a fader slot (stone lip, inner walls, a floor darker
 * than the lip) with a handle placed by `levelToHandle`, the Instrument/Octave/Reverb plates,
 * the Mute/Solo/Audition seats placed by `buttonPress` offsets, a Pin in the channel accent,
 * a writing plate for the engraved name, a focus marker in the accent, and contact-shadow
 * planes at the base and at the slot corners.
 *
 * Frames (world units, see `tombstoneGeometry.ts`):
 * - `root` is the bottom-centre of the plinth front face; the plinth mesh sits at its origin.
 * - `face` sits at `TOMBSTONE_BODY_ON_PLINTH` and is the body's local frame: base on y = 0,
 *   front face on z = 0, stone towards -z. `TOMBSTONE_LAYOUT` is given in this frame.
 * Every object has rotation 0 on every axis, so the view faces the UI_Camera straight on
 * (Requirement 7.6). Shapes come from unit geometries scaled per mesh, never rotated.
 *
 * Resources: the body/plinth geometry and the stone materials are shared and are not
 * disposed here. Each view owns one unit box, one unit plane, one Pin sphere, the Pin
 * material and the focus material, freed by `dispose()`. The slot floor and wall materials
 * and the contact-shadow texture/material are shared by all views, built on first use and
 * freed by `disposeTombstoneShared()`. Nothing THREE is created at import time.
 *
 * `applyState` only writes numbers, booleans and existing material references, so it
 * allocates nothing per frame (Requirement 21.3).
 * Requirements 7.4, 7.5, 7.6, 7.7, 8.6, 9.1, 9.2, 9.6, 9.7, 9.11, 9.12, 21.3.
 */

import * as THREE from 'three';
import type { CritterType } from '../../core/model/index.js';
import { levelToHandle } from './faderMap.js';
import { PRESS_DEPTH, SEAT_DEPTH } from './buttonPress.js';
import type { Anchor3 } from './overlayProject.js';
import { getStoneMaterials } from './stoneMaterial.js';
import {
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
  /** Width of the slot floor between the inner walls. */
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
 * Pin in the head, Instrument/Octave/Reverb stacked below them, the fader in the middle and
 * Mute/Solo/Audition in one row at the base. Body is 1 wide and 2.94 tall. The title plate
 * keeps the 4:1 aspect of `ENGRAVING_ASPECT` in `engraving.ts`.
 */
export const TOMBSTONE_LAYOUT: TombstoneLayout = {
  titlePlate: { x: 0, y: 2.45, w: 0.72, h: 0.18 },
  pin: { x: 0, y: 2.72, radius: 0.045 },
  instrument: { x: 0, y: 2.2, w: 0.8, h: 0.16 },
  octave: { x: 0, y: 1.99, w: 0.8, h: 0.14 },
  reverb: { x: 0, y: 1.8, w: 0.8, h: 0.12 },
  fader: { x: 0, y: 0.5, travel: 0.95, width: 0.1 },
  mute: { x: -0.3, y: 0.24, w: 0.22, h: 0.14 },
  solo: { x: 0, y: 0.24, w: 0.22, h: 0.14 },
  audition: { x: 0.3, y: 0.24, w: 0.22, h: 0.14 },
};

/** Control names of one tombstone; ids are `${channel}:${control}` (`channelControlId`). */
export const TOMBSTONE_CONTROLS = [
  'instrument',
  'octave',
  'reverb',
  'volume',
  'mute',
  'solo',
  'audition',
] as const;
export type TombstoneControl = (typeof TOMBSTONE_CONTROLS)[number];

/** Height of raised plates (Instrument, Octave, Reverb) above the face. */
export const PLATE_DEPTH = 0.03;
/** Fader slot: lip ring width, inner wall width and height of lip and walls above the face. */
export const SLOT_LIP_WIDTH = 0.035;
export const SLOT_WALL_WIDTH = 0.015;
export const SLOT_DEPTH = 0.05;
/** Fader handle size; its centre sits half its depth in front of the lip. */
export const HANDLE_WIDTH = 0.24;
export const HANDLE_HEIGHT = 0.08;
export const HANDLE_DEPTH = 0.05;
/** Seat well under each button, and the button block that moves in it. */
export const SEAT_WELL_MARGIN = 0.02;
export const SEAT_WELL_DEPTH = 0.02;
export const SEAT_BUTTON_DEPTH = 0.06;
/** Centre z of a button block at rest: its back sits on the well (deeper than any press). */
export const SEAT_REST_Z = SEAT_WELL_DEPTH + SEAT_BUTTON_DEPTH / 2 + 0.01;
/** Focus marker margin around the focused control. */
export const FOCUS_MARGIN = 0.03;

/** Slot floor and wall colours: both darker than the lip's dark slate `0x3b3944` (9.1). */
export const SLOT_FLOOR_COLOR = 0x16141b;
export const SLOT_WALL_COLOR = 0x26232c;
const SLOT_ROUGHNESS = 0.95;

/** Contact-shadow alpha texture size and peak opacity. */
export const SHADOW_TEXTURE_SIZE = 32;
export const SHADOW_OPACITY = 0.55;

/* Small z steps that keep coplanar layers apart. */
const Z_FOCUS = 0.004;
const Z_FLOOR = 0.008;
const Z_CORNER_SHADOW = 0.01;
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
  /** Writing plane for the engraved name; swap its material for the Engraving_Mask. */
  readonly titlePlate: THREE.Mesh;
  readonly instrument: THREE.Mesh;
  readonly octave: THREE.Mesh;
  readonly reverb: THREE.Mesh;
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
  readonly wall: THREE.MeshStandardMaterial;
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
  const slotMaterial = (color: number) =>
    new THREE.MeshStandardMaterial({ color, roughness: SLOT_ROUGHNESS, metalness: 0 });
  const shadowTexture = new THREE.DataTexture(
    radialShadowPixels(SHADOW_TEXTURE_SIZE),
    SHADOW_TEXTURE_SIZE,
    SHADOW_TEXTURE_SIZE,
  );
  shadowTexture.magFilter = THREE.LinearFilter;
  shadowTexture.minFilter = THREE.LinearFilter;
  shadowTexture.needsUpdate = true;
  shared = {
    floor: slotMaterial(SLOT_FLOOR_COLOR),
    wall: slotMaterial(SLOT_WALL_COLOR),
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
  const { floor, wall, shadowTexture, shadow } = shared;
  shared = null;
  floor.dispose();
  wall.dispose();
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
  const box = new THREE.BoxGeometry(1, 1, 1);
  const plane = new THREE.PlaneGeometry(1, 1);
  const pinGeometry = new THREE.SphereGeometry(1, 16, 12);
  const pinMaterial = new THREE.MeshStandardMaterial({
    color: accent,
    emissive: accent,
    emissiveIntensity: 0,
    roughness: 0.6,
    metalness: 0,
  });
  const focusMaterial = new THREE.MeshBasicMaterial({
    color: accent,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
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
  root.add(plinth);
  const body = new THREE.Mesh(getTombstoneBodyGeometry(), stone.body);
  body.name = 'body';
  face.add(body);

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

  // Name plate and the three menu/knob plates, at the same place on every tombstone.
  const title = layout.titlePlate;
  const titlePlate = addPlane(
    'title',
    stone.writing,
    face,
    title.x,
    title.y,
    Z_TITLE,
    title.w,
    title.h,
  );
  const plate = (name: TombstoneControl, r: FaceRect): THREE.Mesh =>
    addBox(name, stone.writing, r.x, r.y, r.w, r.h, PLATE_DEPTH, 0);
  const instrument = plate('instrument', layout.instrument);
  const octave = plate('octave', layout.octave);
  const reverb = plate('reverb', layout.reverb);

  // Fader slot: floor (darkest), inner walls (dark) and lip ring (perimeter stone).
  const fader = layout.fader;
  const travel = fader.travel;
  const floorW = fader.width;
  const floorH = travel + HANDLE_HEIGHT + 0.04;
  const floorY = fader.y + travel / 2;
  addPlane('slot-floor', common.floor, face, fader.x, floorY, Z_FLOOR, floorW, floorH);
  /** Four boxes framing an `inW` x `inH` opening centred on the slot, `band` wide, `d` high. */
  const ring = (
    prefix: string,
    material: THREE.Material,
    inW: number,
    inH: number,
    band: number,
    d: number,
  ) => {
    const sideX = (inW + band) / 2;
    const endY = (inH + band) / 2;
    addBox(`${prefix}-left`, material, fader.x - sideX, floorY, band, inH + 2 * band, d, 0);
    addBox(`${prefix}-right`, material, fader.x + sideX, floorY, band, inH + 2 * band, d, 0);
    addBox(`${prefix}-bottom`, material, fader.x, floorY - endY, inW, band, d, 0);
    addBox(`${prefix}-top`, material, fader.x, floorY + endY, inW, band, d, 0);
  };
  // Walls stop short of the lip so the step from lip to wall to floor reads from the front.
  ring('slot-wall', common.wall, floorW, floorH, SLOT_WALL_WIDTH, SLOT_DEPTH * 0.6);
  ring(
    'slot-lip',
    stone.perimeter,
    floorW + 2 * SLOT_WALL_WIDTH,
    floorH + 2 * SLOT_WALL_WIDTH,
    SLOT_LIP_WIDTH,
    SLOT_DEPTH,
  );

  const handle = addBox(
    'handle',
    stone.body,
    fader.x,
    fader.y,
    HANDLE_WIDTH,
    HANDLE_HEIGHT,
    HANDLE_DEPTH,
    SLOT_DEPTH,
  );

  // Contact shadows in the four slot corners, on the floor (Requirement 8.6).
  const corner = floorW * 0.9;
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      addPlane(
        'shadow-slot-corner',
        common.shadow,
        face,
        fader.x + (sx * floorW) / 2,
        floorY + (sy * floorH) / 2,
        Z_CORNER_SHADOW,
        corner,
        corner,
      );
    }
  }

  // Button seats at the base: a perimeter-stone well and a button block that sinks into it.
  const seat = (name: TombstoneControl, r: FaceRect): THREE.Mesh => {
    addBox(
      `${name}-well`,
      stone.perimeter,
      r.x,
      r.y,
      r.w + 2 * SEAT_WELL_MARGIN,
      r.h + 2 * SEAT_WELL_MARGIN,
      SEAT_WELL_DEPTH,
      0,
    );
    const mesh = addBox(name, stone.body, r.x, r.y, r.w, r.h, SEAT_BUTTON_DEPTH, 0);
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
  pin.position.set(layout.pin.x, layout.pin.y, pr * 0.2);
  pin.scale.set(pr, pr, pr * 0.5);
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

  // Focus marker: an accent frame behind the focused control, hidden when nothing has focus.
  const focus = addPlane('focus', focusMaterial, face, 0, 0, Z_FOCUS, 1, 1);
  focus.visible = false;

  // Focus target rectangle per control; `volume` frames the whole slot.
  const slotOuterW = floorW + 2 * (SLOT_WALL_WIDTH + SLOT_LIP_WIDTH);
  const slotOuterH = floorH + 2 * (SLOT_WALL_WIDTH + SLOT_LIP_WIDTH);
  const wellPad = SEAT_WELL_MARGIN;
  const grow = (r: FaceRect, pad: number): FaceRect => ({
    x: r.x,
    y: r.y,
    w: r.w + 2 * pad,
    h: r.h + 2 * pad,
  });
  const focusRects: Readonly<Record<TombstoneControl, FaceRect>> = {
    instrument: layout.instrument,
    octave: layout.octave,
    reverb: layout.reverb,
    volume: { x: fader.x, y: floorY, w: slotOuterW, h: slotOuterH },
    mute: grow(layout.mute, wellPad),
    solo: grow(layout.solo, wellPad),
    audition: grow(layout.audition, wellPad),
  };

  // Anchor points (front centre of each control) in the face frame.
  const anchorZ: Readonly<Record<TombstoneControl, number>> = {
    instrument: PLATE_DEPTH,
    octave: PLATE_DEPTH,
    reverb: PLATE_DEPTH,
    volume: SLOT_DEPTH,
    mute: SEAT_REST_Z + SEAT_BUTTON_DEPTH / 2,
    solo: SEAT_REST_Z + SEAT_BUTTON_DEPTH / 2,
    audition: SEAT_REST_Z + SEAT_BUTTON_DEPTH / 2,
  };
  const scratch = new THREE.Vector3();
  let disposed = false;

  function applyState(view: ChannelVisual): void {
    if (disposed) return;
    handle.position.y = fader.y + levelToHandle(view.level, travel);
    seats.mute.position.z = SEAT_REST_Z + seatValue(view.muteSeat) + pressFor(view, 'mute');
    seats.solo.position.z = SEAT_REST_Z + seatValue(view.soloSeat) + pressFor(view, 'solo');
    seats.audition.position.z = SEAT_REST_Z + pressFor(view, 'audition');
    octave.material = view.octaveDisabled ? stone.perimeter : stone.writing;
    const lit = view.pin;
    pinMaterial.emissiveIntensity = Number.isFinite(lit) ? Math.max(0, Math.min(1, lit)) : 0;

    const name = view.focused;
    const r = name === null ? undefined : (focusRects as Readonly<Record<string, FaceRect>>)[name];
    if (r === undefined) {
      focus.visible = false;
    } else {
      focus.visible = true;
      focus.position.x = r.x;
      focus.position.y = r.y;
      focus.scale.x = r.w + 2 * FOCUS_MARGIN;
      focus.scale.y = r.h + 2 * FOCUS_MARGIN;
    }
  }

  function anchors(): ReadonlyMap<string, Anchor3> {
    face.updateWorldMatrix(true, false);
    const out = new Map<string, Anchor3>();
    for (const control of TOMBSTONE_CONTROLS) {
      const r = focusRects[control];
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
    plane.dispose();
    pinGeometry.dispose();
    pinMaterial.dispose();
    focusMaterial.dispose();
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
    titlePlate,
    instrument,
    octave,
    reverb,
    travel,
    applyState,
    anchors,
    dispose,
  };
}
