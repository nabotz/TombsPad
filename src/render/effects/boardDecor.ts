/**
 * boardDecor.ts
 * Graveyard set dressing around the TombsPad board (Part B, visual-polish PR 4, optional).
 *
 * Seen straight down through Canvas's orthographic camera, the board sits inside a weathered
 * stone kerb that carries a low iron railing, on dark mossy ground. Outside the frame the margins
 * hold a small cemetery: rows of leaning headstones (rounded slabs, crosses, small obelisks) over
 * grave mounds, a few dead trees, grave candles, fireflies, faint fog wisps, and a pale moon glow
 * near one of the trees.
 *
 * Draw calls: one mesh per geometry, nine in all, and a layer with nothing visible is hidden.
 * Triangles: the always-visible frame draws about 3.7k. Hidden pool slots are never drawn, so a
 * 16:9 window draws about 8k in all and the widest window Canvas can fit (board height on screen,
 * any width) about 18k, inside a 20k budget.
 *   boardDecor-ground    Mesh           dark ground plane with a procedural dirt / moss texture
 *   boardDecor-frame     InstancedMesh  kerb stones, corner stones, iron posts, pickets, rails
 *   boardDecor-slab      InstancedMesh  rounded-slab headstones
 *   boardDecor-cross     InstancedMesh  cross headstones (some fallen flat)
 *   boardDecor-obelisk   InstancedMesh  small obelisks on a stepped plinth
 *   boardDecor-mound     InstancedMesh  grave mounds
 *   boardDecor-tree      InstancedMesh  dead-tree trunk and branch segments
 *   boardDecor-fog       InstancedMesh  additive fog wisps (noisy soft quads)
 *   boardDecor-glow      InstancedMesh  additive fireflies, grave candles and the moon glow
 * All of them hang under one Group named 'boardDecor'.
 *
 * Rules every piece follows (Requirement 11):
 * - Every position comes from the grid size and a fixed integer hash of the item's indices. No
 *   Date, Math.random or timer, so two builds are identical.
 * - Every piece that reaches y >= 0 lies outside the board rectangle [-w/2, w/2] x [-h/2, h/2]
 *   on XZ. The frame starts FRAME_GAP outside the board edge and ends within FRAME_OUTER of it;
 *   margin items stay at least MARGIN_INNER from it. Only the ground plane spans the board, at
 *   y = GROUND_Y, under the cells.
 * - Every mesh has a no-op raycast, so the decoration never takes a pointer hit (Canvas only
 *   raycasts its own cells anyway).
 * - Nothing blooms while idle (threshold 1.0). The lit pieces share one MeshStandardMaterial whose
 *   albedo is the instance colour; each stays far below IDLE_LIMIT under DEFAULT_LIGHTING (the
 *   brightest, a pale headstone, has an estimateLitUpperBound luminance of about 0.15). The
 *   ground is unlit and dark (texel luminance at most about 0.06). Fog and glows are additive,
 *   with fixed peaks (fog 0.032, fireflies 0.26, candles 0.2, moon 0.024 + 0.05), so even a stack
 *   of them over a headstone stays below IDLE_LIMIT.
 *
 * Layout. The margin items form a fixed pool in four bands (left, right, top, bottom) that reach
 * POOL_REACH larger-half-sides from the board centre (30 units for a 16 x 16 board). Each item
 * records its XZ footprint. layout(frustum) marks an item visible iff its footprint lies inside
 * the frustum rect, then copies the visible slots of each layer to the front of its instance
 * buffers and sets count, so hidden items cost no triangles and layout never allocates. A wide
 * window shows more of the side bands, a tall one more of the top and bottom bands. Until the
 * first layout call no margin item is shown; the frame and ground always are.
 *
 * Camera mapping. Canvas's camera looks straight down from (0, 10, 0) with screen right = world +x
 * and screen up = world -z (its lookAt runs before camera.up is set, so three falls back to
 * that basis). So the frustum rect covers world x in [left, right] and z in [-top, -bottom].
 * Canvas fits the board exactly on the shorter axis (CAMERA_HALF_EXTENT 8), so the frame and
 * margins on that axis lie just off screen.
 *
 * Wiring (startApp, task 9.3):
 *
 *   const decor = createBoardDecor(scene, { width: grid.width, height: grid.height });
 *   decor.layout(camera);                         // once, then from canvas.onResize
 */

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { linearLuminance } from './noteGlow.js';

export interface BoardDecor {
  /** Show margin items inside the frustum rect, hide the rest. Called from canvas.onResize. */
  layout(frustum: { left: number; right: number; top: number; bottom: number }): void;
  dispose(): void;
}

// ---------------------------------------------------------------------------
// Placement constants (world units; a cell is 1)
// ---------------------------------------------------------------------------

/** Gap between the board edge and the inner face of the frame, so no frame piece touches a cell. */
const FRAME_GAP = 0.02;

/** Nominal width of the stone kerb. Stones vary from 0.25 to 0.29. */
const KERB_WIDTH = 0.3;

/** Outer limit of every frame piece, measured from the board edge. */
const FRAME_OUTER = 0.36;

/** Mortar joint between kerb stones; the ground shows through it. */
const KERB_JOINT = 0.035;

/** Bottom of every kerb stone, sunk just under the ground. */
const KERB_BOTTOM = -0.03;

/** Iron post spacing along each side of the frame, and picket spacing between posts. */
const FENCE_POST_SPACING = 2;
const FENCE_PICKET_SPACING = 0.34;

/** Margin items keep at least this distance from the board edge: the frame plus a clear strip. */
const MARGIN_INNER = FRAME_OUTER + 0.3;

/**
 * The margin pool reaches this many larger-half-sides from the board centre: 30 units for a 16 x 16
 * board, enough for a 3.75:1 window. layout() hides whatever the frustum does not hold.
 */
const POOL_REACH = 3.75;

/** Grave lattice cell: across (x) and along the grave (z, headstone toward -z). */
const GRAVE_CELL_X = 1.4;
const GRAVE_CELL_Z = 2.0;

/** Share of grave lattice cells that hold a grave. */
const GRAVE_CHANCE = 0.62;

/** Share of outer grave cells that grow an extra dead tree (besides one fixed tree per band). */
const TREE_CHANCE = 0.05;

/** Share of grave-free lattice cells with a firefly. */
const FIREFLY_CHANCE = 0.5;

/** Fog lattice cell: outward from the board, and across the band (the wisps' long axis). */
const FOG_CELL_OUT = 2.4;
const FOG_CELL_ACROSS = 3.6;

/** Share of fog lattice cells that hold a wisp. */
const FOG_CHANCE = 0.62;

/** Headstone base and mound centre along the grave's own z. */
const HEADSTONE_Z = -0.5;
const MOUND_Z = 0.22;

/** World y of the ground plane, just under the cells (y = 0). */
const GROUND_Y = -0.02;

