/**
 * noteFlash.ts
 * Cell flash layer for TombsPad (Part B, visual-polish PR 1, retuned at checkpoint 2).
 *
 * When a critter plays a note, the cell it landed on lights up in its own colour and fades.
 * Every flash is one instance of a single InstancedMesh of flat quads lying just above the cells,
 * so the layer is one draw call. The quads blend additively, so the pixel on screen is the cell
 * plus the flash. The flash colour is cellFlashColor(colorIndex, FLASH_TARGET): the part that
 * tops the cell up to linear luminance FLASH_TARGET (1.25), so every colour peaks at the same
 * brightness. glowEnvelope fades it in over GLOW_ATTACK (0.06 s) and out by FLASH_LIFETIME
 * (0.45 s). Scaling an instance colour toward black fades it the way opacity would, and a black
 * instance adds nothing.
 *
 * Each quad is FLASH_QUAD_SIZE (1.3) cells wide and carries a radial falloff map, so the light
 * sits in the cell centre and spills a little past its edges instead of filling the square. The
 * map is 1.0 at its centre texel, so the cell centre still reaches FLASH_TARGET; only that inner
 * part goes over the bloom threshold, which is intended. The additive output is
 * instanceColor x map.
 *
 * HDR path (three 0.187): instance colours are a Float32 attribute and MeshBasicMaterial does not
 * clamp them. With bloom on, RenderPass draws into the composer's HalfFloat render target, and for
 * any render target the renderer compiles materials with NoToneMapping and the linear working
 * colour space, whatever material.toneMapped says (WebGLPrograms.getParameters). So colours above
 * 1.0 reach UnrealBloomPass's high-pass unchanged, and OutputPass tone-maps and sRGB-encodes the
 * composite once at the end. toneMapped only matters when the scene is drawn straight to the
 * canvas without the composer, so it keeps the default (true) and the flash is treated like the
 * cells under it.
 *
 * The mesh never takes raycast hits (its raycast is a no-op, and Canvas only tests its own cell
 * meshes anyway). update(dt) is the only clock: no Date, Math.random or timers, so the same
 * trigger/update sequence always produces the same colours.
 *
 * Wiring (startApp):
 *
 *   const flash = createNoteFlash(scene, { width: grid.width, height: grid.height });
 *   for (const note of notes) flash.trigger(note);   // in the step wrapper
 *   flash.update(clampedDt);                         // every frame, paused or not
 */

import * as THREE from 'three';
import { COLOR_COUNT, MAX_CRITTERS, type NoteEvent } from '../../core/model/index.js';
import { cellFlashColor, FLASH_LIFETIME, FLASH_TARGET, glowEnvelope } from './noteGlow.js';

export interface NoteFlash {
  /** Start a flash on cell (note.x, note.y) in the note's flash colour. Ignores a bad note. */
  trigger(note: NoteEvent): void;
  /** Advance every active flash by dt seconds. The only clock. Ignores non-finite / <= 0 dt. */
  update(dt: number): void;
  /** Remove the mesh from the scene and free its geometry, material and falloff texture. */
  dispose(): void;
}

/** World y of the flash quads: just above the cell plane (y = 0). */
const FLASH_Y = 0.005;

/** Above the cells' default 0, so the quad draws over its cell. */
const FLASH_RENDER_ORDER = 1;

/**
 * Side of a flash quad in world units (a cell is 1). Slightly larger than the cell so the soft
 * falloff can spill past the cell edges; the map is already near 0 there (about 2% of the peak at
 * the middle of a cell edge), so neighbouring cells only catch a faint rim.
 */
export const FLASH_QUAD_SIZE = 1.3;

/**
 * Side of the falloff map in texels. Odd, so one texel centre sits exactly on the quad centre
 * (UV 0.5) and holds the full 1.0.
 */
export const FLASH_FALLOFF_SIZE = 65;

/** Soft radial falloff: (1 - smoothstep(0, 1, r))^2, 1 at the centre, 0 from the quad edge on. */
function radialFalloff(r: number): number {
  if (r >= 1) return 0;
  const s = r * r * (3 - 2 * r);
  const k = 1 - s;
  return k * k;
}

/**
 * Procedural falloff map, built once in code (no image file). RGB holds the falloff and alpha is
 * 1, so under additive blending (SRC_ALPHA, ONE) the quad adds exactly instanceColor x falloff.
 * r is the texel centre's distance from the quad centre, normalised so the middle of a quad edge
 * is 1. The data is linear (NoColorSpace): an sRGB map would be decoded on sampling and bend the
 * curve.
 */
function createFalloffTexture(): THREE.DataTexture {
  const n = FLASH_FALLOFF_SIZE;
  const data = new Uint8Array(n * n * 4);
  for (let row = 0; row < n; row++) {
    const dy = ((row + 0.5) / n) * 2 - 1;
    for (let col = 0; col < n; col++) {
      const dx = ((col + 0.5) / n) * 2 - 1;
      const value = Math.round(radialFalloff(Math.sqrt(dx * dx + dy * dy)) * 255);
      const i = (row * n + col) * 4;
      data[i] = value;
      data[i + 1] = value;
      data[i + 2] = value;
      data[i + 3] = 255;
    }
  }
  const texture = new THREE.DataTexture(data, n, n, THREE.RGBAFormat, THREE.UnsignedByteType);
  texture.colorSpace = THREE.NoColorSpace;
  // DataTexture defaults to NearestFilter, which would show the texels as steps.
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;
  return texture;
}

interface FlashSlot {
  active: boolean;
  /** Seconds since the trigger, advanced only by update(dt). */
  age: number;
  /** Peak additive colour (linear RGB), copied from the precomputed flash table on trigger. */
  readonly glow: THREE.Color;
}