/** Ground texture: texels per side, and the world size one texture tile covers. */
const GROUND_TEXTURE_SIZE = 256;
const GROUND_TILE = 9;

/** Fog texture texels per side. */
const FOG_TEXTURE_SIZE = 128;

/** Glow falloff texture texels per side. Odd, so one texel centre holds the full 1.0. */
const GLOW_TEXTURE_SIZE = 65;

/** Moon glow candidates (halo diameter), largest first; layout shows the first that fits. */
const MOON_SIDE_SIZES = [4.6, 3.6, 2.6] as const;
const MOON_END_SIZES = [3.0, 2.2] as const;

/** World y of the moon glow, just above the ground so stones and mounds stand in it. */
const MOON_Y = 0.012;

/** Fixed trees and the moon sit this far along the band from the board centre, as a share. */
const LANDMARK_SPREAD = 0.6;

// ---------------------------------------------------------------------------
// Colours. Opaque pieces are albedo (sRGB hex) lit by DEFAULT_LIGHTING; glows are additive peaks.
// ---------------------------------------------------------------------------

const KERB_COLORS = [0x6a6672, 0x5e5a66, 0x67625b, 0x5b6455, 0x716d79] as const;
const IRON_COLOR = 0x1a181e;
const STONE_COLORS = [0x8c8a96, 0x7a778a, 0x6f7a6a, 0x5e5b68, 0x948f86] as const;
const DIRT_COLORS = [0x3b2f2b, 0x332c25, 0x2e3326, 0x43352c] as const;
const BARK_COLOR = 0x3a3442;

/** Ground texture colours, sRGB bytes. */
const GROUND_DIRT = [25, 19, 31] as const;
const GROUND_MOSS = [21, 30, 22] as const;
const GROUND_GRASS = [33, 45, 27] as const;
const GROUND_PEBBLE = [62, 58, 70] as const;

/** Additive colours and their peak linear luminance (centre texel of the map, which is 1.0). */
const FOG_COLOR = 0x9fb0e0;
const FOG_PEAK = 0.032;
const FIREFLY_COLOR = 0xd9ff7a;
const WILL_O_WISP_COLOR = 0x8fe6ff;
const FIREFLY_PEAK = 0.26;
const CANDLE_COLOR = 0xffa040;
const CANDLE_PEAK = 0.2;
const MOON_COLOR = 0xb4c4ff;
const MOON_HALO_PEAK = 0.024;
const MOON_CORE_PEAK = 0.05;

/** Hash salts, one per use, so streams never repeat each other. */
const SALT_KERB = 0x1b873593;
const SALT_CELL = 0x2c1b3c6d;
const SALT_FOG = 0x297a2d39;
const SALT_GROUND = 0x5f356495;
const SALT_FOG_TEXTURE = 0x6a09e667;

// ---------------------------------------------------------------------------
// Deterministic hash (stands in for Math.random)
// ---------------------------------------------------------------------------

function mix32(h: number): number {
  let x = h | 0;
  x ^= x >>> 16;
  x = Math.imul(x, 0x7feb352d);
  x ^= x >>> 15;
  x = Math.imul(x, 0x846ca68b);
  x ^= x >>> 16;
  return x;
}

/** Unsigned 32-bit hash of three integers. */
function hashInt(a: number, b: number, c: number): number {
  let h = mix32(a ^ 0x2545f491);
  h = mix32(h ^ Math.imul(b, 0x9e3779b1));
  h = mix32(h ^ Math.imul(c, 0x85ebca77));
  return h >>> 0;
}

/** Hash of three integers mapped to [0, 1). */
function hash01(a: number, b: number, c: number): number {
  return hashInt(a, b, c) / 4294967296;
}

type Rand = () => number;

/** A fixed sequence of values in [0, 1) for one item, keyed by a salt and three indices. */
function stream(salt: number, a: number, b: number, c: number): Rand {
  const key = hashInt(salt, a, hashInt(b, c, salt));
  let n = 0;
  return () => hash01(key, n++, 0x68e31da4);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.min(Math.max((x - edge0) / (edge1 - edge0), 0), 1);
  return t * t * (3 - 2 * t);
}

function toByte(value: number): number {
  return Math.round(Math.min(Math.max(value, 0), 255));
}

/** Value noise on a lattice of `period` cells across [0, 1), wrapping so the texture tiles. */
function tileNoise(u: number, v: number, period: number, salt: number): number {
  const x = u * period;
  const y = v * period;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const tx = x - x0;
  const ty = y - y0;
  const sx = tx * tx * (3 - 2 * tx);
  const sy = ty * ty * (3 - 2 * ty);
  const i0 = ((x0 % period) + period) % period;
  const j0 = ((y0 % period) + period) % period;
  const i1 = (i0 + 1) % period;
  const j1 = (j0 + 1) % period;
  const upper = lerp(hash01(salt, i0, j0), hash01(salt, i1, j0), sx);
  const lower = lerp(hash01(salt, i0, j1), hash01(salt, i1, j1), sx);
  return lerp(upper, lower, sy);
}

// ---------------------------------------------------------------------------
// Procedural textures (built in code, no image files)
// ---------------------------------------------------------------------------

/** Mipmapped, linearly filtered data texture. */
function dataTexture(data: Uint8Array, size: number): THREE.DataTexture {
  const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Speckled ground, tileable: large patches blend violet-black dirt into deep moss, smaller clumps
 * brighten the moss into grass tufts, every texel gets a little grain, and a few texels are pale
 * pebbles. sRGB bytes (SRGBColorSpace), so the colours read like hex colours do.
 */
function createGroundTexture(): THREE.DataTexture {
  const n = GROUND_TEXTURE_SIZE;
  const data = new Uint8Array(n * n * 4);
  for (let row = 0; row < n; row++) {
    const v = (row + 0.5) / n;
    for (let col = 0; col < n; col++) {
      const u = (col + 0.5) / n;
      const patch =
        0.65 * tileNoise(u, v, 3, SALT_GROUND + 1) + 0.35 * tileNoise(u, v, 7, SALT_GROUND + 2);
      const clump =
        0.55 * tileNoise(u, v, 24, SALT_GROUND + 3) + 0.45 * tileNoise(u, v, 53, SALT_GROUND + 4);
      const grain = hash01(SALT_GROUND + 5, col, row);
      const moss = smoothstep(0.38, 0.66, patch);
      const tuft = smoothstep(0.58, 0.8, clump) * moss;
      const shade = 0.74 + 0.4 * clump + 0.24 * (grain - 0.5);
      const i = (row * n + col) * 4;
      if (hash01(SALT_GROUND + 6, col, row) > 0.9965) {
        const pebble = 0.85 + 0.3 * grain;
        for (let c = 0; c < 3; c++) data[i + c] = toByte(GROUND_PEBBLE[c] * pebble);
      } else {
        for (let c = 0; c < 3; c++) {
          const base = lerp(lerp(GROUND_DIRT[c], GROUND_MOSS[c], moss), GROUND_GRASS[c], tuft);
          data[i + c] = toByte(base * shade);
        }
      }
      data[i + 3] = 255;
    }
  }
  const texture = dataTexture(data, n);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  // Turned off the grid axes, so the tile repeat does not line up with the board.
  texture.center.set(0.5, 0.5);
  texture.rotation = 0.37;
  return texture;
}

/**
 * Fog wisp: a soft round falloff broken up by value noise, so a stretched quad reads as a streak
 * of mist rather than an ellipse. RGB holds the value (0 at the edges, 1 at the brightest texel), alpha is 1, so
 * under additive blending a wisp adds instanceColor x value. Linear data (NoColorSpace).
 */
function createFogTexture(): THREE.DataTexture {
  const n = FOG_TEXTURE_SIZE;
  const values = new Float32Array(n * n);
  let peak = 0;
  for (let row = 0; row < n; row++) {
    const v = (row + 0.5) / n;
    const dy = v * 2 - 1;
    for (let col = 0; col < n; col++) {
      const u = (col + 0.5) / n;
      const dx = u * 2 - 1;
      const body = 1 - smoothstep(0.05, 1, Math.sqrt(dx * dx + dy * dy));
      const noise =
        0.5 * tileNoise(u, v, 4, SALT_FOG_TEXTURE + 1) +
        0.3 * tileNoise(u, v, 9, SALT_FOG_TEXTURE + 2) +
        0.2 * tileNoise(u, v, 19, SALT_FOG_TEXTURE + 3);
      values[row * n + col] = body * body * (0.2 + 0.8 * smoothstep(0.3, 0.8, noise));
      peak = Math.max(peak, values[row * n + col]);
    }
  }
  // Normalised so the brightest texel is 1.0 and FOG_PEAK is the wisp's real peak.
  const data = new Uint8Array(n * n * 4);
  for (let t = 0; t < n * n; t++) {
    const byte = toByte((values[t] / peak) * 255);
    data[t * 4] = byte;
    data[t * 4 + 1] = byte;
    data[t * 4 + 2] = byte;
    data[t * 4 + 3] = 255;
  }
  const texture = dataTexture(data, n);
  texture.colorSpace = THREE.NoColorSpace;
  return texture;
}

/**
 * Glow falloff, the same curve as the note flash: (1 - smoothstep(0, 1, r))^2, 1.0 at the centre
 * texel and 0 from the quad edge on. Linear data (NoColorSpace), alpha 1.
 */
function createGlowTexture(): THREE.DataTexture {
  const n = GLOW_TEXTURE_SIZE;
  const data = new Uint8Array(n * n * 4);
  for (let row = 0; row < n; row++) {
    const dy = ((row + 0.5) / n) * 2 - 1;
    for (let col = 0; col < n; col++) {
      const dx = ((col + 0.5) / n) * 2 - 1;
      const k = 1 - smoothstep(0, 1, Math.sqrt(dx * dx + dy * dy));
      const byte = toByte(k * k * 255);
      const i = (row * n + col) * 4;
      data[i] = byte;
      data[i + 1] = byte;
      data[i + 2] = byte;
      data[i + 3] = 255;
    }
  }
  const texture = dataTexture(data, n);
  texture.colorSpace = THREE.NoColorSpace;
  return texture;
}

// ---------------------------------------------------------------------------
// Geometry (procedural, local origin at the base centre, y up)
// ---------------------------------------------------------------------------

/** Non-indexed, uv-free copy (the lit pieces carry no map), disposing the input. */
function prepare(geometry: THREE.BufferGeometry): THREE.BufferGeometry {
  const flat = geometry.index ? geometry.toNonIndexed() : geometry;
  if (flat !== geometry) geometry.dispose();
  flat.deleteAttribute('uv');
  return flat;
}

/** Merge parts into one geometry; flat shading recomputes one normal per triangle. */
function mergeParts(
  name: string,
  parts: THREE.BufferGeometry[],
  flatShade: boolean,
): THREE.BufferGeometry {
  const prepared = parts.map(prepare);
  const merged: THREE.BufferGeometry | null = mergeGeometries(prepared, false);
  for (const part of prepared) part.dispose();
  if (merged === null) throw new Error(`boardDecor: could not merge the ${name} geometry`);
  if (flatShade) merged.computeVertexNormals();
  return merged;
}

/** Rounded slab: a 0.46-wide body with a half-disc top, 0.73 tall, sunk 0.1 into the ground. */
function createSlabGeometry(): THREE.BufferGeometry {
  const body = new THREE.BoxGeometry(0.46, 0.6, 0.09).translate(0, 0.2, 0);
  // Half cylinder: theta in [-PI/2, PI/2] is the z >= 0 half; rotateX(-PI/2) stands it up (y >= 0)
  // with its axis along z, matching the body's thickness.
  const top = new THREE.CylinderGeometry(0.23, 0.23, 0.09, 10, 1, false, -Math.PI / 2, Math.PI)
    .rotateX(-Math.PI / 2)
    .translate(0, 0.5, 0);
  return mergeParts('slab', [body, top], false);
}

/** Latin cross, 0.72 tall, sunk 0.1 into the ground. */
function createCrossGeometry(): THREE.BufferGeometry {
  const upright = new THREE.BoxGeometry(0.09, 0.82, 0.08).translate(0, 0.31, 0);
  const arm = new THREE.BoxGeometry(0.4, 0.09, 0.08).translate(0, 0.48, 0);
  return mergeParts('cross', [upright, arm], false);
}

/** Obelisk on a two-step plinth with a pyramid tip, 1.24 tall; from above, nested squares. */
function createObeliskGeometry(): THREE.BufferGeometry {
  const plinth = new THREE.BoxGeometry(0.5, 0.18, 0.5).translate(0, 0.07, 0);
  const step = new THREE.BoxGeometry(0.36, 0.1, 0.36).translate(0, 0.21, 0);
  // Four radial segments turned 45 degrees give a square shaft with faces on the axes.
  const shaft = new THREE.CylinderGeometry(0.1, 0.15, 0.8, 4, 1)
    .rotateY(Math.PI / 4)
    .translate(0, 0.66, 0);
  const tip = new THREE.ConeGeometry(0.1, 0.18, 4).rotateY(Math.PI / 4).translate(0, 1.15, 0);
  return mergeParts('obelisk', [plinth, step, shaft, tip], true);
}

/**
 * Unit upper hemisphere, scaled per instance into a low mound. 8 x 3 segments (40 triangles):
 * the mound is the most common margin piece, and this keeps the widest window under budget.
 */
function createMoundGeometry(): THREE.BufferGeometry {
  const geometry = new THREE.SphereGeometry(1, 8, 3, 0, Math.PI * 2, 0, Math.PI / 2);
  geometry.deleteAttribute('uv');
  return geometry;
}

/** Top radius of a branch segment relative to its base. */
const BRANCH_TAPER = 0.7;

/** Unit tapered branch segment from y = 0 to y = 1, open ended, scaled per instance. */
function createBranchGeometry(): THREE.BufferGeometry {
  const geometry = new THREE.CylinderGeometry(BRANCH_TAPER, 1, 1, 5, 1, true).translate(0, 0.5, 0);
  geometry.deleteAttribute('uv');
  return geometry;
}

/** Unit box for every frame piece, scaled per instance. */
function createUnitBoxGeometry(): THREE.BufferGeometry {
  const geometry = new THREE.BoxGeometry(1, 1, 1);
  geometry.deleteAttribute('uv');
  return geometry;
}

/** Unit flat quad facing +y (toward the camera), for fog and glows. Keeps its uv for the map. */
function createQuadGeometry(): THREE.BufferGeometry {
  return new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
}

// ---------------------------------------------------------------------------
// Instance pools
// ---------------------------------------------------------------------------

/** Instances gathered for one InstancedMesh while the decoration is built. */
interface LayerBuilder {
  readonly name: string;
  readonly geometry: THREE.BufferGeometry;
  readonly material: THREE.Material;
  /** Geometry bounds, used for footprints. */
  readonly box: THREE.Box3;
  readonly matrices: number[];
  readonly colors: number[];
  /** Owning item of each instance; -1 for the always-visible frame. */
  readonly items: number[];
}

function layerBuilder(
  name: string,
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
): LayerBuilder {
  const position = geometry.getAttribute('position') as THREE.BufferAttribute;
  return {
    name,
    geometry,
    material,
    box: new THREE.Box3().setFromBufferAttribute(position),
    matrices: [],
    colors: [],
    items: [],
  };
}

function pushInstance(
  layer: LayerBuilder,
  matrix: THREE.Matrix4,
  color: THREE.Color,
  item: number,
): void {
  for (let e = 0; e < 16; e++) layer.matrices.push(matrix.elements[e]);
  layer.colors.push(color.r, color.g, color.b);
  layer.items.push(item);
}

/** A margin layer after the build: source slots, copied into the mesh by layout. */
interface PoolLayer {
  readonly mesh: THREE.InstancedMesh;
  readonly colorAttribute: THREE.InstancedBufferAttribute;
  readonly matrices: Float32Array;
  readonly colors: Float32Array;
  readonly items: Int32Array;
}

/** InstancedMesh for a builder, holding every instance (static) or none yet (pooled). */
function buildInstancedMesh(builder: LayerBuilder, pooled: boolean): PoolLayer {
  const size = builder.items.length;
  const capacity = Math.max(1, size);
  const mesh = new THREE.InstancedMesh(builder.geometry, builder.material, capacity);
  mesh.name = `boardDecor-${builder.name}`;
  const colorAttribute = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3);
  mesh.instanceColor = colorAttribute;
  const matrices = new Float32Array(builder.matrices);
  const colors = new Float32Array(builder.colors);
  if (pooled) {
    // layout() fills the buffers; bounds change with it, so skip the stale bounding sphere.
    mesh.count = 0;
    mesh.visible = false;
    mesh.frustumCulled = false;
  } else {
    (mesh.instanceMatrix.array as Float32Array).set(matrices);
    (colorAttribute.array as Float32Array).set(colors);
    mesh.count = size;
    mesh.visible = size > 0;
  }
  mesh.raycast = () => {};
  return { mesh, colorAttribute, matrices, colors, items: new Int32Array(builder.items) };
}