/**
 * Build the flash layer and add its mesh to the scene. gridSize is read once; the cell centre
 * mapping matches Canvas.ts and CreatureRenderer.gridToWorld (x - width/2 + 0.5 on world X,
 * y - height/2 + 0.5 on world Z).
 */
export function createNoteFlash(
  scene: THREE.Scene,
  gridSize: { width: number; height: number },
): NoteFlash {
  const { width, height } = gridSize;
  const offsetX = -width / 2 + 0.5;
  const offsetZ = -height / 2 + 0.5;

  // One flash colour per palette index, built once so trigger and update never allocate.
  const flashColors: readonly THREE.Color[] = Array.from({ length: COLOR_COUNT }, (_, i) =>
    cellFlashColor(i, FLASH_TARGET),
  );

  const geometry = new THREE.PlaneGeometry(FLASH_QUAD_SIZE, FLASH_QUAD_SIZE);
  // PlaneGeometry faces +z; lay it flat facing +y, toward the camera at (0, 10, 0), like the cells.
  geometry.rotateX(-Math.PI / 2);

  const falloff = createFalloffTexture();
  const material = new THREE.MeshBasicMaterial({
    color: 0xffffff, // the instance colour times the falloff map is the whole colour
    map: falloff,
    transparent: true, // transparent list: drawn after the opaque cells
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: true, // no effect on the composer path, see the module comment
  });

  const mesh = new THREE.InstancedMesh(geometry, material, MAX_CRITTERS);
  mesh.name = 'noteFlash';
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  // Created up front (zero-filled = black) so the shader is compiled with instance colours.
  const instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX_CRITTERS * 3), 3);
  instanceColor.setUsage(THREE.DynamicDrawUsage);
  mesh.instanceColor = instanceColor;
  // The board is always on screen, and this skips a bounding sphere that would go stale.
  mesh.frustumCulled = false;
  mesh.renderOrder = FLASH_RENDER_ORDER;
  // Never a pointer target, however the scene is traversed.
  mesh.raycast = () => {};
  mesh.visible = false;

  // Scratch objects reused by trigger and update.
  const black = new THREE.Color(0, 0, 0);
  const hidden = new THREE.Matrix4().makeScale(0, 0, 0);
  const scratchColor = new THREE.Color();
  const scratchMatrix = new THREE.Matrix4();

  const slots: FlashSlot[] = [];
  for (let i = 0; i < MAX_CRITTERS; i++) {
    slots.push({ active: false, age: 0, glow: new THREE.Color(0, 0, 0) });
    mesh.setMatrixAt(i, hidden);
    mesh.setColorAt(i, black);
  }

  scene.add(mesh);

  // Ring cursor. Every flash ages by the same dt and lives FLASH_LIFETIME, so trigger order is age
  // order: the cursor slot holds the oldest flash, and if any slot is free, the cursor slot is too.
  let next = 0;
  let activeCount = 0;
  let disposed = false;

  function isPlayable(note: NoteEvent): boolean {
    const { x, y, colorIndex } = note;
    return (
      Number.isInteger(colorIndex) &&
      colorIndex >= 0 &&
      colorIndex < COLOR_COUNT &&
      Number.isInteger(x) &&
      x >= 0 &&
      x < width &&
      Number.isInteger(y) &&
      y >= 0 &&
      y < height
    );
  }

  return {
    trigger(note: NoteEvent): void {
      if (disposed || !isPlayable(note)) return;

      const index = next;
      next = (next + 1) % MAX_CRITTERS;
      const slot = slots[index];
      // Reusing the oldest active flash leaves the count unchanged.
      if (!slot.active) activeCount += 1;
      slot.active = true;
      slot.age = 0;
      slot.glow.copy(flashColors[note.colorIndex]);

      scratchMatrix.makeTranslation(note.x + offsetX, FLASH_Y, note.y + offsetZ);
      mesh.setMatrixAt(index, scratchMatrix);
      // With the fade-in, glowEnvelope is 0 at age 0: the flash starts dark and swells in.
      scratchColor.copy(slot.glow).multiplyScalar(glowEnvelope(0, FLASH_LIFETIME));
      mesh.setColorAt(index, scratchColor);
      mesh.instanceMatrix.needsUpdate = true;
      instanceColor.needsUpdate = true;
      mesh.visible = true;
    },

    update(dt: number): void {
      if (disposed || !Number.isFinite(dt) || dt <= 0 || activeCount === 0) return;

      let matricesChanged = false;
      for (let i = 0; i < MAX_CRITTERS; i++) {
        const slot = slots[i];
        if (!slot.active) continue;
        slot.age += dt;
        if (slot.age >= FLASH_LIFETIME) {
          slot.active = false;
          activeCount -= 1;
          mesh.setColorAt(i, black);
          mesh.setMatrixAt(i, hidden);
          matricesChanged = true;
        } else {
          scratchColor.copy(slot.glow).multiplyScalar(glowEnvelope(slot.age, FLASH_LIFETIME));
          mesh.setColorAt(i, scratchColor);
        }
      }

      instanceColor.needsUpdate = true;
      if (matricesChanged) mesh.instanceMatrix.needsUpdate = true;
      mesh.visible = activeCount > 0;
    },

    dispose(): void {
      if (disposed) return;
      disposed = true;
      scene.remove(mesh);
      geometry.dispose();
      material.dispose();
      falloff.dispose();
      // Lets the renderer free the instance matrix and colour buffers too.
      mesh.dispose();
    },
  };
}