/** Copy the slots whose item is visible to the front of the mesh buffers. Allocates nothing. */
function applyLayer(layer: PoolLayer, visible: Uint8Array): void {
  const { mesh, colorAttribute, matrices, colors, items } = layer;
  const dstMatrices = mesh.instanceMatrix.array as Float32Array;
  const dstColors = colorAttribute.array as Float32Array;
  let k = 0;
  for (let s = 0; s < items.length; s++) {
    if (visible[items[s]] === 0) continue;
    const sm = s * 16;
    const dm = k * 16;
    for (let e = 0; e < 16; e++) dstMatrices[dm + e] = matrices[sm + e];
    const sc = s * 3;
    const dc = k * 3;
    dstColors[dc] = colors[sc];
    dstColors[dc + 1] = colors[sc + 1];
    dstColors[dc + 2] = colors[sc + 2];
    k++;
  }
  mesh.count = k;
  mesh.visible = k > 0;
  mesh.instanceMatrix.needsUpdate = true;
  colorAttribute.needsUpdate = true;
}

// ---------------------------------------------------------------------------
// Footprints and bands
// ---------------------------------------------------------------------------

interface Footprint {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

/** One instance of a margin item: the layer it goes in, its world matrix and its colour. */
interface Part {
  readonly layer: LayerBuilder;
  readonly matrix: THREE.Matrix4;
  readonly color: THREE.Color;
}

const scratchCorner = new THREE.Vector3();

/** XZ bounds of a geometry box under a matrix (all eight corners). */
function extendFootprint(footprint: Footprint, box: THREE.Box3, matrix: THREE.Matrix4): void {
  for (let i = 0; i < 8; i++) {
    scratchCorner
      .set(
        i & 1 ? box.max.x : box.min.x,
        i & 2 ? box.max.y : box.min.y,
        i & 4 ? box.max.z : box.min.z,
      )
      .applyMatrix4(matrix);
    footprint.minX = Math.min(footprint.minX, scratchCorner.x);
    footprint.maxX = Math.max(footprint.maxX, scratchCorner.x);
    footprint.minZ = Math.min(footprint.minZ, scratchCorner.z);
    footprint.maxZ = Math.max(footprint.maxZ, scratchCorner.z);
  }
}

function footprintOf(parts: readonly Part[]): Footprint {
  const footprint = { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity };
  for (const part of parts) extendFootprint(footprint, part.layer.box, part.matrix);
  return footprint;
}

/** One margin band beside the board. Every item in it keeps its footprint inside the rect. */
interface Band {
  readonly id: number;
  /** True for the left and right bands (they grow outward along x), false for top and bottom. */
  readonly outAlongX: boolean;
  /** -1 for the left and top bands, +1 for the right and bottom bands. */
  readonly sign: number;
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
}

/** A lattice cell in a band: its indices (outward, across) and its world centre. */
interface Cell {
  readonly out: number;
  readonly across: number;
  readonly x: number;
  readonly z: number;
}

/** World direction from an azimuth on XZ and an elevation above the horizontal. */
function direction(azimuth: number, elevation: number): THREE.Vector3 {
  const flat = Math.cos(elevation);
  return new THREE.Vector3(flat * Math.cos(azimuth), Math.sin(elevation), flat * Math.sin(azimuth));
}

/** parent x local(translate, Euler YXZ(-lean, yaw, roll), scale). Lean tips the top toward -z. */
function placeLocal(
  parent: THREE.Matrix4,
  x: number,
  y: number,
  z: number,
  yaw: number,
  lean: number,
  roll: number,
  sx: number,
  sy: number,
  sz: number,
): THREE.Matrix4 {
  const local = new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(-lean, yaw, roll, 'YXZ')),
    new THREE.Vector3(sx, sy, sz),
  );
  return new THREE.Matrix4().multiplyMatrices(parent, local);
}

function pickColor(palette: readonly number[], roll: number, brightness: number): THREE.Color {
  const index = Math.min(palette.length - 1, Math.floor(roll * palette.length));
  return new THREE.Color(palette[index]).multiplyScalar(brightness);
}

/** Linear colour of `hex`'s hue scaled to the given linear luminance. */
function glowColor(hex: number, peak: number): THREE.Color {
  const color = new THREE.Color(hex);
  return color.multiplyScalar(peak / linearLuminance(color));
}

function checkSize(name: string, value: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    throw new RangeError(
      `createBoardDecor: gridSize.${name} must be a finite number > 0, got ${String(value)}`,
    );
  }
  return value;
}

// ---------------------------------------------------------------------------
// The decoration
// ---------------------------------------------------------------------------

/**
 * Build the graveyard decoration around a `width x height` board centred on the origin and add it
 * to the scene. Throws a RangeError, before adding anything, if a size is not a finite number > 0.
 */
export function createBoardDecor(
  scene: THREE.Scene,
  gridSize: { width: number; height: number },
): BoardDecor {
  const width = checkSize('width', gridSize.width);
  const height = checkSize('height', gridSize.height);
  const halfW = width / 2;
  const halfH = height / 2;
  const reach = Math.max(halfW, halfH) * POOL_REACH;

  // ----- Shared resources -----
  const groundTexture = createGroundTexture();
  const fogTexture = createFogTexture();
  const glowTexture = createGlowTexture();

  // Every lit piece: the albedo is the instance colour (instanceColor multiplies color).
  const litMaterial = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.95,
    metalness: 0,
  });
  const groundMaterial = new THREE.MeshBasicMaterial({ color: 0xffffff, map: groundTexture });
  const additive = {
    color: 0xffffff,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  } as const;
  const fogMaterial = new THREE.MeshBasicMaterial({ ...additive, map: fogTexture });
  const glowMaterial = new THREE.MeshBasicMaterial({ ...additive, map: glowTexture });

  const groundSize = 4 * reach;
  const groundGeometry = new THREE.PlaneGeometry(groundSize, groundSize).rotateX(-Math.PI / 2);
  groundTexture.repeat.set(groundSize / GROUND_TILE, groundSize / GROUND_TILE);
  const boxGeometry = createUnitBoxGeometry();
  const slabGeometry = createSlabGeometry();
  const crossGeometry = createCrossGeometry();
  const obeliskGeometry = createObeliskGeometry();
  const moundGeometry = createMoundGeometry();
  const branchGeometry = createBranchGeometry();
  const quadGeometry = createQuadGeometry();

  const frame = layerBuilder('frame', boxGeometry, litMaterial);
  const slab = layerBuilder('slab', slabGeometry, litMaterial);
  const cross = layerBuilder('cross', crossGeometry, litMaterial);
  const obelisk = layerBuilder('obelisk', obeliskGeometry, litMaterial);
  const mound = layerBuilder('mound', moundGeometry, litMaterial);
  const tree = layerBuilder('tree', branchGeometry, litMaterial);
  const fog = layerBuilder('fog', quadGeometry, fogMaterial);
  const glow = layerBuilder('glow', quadGeometry, glowMaterial);

  // ----- Frame: kerb stones, corner stones, iron railing -----
  const ironColor = new THREE.Color(IRON_COLOR);
  const scratchMatrix = new THREE.Matrix4();
  const scratchPosition = new THREE.Vector3();
  const scratchQuaternion = new THREE.Quaternion();
  const scratchScale = new THREE.Vector3();
  const scratchEuler = new THREE.Euler();

  /** Axis-aligned frame box from its centre and size. */
  const frameBox = (
    x: number,
    y: number,
    z: number,
    sx: number,
    sy: number,
    sz: number,
    color: THREE.Color,
  ): void => {
    scratchMatrix.compose(
      scratchPosition.set(x, y, z),
      scratchQuaternion.identity(),
      scratchScale.set(sx, sy, sz),
    );
    pushInstance(frame, scratchMatrix, color, -1);
  };

  // Sides: top (world -z, screen top), bottom, left (-x), right.
  const sides = [
    { id: 0, alongX: true, sign: -1 },
    { id: 1, alongX: true, sign: 1 },
    { id: 2, alongX: false, sign: -1 },
    { id: 3, alongX: false, sign: 1 },
  ] as const;
  const footprint: Footprint = { minX: 0, maxX: 0, minZ: 0, maxZ: 0 };

  for (const side of sides) {
    const alongHalf = side.alongX ? halfW : halfH; // half the board side this run follows
    const edge = side.alongX ? halfH : halfW; // board half-extent on the run's normal axis
    const r = stream(SALT_KERB, side.id, 0, 0);

    // Kerb stones of irregular length between the corner stones, fitted to the run exactly.
    const runHalf = alongHalf + FRAME_GAP;
    const lengths: number[] = [];
    let total = 0;
    while (total < 2 * runHalf) {
      const length = 0.62 + 0.5 * r();
      lengths.push(length);
      total += length + KERB_JOINT;
    }
    const sum = lengths.reduce((a, b) => a + b, 0);
    const fit = (2 * runHalf - (lengths.length + 1) * KERB_JOINT) / sum;
    let cursor = -runHalf + KERB_JOINT;
    for (const raw of lengths) {
      const length = raw * fit;
      const along = cursor + length / 2;
      cursor += length + KERB_JOINT;
      const stoneWidth = KERB_WIDTH - 0.05 + 0.04 * r();
      const top = 0.07 + 0.05 * r();
      const yaw = (r() - 0.5) * 0.03;
      const tilt = (r() - 0.5) * 0.04;
      const normal = edge + FRAME_GAP + stoneWidth / 2 + 0.006 * r();
      const color = pickColor(KERB_COLORS, r(), 0.9 + 0.18 * r());
      scratchPosition.set(
        side.alongX ? along : side.sign * normal,
        (top + KERB_BOTTOM) / 2,
        side.alongX ? side.sign * normal : along,
      );
      // Local x runs along the side: no base turn for top / bottom, a quarter turn for left / right.
      scratchEuler.set(tilt, (side.alongX ? 0 : Math.PI / 2) + yaw, 0, 'YXZ');
      scratchMatrix.compose(
        scratchPosition,
        scratchQuaternion.setFromEuler(scratchEuler),
        scratchScale.set(length, top - KERB_BOTTOM, stoneWidth),
      );
      // The yaw and tilt swing the corners a little; push the stone out so its inner face stays
      // FRAME_GAP clear of the board edge.
      footprint.minX = Infinity;
      footprint.maxX = -Infinity;
      footprint.minZ = Infinity;
      footprint.maxZ = -Infinity;
      extendFootprint(footprint, frame.box, scratchMatrix);
      const inner =
        side.sign > 0
          ? side.alongX
            ? footprint.minZ
            : footprint.minX
          : -(side.alongX ? footprint.maxZ : footprint.maxX);
      const push = Math.max(0, edge + FRAME_GAP - inner);
      if (push > 0) {
        if (side.alongX) scratchPosition.z += side.sign * push;
        else scratchPosition.x += side.sign * push;
        scratchMatrix.setPosition(scratchPosition);
      }
      pushInstance(frame, scratchMatrix, color, -1);
    }

    // Iron railing on the kerb's centre line: a top rail, posts every ~2 units, pickets between.
    const centre = side.sign * (edge + FRAME_GAP + KERB_WIDTH / 2);
    const spanHalf = alongHalf + FRAME_GAP + KERB_WIDTH / 2; // corner post to corner post
    const at = (along: number, y: number, sAlong: number, sy: number, sAcross: number): void =>
      side.alongX
        ? frameBox(along, y, centre, sAlong, sy, sAcross, ironColor)
        : frameBox(centre, y, along, sAcross, sy, sAlong, ironColor);
    at(0, 0.5, 2 * spanHalf, 0.03, 0.03);
    const intervals = Math.max(1, Math.round((2 * spanHalf) / FENCE_POST_SPACING));
    const spacing = (2 * spanHalf) / intervals;
    const pickets = Math.max(0, Math.round(spacing / FENCE_PICKET_SPACING) - 1);
    for (let i = 0; i < intervals; i++) {
      const start = -spanHalf + i * spacing;
      if (i > 0) {
        at(start, 0.32, 0.08, 0.44, 0.08);
        at(start, 0.56, 0.12, 0.04, 0.12);
      }
      for (let p = 1; p <= pickets; p++) {
        at(start + (p * spacing) / (pickets + 1), 0.3, 0.04, 0.4, 0.04);
      }
    }
  }

  // Corner stones with a heavier corner post and cap.
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const x = sx * (halfW + FRAME_GAP + KERB_WIDTH / 2);
      const z = sz * (halfH + FRAME_GAP + KERB_WIDTH / 2);
      const r = stream(SALT_KERB, 10 + sx, sz, 1);
      const stone = pickColor(KERB_COLORS, r(), 0.95 + 0.1 * r());
      frameBox(x, (0.14 + KERB_BOTTOM) / 2, z, KERB_WIDTH, 0.14 - KERB_BOTTOM, KERB_WIDTH, stone);
      frameBox(x, 0.38, z, 0.1, 0.48, 0.1, ironColor);
      frameBox(x, 0.645, z, 0.15, 0.05, 0.15, ironColor);
    }
  }

  // ----- Margin bands -----
  const innerX = halfW + MARGIN_INNER;
  const innerZ = halfH + MARGIN_INNER;
  const bands: readonly Band[] = [
    { id: 0, outAlongX: true, sign: -1, minX: -reach, maxX: -innerX, minZ: -reach, maxZ: reach },
    { id: 1, outAlongX: true, sign: 1, minX: innerX, maxX: reach, minZ: -reach, maxZ: reach },
    { id: 2, outAlongX: false, sign: -1, minX: -innerX, maxX: innerX, minZ: -reach, maxZ: -innerZ },
    { id: 3, outAlongX: false, sign: 1, minX: -innerX, maxX: innerX, minZ: innerZ, maxZ: reach },
  ];

  /** Lattice cells of a band, nearest the board first; stepX / stepZ are world cell sizes. */
  const cellsOf = (band: Band, stepX: number, stepZ: number): Cell[] => {
    const cells: Cell[] = [];
    if (band.outAlongX) {
      const outward = Math.floor((band.maxX - band.minX) / stepX);
      const across = Math.ceil(reach / stepZ);
      for (let k = 0; k < outward; k++) {
        for (let j = -across; j < across; j++) {
          const x = band.sign * (innerX + (k + 0.5) * stepX);
          cells.push({ out: k, across: j, x, z: (j + 0.5) * stepZ });
        }
      }
    } else {
      const outward = Math.floor((band.maxZ - band.minZ) / stepZ);
      const across = Math.ceil(innerX / stepX);
      for (let k = 0; k < outward; k++) {
        for (let i = -across; i < across; i++) {
          const z = band.sign * (innerZ + (k + 0.5) * stepZ);
          cells.push({ out: k, across: i, x: (i + 0.5) * stepX, z });
        }
      }
    }
    return cells;
  };

  /** minX, maxX, minZ, maxZ of each margin item, in commit order (the item index). */
  const itemBounds: number[] = [];

  /**
   * Register a margin item made of `parts`. Its footprint must fit the band; with `shift` the
   * item may slide (toward the band) to fit, otherwise it is dropped. Returns the item index, or
   * -1 if it was dropped.
   */
  const commit = (parts: readonly Part[], band: Band, shift: boolean): number => {
    const fp = footprintOf(parts);
    let dx = 0;
    let dz = 0;
    if (fp.minX < band.minX) dx = band.minX - fp.minX + 0.01;
    else if (fp.maxX > band.maxX) dx = band.maxX - fp.maxX - 0.01;
    if (fp.minZ < band.minZ) dz = band.minZ - fp.minZ + 0.01;
    else if (fp.maxZ > band.maxZ) dz = band.maxZ - fp.maxZ - 0.01;
    if (dx !== 0 || dz !== 0) {
      if (!shift) return -1;
      fp.minX += dx;
      fp.maxX += dx;
      fp.minZ += dz;
      fp.maxZ += dz;
      if (fp.minX < band.minX || fp.maxX > band.maxX || fp.minZ < band.minZ || fp.maxZ > band.maxZ)
        return -1; // larger than the band
      const move = new THREE.Matrix4().makeTranslation(dx, 0, dz);
      for (const part of parts) part.matrix.premultiply(move);
    }
    const item = itemBounds.length / 4;
    itemBounds.push(fp.minX, fp.maxX, fp.minZ, fp.maxZ);
    for (const part of parts) pushInstance(part.layer, part.matrix, part.color, item);
    return item;
  };

  /** A grave in a lattice cell: headstone, usually a mound, sometimes a candle. */
  const addGrave = (cell: Cell, band: Band, r: Rand): boolean => {
    const x = cell.x + (r() - 0.5) * 0.44;
    const z = cell.z + (r() - 0.5) * 0.24;
    // Mostly in rows, a few knocked well askew.
    const yaw = (r() - 0.5) * 0.24 + (r() < 0.12 ? (r() - 0.5) * 0.6 : 0);
    const grave = new THREE.Matrix4().compose(
      new THREE.Vector3(x, 0, z),
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw),
      new THREE.Vector3(1, 1, 1),
    );
    const parts: Part[] = [];
    const stone = pickColor(STONE_COLORS, r(), 0.88 + 0.2 * r());
    const variety = r();
    const headX = (r() - 0.5) * 0.08;
    const twist = (r() - 0.5) * 0.16;
    const size = 0.92 + 0.16 * r();
    let hasMound = r() < 0.78;
    let candleChance = 0.15;
    if (variety < 0.5) {
      // Rounded slab, leaning back so its face shows from above.
      const lean = 0.06 + 0.36 * r() * r();
      const roll = (r() - 0.5) * 0.12;
      const head = placeLocal(grave, headX, 0, HEADSTONE_Z, twist, lean, roll, size, size, size);
      parts.push({ layer: slab, matrix: head, color: stone });
    } else if (variety < 0.82) {
      // Cross, leaning; one in ten has fallen forward across its plot.
      const fallen = r() < 0.1;
      const lean = fallen ? -(1.32 + 0.1 * r()) : 0.1 + 0.45 * r();
      const roll = (r() - 0.5) * 0.14;
      const lift = fallen ? 0.02 : 0;
      const head = placeLocal(grave, headX, lift, HEADSTONE_Z, twist, lean, roll, size, size, size);
      parts.push({ layer: cross, matrix: head, color: stone });
      if (fallen) {
        hasMound = false;
        candleChance = 0;
      }
    } else {
      // Obelisk, upright on its plinth, with no mound.
      const tip = (r() - 0.5) * 0.04;
      const head = placeLocal(grave, 0, 0, -0.15, twist * 2, tip, 0, size, size, size);
      parts.push({ layer: obelisk, matrix: head, color: stone });
      hasMound = false;
      candleChance = 0.25;
    }
    if (hasMound) {
      const dirt = pickColor(DIRT_COLORS, r(), 0.9 + 0.2 * r());
      const matrix = placeLocal(
        grave,
        0,
        -0.03,
        MOUND_Z,
        (r() - 0.5) * 0.1,
        0,
        0,
        0.25 + 0.05 * r(),
        0.1 + 0.04 * r(),
        0.46 + 0.08 * r(),
      );
      parts.push({ layer: mound, matrix, color: dirt });
    }
    if (r() < candleChance) {
      const candleSize = 0.46 + 0.1 * r();
      const side = r() < 0.5 ? -1 : 1;
      const matrix = placeLocal(
        grave,
        side * (0.12 + 0.08 * r()),
        0.16,
        HEADSTONE_Z + 0.22,
        0,
        0,
        0,
        candleSize,
        1,
        candleSize,
      );
      parts.push({
        layer: glow,
        matrix,
        color: glowColor(CANDLE_COLOR, CANDLE_PEAK * (0.8 + 0.2 * r())),
      });
    }
    return commit(parts, band, false) >= 0;
  };

  /** A dead tree: a bent two-part trunk and 3 or 4 limbs that fork twice into twigs. */
  const addTree = (cell: Cell, band: Band, r: Rand): boolean => {
    const parts: Part[] = [];
    const barkScale = 0.92 + 0.12 * r();
    const bark = new THREE.Color(BARK_COLOR).multiplyScalar(barkScale);
    const up = new THREE.Vector3(0, 1, 0);
    const segment = (start: THREE.Vector3, dir: THREE.Vector3, length: number, radius: number) => {
      const matrix = new THREE.Matrix4().compose(
        start,
        new THREE.Quaternion().setFromUnitVectors(up, dir),
        new THREE.Vector3(radius, length, radius),
      );
      parts.push({ layer: tree, matrix, color: bark });
      return start.clone().addScaledVector(dir, length);
    };
    const branch = (
      start: THREE.Vector3,
      azimuth: number,
      elevation: number,
      length: number,
      radius: number,
      depth: number,
    ): void => {
      const end = segment(start, direction(azimuth, elevation), length, radius);
      if (depth === 2) return;
      for (const turn of [-1, 1]) {
        branch(
          end,
          azimuth + turn * (0.3 + 0.35 * r()),
          Math.min(Math.max(elevation + (r() - 0.55) * 0.5, -0.2), 1.1),
          length * (0.58 + 0.12 * r()),
          radius * 0.68,
          depth + 1,
        );
      }
    };
    const scale = 0.72 + 0.18 * r();
    const base = new THREE.Vector3(cell.x + (r() - 0.5) * 0.3, -0.04, cell.z + (r() - 0.5) * 0.3);
    const trunkAzimuth = r() * Math.PI * 2;
    const bend = segment(
      base,
      direction(trunkAzimuth, Math.PI / 2 - (0.05 + 0.08 * r())),
      0.6 * scale,
      0.085 * scale,
    );
    const crown = segment(
      bend,
      direction(trunkAzimuth + Math.PI + (r() - 0.5), Math.PI / 2 - (0.1 + 0.12 * r())),
      0.5 * scale,
      0.065 * scale,
    );
    const limbs = r() < 0.55 ? 4 : 3;
    const limbAzimuth = r() * Math.PI * 2;
    for (let i = 0; i < limbs; i++) {
      branch(
        i === 0 ? bend : crown, // one low limb from the bend in the trunk
        limbAzimuth + (i * Math.PI * 2) / limbs + (r() - 0.5) * 0.7,
        0.32 + 0.32 * r(),
        (0.62 + 0.2 * r()) * scale,
        0.048 * scale,
        0,
      );
    }
    return commit(parts, band, true) >= 0;
  };

  /** A firefly (sometimes a pale will-o'-the-wisp) hovering somewhere in a cell. */
  const addFirefly = (cell: Cell, band: Band, r: Rand): void => {
    const size = 0.16 + 0.08 * r();
    const matrix = new THREE.Matrix4().compose(
      new THREE.Vector3(
        cell.x + (r() - 0.5) * GRAVE_CELL_X * 0.8,
        0.45 + 0.9 * r(),
        cell.z + (r() - 0.5) * GRAVE_CELL_Z * 0.8,
      ),
      new THREE.Quaternion(),
      new THREE.Vector3(size, 1, size),
    );
    const hue = r() < 0.18 ? WILL_O_WISP_COLOR : FIREFLY_COLOR;
    const color = glowColor(hue, FIREFLY_PEAK * (0.55 + 0.45 * r()));
    commit([{ layer: glow, matrix, color }], band, false);
  };

  for (const band of bands) {
    // One fixed tree per band, near the board and toward one end of the band, so every window
    // shape that shows a band shows a tree. Left / top bands put it toward -z / -x, right / bottom
    // toward +z / +x.
    const landmarkOut = band.outAlongX ? 1 : 0;
    const landmarkAcross = band.outAlongX
      ? Math.round((band.sign * LANDMARK_SPREAD * halfH) / GRAVE_CELL_Z - 0.5)
      : Math.round((band.sign * LANDMARK_SPREAD * halfW) / GRAVE_CELL_X - 0.5);
    const minTreeOut = band.outAlongX ? 2 : 1;
    for (const cell of cellsOf(band, GRAVE_CELL_X, GRAVE_CELL_Z)) {
      const r = stream(SALT_CELL, band.id, cell.out, cell.across);
      const treeRoll = r();
      const graveRoll = r();
      const fireflyRoll = r();
      const landmark = cell.out === landmarkOut && cell.across === landmarkAcross;
      let filled = false;
      if (landmark || (cell.out >= minTreeOut && treeRoll < TREE_CHANCE)) {
        filled = addTree(cell, band, r);
      }
      if (!filled && graveRoll < GRAVE_CHANCE) filled = addGrave(cell, band, r);
      if (!filled && fireflyRoll < FIREFLY_CHANCE) addFirefly(cell, band, r);
    }

    // Fog wisps, stretched along the band.
    const stepX = band.outAlongX ? FOG_CELL_OUT : FOG_CELL_ACROSS;
    const stepZ = band.outAlongX ? FOG_CELL_ACROSS : FOG_CELL_OUT;
    for (const cell of cellsOf(band, stepX, stepZ)) {
      const r = stream(SALT_FOG, band.id, cell.out, cell.across);
      if (r() >= FOG_CHANCE) continue;
      const long = 2.5 + 1.1 * r();
      const short = 0.95 + 0.5 * r();
      const yaw = (r() - 0.5) * 0.5 + (r() < 0.5 ? Math.PI : 0);
      const matrix = new THREE.Matrix4().compose(
        new THREE.Vector3(
          cell.x + (r() - 0.5) * 0.5,
          0.72 + 0.22 * r(),
          cell.z + (r() - 0.5) * 0.5,
        ),
        new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw),
        band.outAlongX ? new THREE.Vector3(short, 1, long) : new THREE.Vector3(long, 1, short),
      );
      const color = glowColor(FOG_COLOR, FOG_PEAK * (0.55 + 0.45 * r()));
      commit([{ layer: fog, matrix, color }], band, true);
    }
  }

  // Moon glow: a soft halo with a brighter core, near the fixed tree of the left band (wide
  // windows) or of the top band (tall windows). Largest first; layout shows only the first that
  // fits, so there is never more than one moon.
  const moonItems: number[] = [];
  const addMoon = (band: Band, size: number, x: number, z: number): void => {
    const quad = (diameter: number, y: number): THREE.Matrix4 =>
      new THREE.Matrix4().compose(
        new THREE.Vector3(x, y, z),
        new THREE.Quaternion(),
        new THREE.Vector3(diameter, 1, diameter),
      );
    const item = commit(
      [
        { layer: glow, matrix: quad(size, MOON_Y), color: glowColor(MOON_COLOR, MOON_HALO_PEAK) },
        {
          layer: glow,
          matrix: quad(size * 0.42, MOON_Y + 0.002),
          color: glowColor(MOON_COLOR, MOON_CORE_PEAK),
        },
      ],
      band,
      false,
    );
    if (item >= 0) moonItems.push(item);
  };
  for (const size of MOON_SIDE_SIZES) {
    addMoon(bands[0], size, -(innerX + size / 2 + 0.05), -LANDMARK_SPREAD * halfH);
  }
  for (const size of MOON_END_SIZES) {
    addMoon(bands[2], size, -LANDMARK_SPREAD * halfW, -(innerZ + size / 2 + 0.05));
  }

  // ----- Meshes -----
  const root = new THREE.Group();
  root.name = 'boardDecor';
  root.raycast = () => {};

  const ground = new THREE.Mesh(groundGeometry, groundMaterial);
  ground.name = 'boardDecor-ground';
  ground.position.y = GROUND_Y;
  ground.frustumCulled = false;
  ground.raycast = () => {};
  root.add(ground);

  const frameLayer = buildInstancedMesh(frame, false);
  root.add(frameLayer.mesh);
  const pools: PoolLayer[] = [slab, cross, obelisk, mound, tree, fog, glow].map((builder) =>
    buildInstancedMesh(builder, true),
  );
  for (const pool of pools) root.add(pool.mesh);

  const bounds = new Float64Array(itemBounds);
  const moons = new Int32Array(moonItems);
  const visible = new Uint8Array(itemBounds.length / 4);

  scene.add(root);

  let disposed = false;

  const decor: BoardDecor = {
    layout(frustum): void {
      if (disposed) return;
      const { left, right, top, bottom } = frustum;
      if (
        !Number.isFinite(left) ||
        !Number.isFinite(right) ||
        !Number.isFinite(top) ||
        !Number.isFinite(bottom)
      ) {
        return;
      }
      // Screen up is world -z, so the rect spans z from -top to -bottom.
      const minX = Math.min(left, right);
      const maxX = Math.max(left, right);
      const minZ = Math.min(-top, -bottom);
      const maxZ = Math.max(-top, -bottom);
      for (let i = 0; i < visible.length; i++) {
        const o = i * 4;
        visible[i] =
          bounds[o] >= minX &&
          bounds[o + 1] <= maxX &&
          bounds[o + 2] >= minZ &&
          bounds[o + 3] <= maxZ
            ? 1
            : 0;
      }
      // At most one moon: the first visible candidate (the largest that fits).
      let moonShown = false;
      for (let m = 0; m < moons.length; m++) {
        const item = moons[m];
        if (visible[item] === 0) continue;
        if (moonShown) visible[item] = 0;
        else moonShown = true;
      }
      for (let p = 0; p < pools.length; p++) applyLayer(pools[p], visible);
    },

    dispose(): void {
      if (disposed) return;
      disposed = true;
      scene.remove(root);
      frameLayer.mesh.dispose();
      for (const pool of pools) pool.mesh.dispose();
      for (const geometry of [
        groundGeometry,
        boxGeometry,
        slabGeometry,
        crossGeometry,
        obeliskGeometry,
        moundGeometry,
        branchGeometry,
        quadGeometry,
      ]) {
        geometry.dispose();
      }
      for (const material of [litMaterial, groundMaterial, fogMaterial, glowMaterial]) {
        material.dispose();
      }
      groundTexture.dispose();
      fogTexture.dispose();
      glowTexture.dispose();
    },
  };

  // Nothing in the margin shows until the first real layout: the board rect holds no margin item.
  decor.layout({ left: -halfW, right: halfW, top: halfH, bottom: -halfH });
  return decor;
}
