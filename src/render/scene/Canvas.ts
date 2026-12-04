/**
 * Canvas.ts
 * Main Three.js 3D canvas module for TombsPad.
 *
 * Owns the Three.js scene, perspective camera (tilted 3D / top-down 2D, or a caller-held pose for
 * Freecam), WebGLRenderer, a width x height grid (16x16 by default) of raised 3D rune tiles with
 * carved graveyard symbols, beat bounce, a per-tile carving glow + hover ring, and the spooky stage.
 * Handles paint/erase actions, undo stack, grid resizing, and grid state restoration.
 *
 * Frame_Manager seams: setRenderManager hands the drawing buffer size and every render to a
 * caller, setAltarViewport limits picking and camera framing to the altar's part of the canvas,
 * and onContextLost / onContextRestored report WebGL context loss.
 */

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { GRID_MAX_SIZE, GRID_MIN_SIZE } from '../../core/model/constants';
import { cellAt, withCell } from '../../core/model/grid';
import { createInitialState } from '../../core/model/state';
import type { Grid, Cell, ColorIndex } from '../../core/model/types';
import {
  framingFov,
  isValidAltarViewport,
  pointerToNdc,
  type AltarViewportRect,
} from './altarViewport';
import { solveFraming, VIEW_FRAMING } from './cameraFraming';
import { cellCenter, gridFramingScale } from './gridLayout';
import { createSpookyStage, type SpookyStageHandle } from './spookyStage';
import { drawRune, drawRuneMask, RUNES } from './runePalette';

export type { AltarViewportRect } from './altarViewport';

/**
 * Takes over the drawing buffer and the render call from Canvas (the Frame_Manager in
 * src/ui/three/). See `setRenderManager`.
 */
export interface RenderManager {
  /** Draws one full frame. Canvas calls it wherever it would otherwise render. */
  renderFrame(): void;
  /** Brings the drawing buffer and every viewport in line with the page after a resize. */
  syncSizes(): void;
}

/** Tools selectable on the canvas. */
export type CanvasTool = 'paint' | 'erase' | 'critter';

/** Camera perspective presets. */
export type CameraViewMode = '3d' | '2d';

/** Plain 3D vector in Three.js world axes. Same shape as `Vec3` in src/ui/freecam.ts. */
export interface Vec3 {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/** Plain quaternion (x, y, z, w). Same shape as `Quat` in src/ui/freecam.ts. */
export interface Quat {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly w: number;
}

/** Camera position and orientation for `setCameraPose`. */
export interface CameraPose {
  readonly position: Vec3;
  readonly quaternion: Quat;
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const STONE_TINTS = [0x4e4b55, 0x504d56, 0x54505a, 0x4b4853, 0x514d54];
const RUNE_EMISSIVE = 0.28;

/** Pale stone the carving's lower lip is tinted toward. */
const RUNE_LIP_TINT = '#fff2d7';
/** How far the carving's pale lower lip moves from the slot colour toward RUNE_LIP_TINT. */
const RUNE_LIP_CREAM = 0.3;
/** Warm white of the lit carving, the middle stop of the approved preview's lit cut. */
const RUNE_GLOW_TINT = '#ffe5bf';
/** How far the glow inside a carving moves from the slot colour toward RUNE_GLOW_TINT. */
const RUNE_GLOW_WARMTH = 0.25;
/** Glow opacity at the start of a pulse, and the softer peak used with reduced motion. */
const RUNE_GLOW_PEAK = 1;
const RUNE_GLOW_PEAK_REDUCED = 0.45;
/** Anisotropic filtering cap for the carving textures, so they stay crisp on tilted tiles. */
const RUNE_ANISOTROPY = 4;
/** Heights above a tile's top face: the carving, and the glow just over it so it sorts after. */
const RUNE_MARK_LIFT = 0.007;
const RUNE_GLOW_LIFT = 0.011;

/** Maximum entries retained in the undo stack */
const UNDO_STACK_MAX = 10;

// The built-in framing numbers (base half-extent B, base fov, tilt, aim depth) live in
// VIEW_FRAMING in cameraFraming.ts. The lens and tilt the pose uses are read from there, so the
// pose and solveFraming's maths cannot drift apart.

/** 3D Tilt base vertical field of view in degrees (34). */
const BASE_FOV_3D = VIEW_FRAMING['3d'].baseFovDeg;
/**
 * 3D view tilt in degrees, measured from straight down (0 would look straight down like 2D).
 * At 30 the 3D camera looks 60 degrees below the horizon. src/ui/freecam.ts measures pitch from
 * the horizon instead, so its Front_View "pitched 30 degrees down" is a shallower view than this
 * one, which is pitch -60 degrees in freecam terms.
 */
const TILT_DEG = VIEW_FRAMING['3d'].tiltDeg;

/** 2D Top base vertical field of view in degrees (14). */
const BASE_FOV_2D = VIEW_FRAMING['2d'].baseFovDeg;

/**
 * Camera far plane at 16x16. It grows with gridFramingScale (longer side / 16) so big grids are
 * not clipped; the built-in framing never puts the camera further than that scale would.
 */
const CAMERA_FAR = 200;

const TILE_BASE_Y = -0.14;
const TILE_HEIGHT = 0.28;

/** Fallback canvas size in CSS pixels when the container reports 0 */
const FALLBACK_SIZE = 512;

// ---------------------------------------------------------------------------
// Module-level state (initialized by initCanvas)
// ---------------------------------------------------------------------------

let scene: THREE.Scene | null = null;
let camera: THREE.PerspectiveCamera | null = null;
let renderer: THREE.WebGLRenderer | null = null;
let stageHandle: SpookyStageHandle | null = null;

/** Grid state from core/model */
let grid: Grid = createInitialState().grid;

/** Size of the tile layout in cells. Always equal to grid.width and grid.height. */
let gridWidth = grid.width;
let gridHeight = grid.height;

/** LIFO stack of { col, row, prev } snapshots, max length UNDO_STACK_MAX */
const undoStack: Array<{ col: number; row: number; prev: Cell }> = [];

/** Currently active tool */
let activeTool: CanvasTool = 'paint';

/** Currently active color index (0–7) */
let activeColor = 0;

/** Camera view mode ('3d' subtle front-tilted perspective default or '2d' top-down) */
let cameraMode: CameraViewMode = '3d';

/** True while setCameraPose holds the camera; applyCameraPose then leaves it alone. */
let cameraPoseOverridden = false;

/**
 * Aspect (width / height) of the frame the camera was last framed for: the altar viewport rect
 * while one is set, else the container. Set by frameCamera; the built-in pose frames for it.
 */
let frameAspect = 1;

/** False while setPaintingEnabled(false) is in effect (Freecam). */
let paintingEnabled = true;

type RuneMark = THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
type StoneTile = THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;

/** Flat tile arrays. Index = row * gridWidth + col. The raycaster only sees the stone surfaces. */
let meshGrid: StoneTile[] = [];
let runeMarks: RuneMark[] = [];
/**
 * One glow per tile, a child of the tile over its carving, each with its own material so its
 * opacity follows that tile's pulse. Hidden (no draw call) except while the tile pulses.
 */
let runeGlows: RuneMark[] = [];
/** Shared per slot and kept across grid rebuilds: carving materials, glow masks, glow colours. */
let runeMaterials: THREE.MeshBasicMaterial[] = [];
let runeMasks: THREE.CanvasTexture[] = [];
let runeGlowColors: THREE.Color[] = [];

/** Dark slate plane under the tiles, sized to the grid. */
let mortar: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial> | null = null;

/** Active vertical pulse timers (in seconds remaining) per cell index. */
let pulseRemaining = new Float32Array(gridWidth * gridHeight);
const PULSE_DURATION = 0.34;

/** Hover frame mesh over the pointed cell */
let hoverOutline: THREE.LineSegments | null = null;

/** Override render callback (e.g. for external render loops) */
let renderOverride: (() => void) | null = null;

/** Set by setRenderManager. While set it owns the drawing buffer size and every render. */
let renderManager: RenderManager | null = null;

/** Set by setAltarViewport: the altar's rect in canvas CSS px, or null for the whole canvas. */
let altarViewport: AltarViewportRect | null = null;

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

/** Renders one frame: the render manager if set, else the render override, else the scene. */
function renderNow(): void {
  if (renderManager) renderManager.renderFrame();
  else if (renderOverride) renderOverride();
  else if (renderer && scene && camera) renderer.render(scene, camera);
}

/**
 * Adds `cb` to `callbacks` and returns a function that removes it. Each call adds its own entry,
 * so the same function subscribed twice runs twice and each unsubscribe removes one.
 */
function subscribe(callbacks: Set<() => void>, cb: () => void): () => void {
  const entry = (): void => cb();
  callbacks.add(entry);
  return () => {
    callbacks.delete(entry);
  };
}

/**
 * Calls each callback subscribed when the event fired. One that throws is logged and the rest
 * still run.
 */
function notifyAll(callbacks: ReadonlySet<() => void>, event: string): void {
  for (const cb of [...callbacks]) {
    try {
      cb();
    } catch (error) {
      console.error(`Canvas ${event} callback threw:`, error);
    }
  }
}

/**
 * The carving material for one slot, shared by every tile painted with it. drawRune paints the
 * recess near black and the lower lip in pale stone; the material colour multiplies both, so the
 * lip takes a pale tint of the slot colour while the recess stays dark.
 */
function createRuneMaterial(
  path: string,
  color: string,
  anisotropy: number,
): THREE.MeshBasicMaterial {
  const map = new THREE.CanvasTexture(drawRune(path));
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = anisotropy;
  const lip = new THREE.Color(color).lerp(new THREE.Color(RUNE_LIP_TINT), RUNE_LIP_CREAM);
  return new THREE.MeshBasicMaterial({ color: lip, map, transparent: true, depthWrite: false });
}

/**
 * The glow mask for one slot: the symbol's shape, used as the glows' alphaMap. alphaMap reads the
 * green channel, so the white-on-transparent canvas is premultiplied on upload; green then equals
 * the shape's coverage, also along its anti-aliased edge and in every mip level. Left in
 * NoColorSpace because it is data, not colour.
 */
function createRuneMask(path: string, anisotropy: number): THREE.CanvasTexture {
  const mask = new THREE.CanvasTexture(drawRuneMask(path));
  mask.premultiplyAlpha = true;
  mask.anisotropy = anisotropy;
  return mask;
}

/** A hidden glow for one tile, in slot 0 until updateMeshColor sets the tile's slot. */
function createRuneGlow(geometry: THREE.PlaneGeometry): RuneMark {
  const material = new THREE.MeshBasicMaterial({
    color: runeGlowColors[0],
    alphaMap: runeMasks[0],
    transparent: true,
    depthWrite: false,
    opacity: 0,
  });
  const glow = new THREE.Mesh(geometry, material);
  glow.position.y = TILE_HEIGHT / 2 + RUNE_GLOW_LIFT;
  glow.visible = false;
  return glow;
}

function isGridSide(value: number): boolean {
  return Number.isInteger(value) && value >= GRID_MIN_SIZE && value <= GRID_MAX_SIZE;
}

/** Throws a RangeError naming `caller` unless both sides are integers in the core-model range. */
function assertGridSize(caller: string, width: number, height: number): void {
  if (isGridSide(width) && isGridSide(height)) return;
  throw new RangeError(
    `${caller}: width and height must be integers from ${GRID_MIN_SIZE} to ${GRID_MAX_SIZE}, got ${String(width)} x ${String(height)}`,
  );
}

function updateMeshColor(col: number, row: number, colorIndex: ColorIndex | null): void {
  if (col < 0 || col >= gridWidth || row < 0 || row >= gridHeight) return;
  const index = row * gridWidth + col;
  const mesh = meshGrid[index];
  if (!mesh) return;
  const material = mesh.material;
  const mark = runeMarks[index];
  const glow = runeGlows[index];
  material.color.set(STONE_TINTS[(col * 3 + row * 7) % STONE_TINTS.length]);
  mark.visible = colorIndex !== null;
  if (colorIndex !== null) {
    const hex = RUNES[colorIndex].color;
    material.emissive.set(hex);
    material.color.lerp(material.emissive, 0.18);
    material.emissiveIntensity = RUNE_EMISSIVE;
    mark.material = runeMaterials[colorIndex];
    // Swapping one alphaMap for another needs no shader recompile.
    glow.material.alphaMap = runeMasks[colorIndex];
    glow.material.color.copy(runeGlowColors[colorIndex]);
  } else {
    material.emissive.set(0x000000);
    glow.visible = false;
  }
}

/**
 * Built-in framing for `mode` at the current grid size in a frame of aspect `aspect`
 * (width / height), from solveFraming: each axis is framed by its own size and the frame's shape,
 * every tile stays inside the frame, and the camera is never further than the longer-side scaling
 * (gridFramingScale) would put it. 16x16 keeps exactly its framing at every aspect.
 * `visibleHalfWidth` and `visibleHalfHeight` are measured at the aim point.
 */
function getBaseParams(
  mode: CameraViewMode,
  aspect: number,
): {
  readonly baseFov: number;
  readonly distance: number;
  readonly targetZ: number;
  readonly visibleHalfWidth: number;
  readonly visibleHalfHeight: number;
} {
  const framing = solveFraming(mode, gridWidth, gridHeight, aspect);
  return {
    baseFov: mode === '3d' ? BASE_FOV_3D : BASE_FOV_2D,
    distance: framing.distance,
    targetZ: framing.targetZ,
    visibleHalfWidth: framing.visibleHalfWidth,
    visibleHalfHeight: framing.visibleHalfHeight,
  };
}

/**
 * Puts the camera at the built-in pose for `mode`, framed for the current grid size and
 * `frameAspect`. Does nothing while setCameraPose holds it.
 */
function applyCameraPose(mode: CameraViewMode): void {
  if (!camera || cameraPoseOverridden) return;
  const { distance, targetZ } = getBaseParams(mode, frameAspect);
  if (mode === '3d') {
    // Gentle tabletop perspective tilt: bottom edge closer/wider, top edge receding cleanly.
    const tiltRad = THREE.MathUtils.degToRad(TILT_DEG);
    const camY = distance * Math.cos(tiltRad);
    const camZ = targetZ + distance * Math.sin(tiltRad);
    camera.position.set(0, camY, camZ);
    camera.up.set(0, 1, 0);
    camera.lookAt(0, 0, targetZ);
  } else {
    camera.position.set(0, distance, targetZ);
    camera.up.set(0, 0, -1);
    camera.lookAt(0, 0, targetZ);
  }
}

/**
 * Removes the tiles and the mortar plane and disposes what they own: each tile's material, each
 * tile's glow material, and the mortar's geometry and material. The shared tile and rune-mark
 * geometries, the rune materials and the glow masks are kept for the next build. Rune marks and
 * glows are children of the tiles, so they go with them.
 */
function disposeTiles(): void {
  for (const mesh of meshGrid) {
    mesh.removeFromParent();
    mesh.material.dispose();
  }
  for (const glow of runeGlows) glow.material.dispose();
  meshGrid = [];
  runeMarks = [];
  runeGlows = [];
  if (mortar) {
    mortar.removeFromParent();
    mortar.geometry.dispose();
    mortar.material.dispose();
    mortar = null;
  }
}

// ---------------------------------------------------------------------------
// Initialization
// ---------------------------------------------------------------------------

/**
 * Initialize the Three.js canvas inside the given container element.
 * Sets up the scene, 3D camera, renderer, spooky altar stage, and the 3D tile grid at the current
 * grid size (16x16 on first load).
 */
export function initCanvas(container: HTMLElement) {
  const sceneRoot = new THREE.Scene();
  scene = sceneRoot;

  camera = new THREE.PerspectiveCamera(BASE_FOV_3D, 1, 0.1, CAMERA_FAR);
  cameraMode = '3d';
  cameraPoseOverridden = false;
  frameAspect = 1;
  paintingEnabled = true;
  renderManager = null;
  altarViewport = null;

  renderer = new THREE.WebGLRenderer({ antialias: true });
  // Sharp on HiDPI screens; capped at 2 to keep phones with 3x screens fast.
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  // Block display removes the inline-canvas line-box gap that would otherwise make the ResizeObserver grow the canvas in a loop.
  renderer.domElement.style.display = 'block';
  // Start at the fallback size so an auto-height container measures 512px instead of the canvas element's default 300×150.
  renderer.setSize(FALLBACK_SIZE, FALLBACK_SIZE);
  container.appendChild(renderer.domElement);

  // Shared by every tile and kept across grid rebuilds.
  const tileGeometry = new RoundedBoxGeometry(0.93, TILE_HEIGHT, 0.93, 1, 0.045);
  const markGeometry = new THREE.PlaneGeometry(0.77, 0.77);
  markGeometry.rotateX(-Math.PI / 2);
  const anisotropy = Math.min(RUNE_ANISOTROPY, renderer.capabilities.getMaxAnisotropy());
  runeMaterials = RUNES.map(({ path, color }) => createRuneMaterial(path, color, anisotropy));
  runeMasks = RUNES.map(({ path }) => createRuneMask(path, anisotropy));
  runeGlowColors = RUNES.map(({ color }) =>
    new THREE.Color(color).lerp(new THREE.Color(RUNE_GLOW_TINT), RUNE_GLOW_WARMTH),
  );

  /**
   * Builds the stage, mortar plane and tiles for a `width` x `height` grid, replacing any built
   * before, and frames the built-in camera for it. Does not touch `grid` or the undo stack.
   */
  function buildAltar(width: number, height: number): void {
    disposeTiles();
    stageHandle?.dispose();
    const stage = createSpookyStage(sceneRoot, { width, height });
    stageHandle = stage;
    gridWidth = width;
    gridHeight = height;
    pulseRemaining = new Float32Array(width * height);
    if (hoverOutline) hoverOutline.visible = false;

    // Dark slate mortar plane beneath the 3D tiles.
    mortar = new THREE.Mesh(
      new THREE.PlaneGeometry(width + 0.1, height + 0.1),
      new THREE.MeshBasicMaterial({ color: '#211f28' }),
    );
    mortar.rotation.x = -Math.PI / 2;
    mortar.position.set(0, -0.275, 0);
    sceneRoot.add(mortar);

    // Raised 3D bevel rune tiles (top faces sit cleanly at y = 0), centred on the origin with the
    // same cell centres as CreatureRenderer's gridToWorld.
    for (let row = 0; row < height; row++) {
      for (let col = 0; col < width; col++) {
        const material = new THREE.MeshStandardMaterial({
          map: stage.stoneGrain,
          roughness: 0.96,
        });
        const mesh = new THREE.Mesh(tileGeometry, material);
        mesh.position.set(cellCenter(col, width), TILE_BASE_Y, cellCenter(row, height));
        mesh.userData = { col, row };

        sceneRoot.add(mesh);
        meshGrid[row * width + col] = mesh;
        const mark = new THREE.Mesh(markGeometry, runeMaterials[0]);
        mark.position.y = TILE_HEIGHT / 2 + RUNE_MARK_LIFT;
        mesh.add(mark);
        runeMarks[row * width + col] = mark;
        const glow = createRuneGlow(markGeometry);
        mesh.add(glow);
        runeGlows[row * width + col] = glow;
        updateMeshColor(col, row, null);
      }
    }

    if (camera) camera.far = CAMERA_FAR * Math.max(1, gridFramingScale(width, height));
    applyCameraPose(cameraMode);
  }

  /**
   * The setGridSize path: validates, rebuilds the Altar at the new size, resets the grid to an
   * empty one of that size and clears the undo stack, then refits the viewport (resize() renders
   * and calls onResize). Throws before changing anything when the size is invalid.
   */
  function resizeAltar(caller: string, width: number, height: number): void {
    assertGridSize(caller, width, height);
    buildAltar(width, height);
    grid = createInitialState({ width, height }).grid;
    undoStack.length = 0;
    resize();
  }

  buildAltar(gridWidth, gridHeight);

  // Hover indicator frame for accurate 3D painting.
  const hoverEdges = new THREE.EdgesGeometry(new THREE.BoxGeometry(0.96, 0.06, 0.96));
  const hoverMat = new THREE.LineBasicMaterial({
    color: 0x00cfff,
    transparent: true,
    opacity: 0.85,
  });
  hoverOutline = new THREE.LineSegments(hoverEdges, hoverMat);
  hoverOutline.visible = false;
  sceneRoot.add(hoverOutline);

  // ----- Raycasting pointer interaction -----
  const raycaster = new THREE.Raycaster();
  const mouse = new THREE.Vector2();
  let isPointerDown = false;
  let lastPaintedKey = '';

  /** The pointer in NDC over the altar viewport (null outside it), or over the whole canvas. */
  function pointerNdc(event: PointerEvent): { x: number; y: number } | null {
    if (!renderer) return null;
    const box = renderer.domElement.getBoundingClientRect();
    return pointerToNdc(event.clientX, event.clientY, box, altarViewport);
  }

  function raycastCell(event: PointerEvent): { col: number; row: number } | null {
    if (!renderer || !camera) return null;
    const ndc = pointerNdc(event);
    if (!ndc) return null;
    mouse.set(ndc.x, ndc.y);
    raycaster.setFromCamera(mouse, camera);
    const hits = raycaster.intersectObjects(meshGrid, false);
    if (hits.length === 0) return null;
    return hits[0].object.userData as { col: number; row: number };
  }

  function handlePointerHit(event: PointerEvent): void {
    const cell = raycastCell(event);
    if (!cell) return;
    const { col, row } = cell;

    const key = `${col},${row}`;
    if (event.type === 'pointermove' && key === lastPaintedKey) {
      return;
    }
    lastPaintedKey = key;

    if (event.type === 'pointerdown' && api.onCellClick) {
      const cancelled = api.onCellClick(col, row, event);
      if (cancelled === false) return;
    }
    if (activeTool === 'paint') api.paintCell(col, row, activeColor);
    else if (activeTool === 'erase') api.eraseCell(col, row);
  }

  renderer.domElement.addEventListener('pointerdown', (event) => {
    // Painting is off (Freecam): no stroke, no capture, no tool action.
    if (!paintingEnabled) return;
    // Outside the altar viewport (over the mixer, say): no stroke, no capture, no onCellClick.
    if (!pointerNdc(event)) return;
    isPointerDown = true;
    lastPaintedKey = '';
    // Capture the pointer so pointerup still reaches the canvas when the button is released outside it.
    try {
      renderer?.domElement.setPointerCapture(event.pointerId);
    } catch {
      // Throws for an inactive pointer id; painting still works without capture.
    }
    handlePointerHit(event);
  });

  renderer.domElement.addEventListener('pointermove', (event) => {
    // setPaintingEnabled(false) already hid the hover outline.
    if (!paintingEnabled) return;
    const cell = raycastCell(event);
    if (hoverOutline) {
      if (cell) {
        hoverOutline.visible = true;
        hoverOutline.position.set(
          cellCenter(cell.col, gridWidth),
          0.025,
          cellCenter(cell.row, gridHeight),
        );
      } else {
        hoverOutline.visible = false;
      }
    }
    if (!isPointerDown) return;
    handlePointerHit(event);
  });

  // Releasing the button, a cancelled gesture, or lost capture all end the stroke.
  const endStroke = (): void => {
    isPointerDown = false;
    lastPaintedKey = '';
  };
  renderer.domElement.addEventListener('pointerup', endStroke);
  renderer.domElement.addEventListener('pointercancel', endStroke);
  renderer.domElement.addEventListener('lostpointercapture', endStroke);

  renderer.domElement.addEventListener('pointerleave', () => {
    isPointerDown = false;
    lastPaintedKey = '';
    if (hoverOutline) hoverOutline.visible = false;
  });

  // ----- Framing and context-loss state -----

  /** Size in CSS px the camera was last framed for, and the size onResize last reported. */
  let frameWidth = 0;
  let frameHeight = 0;
  /** True between a webglcontextlost event and the next webglcontextrestored. */
  let contextLost = false;
  const contextLostCallbacks = new Set<() => void>();
  const contextRestoredCallbacks = new Set<() => void>();

  // ----- Public API object -----
  const api = {
    /**
     * Called on pointerdown over a tile, before the active tool acts, with the tile's column, row
     * and the event. Return false to cancel the paint or erase for that press. Not called for
     * drag moves, nor while painting is disabled.
     */
    onCellClick: null as ((col: number, row: number, event: PointerEvent) => boolean | void) | null,

    /**
     * Called with the new grid after paintCell, eraseCell, undo and restoreState. Not called for
     * a write that is skipped (same value) or rejected, and not called by setGridSize.
     */
    onGridChange: null as ((grid: Grid) => void) | null,

    /**
     * Called with the canvas size in CSS pixels after every resize, including the refits that
     * setCameraMode, setGridSize and a size-changing restoreState do, since those change
     * getViewportWorldHeight.
     * While setAltarViewport holds a rect it gets the rect's size instead: on those refits, when
     * setAltarViewport changes the size, and on a container resize only when the size it last
     * reported differs.
     */
    onResize: null as ((width: number, height: number) => void) | null,

    /** Color index (0–7) of the cell at (col, row), or null when it is empty or out of bounds. */
    getCellColor(col: number, row: number): number | null {
      return cellAt(grid, col, row)?.colorIndex ?? null;
    },

    /**
     * Paints (col, row) with `colorIndex` (0–7), pushes the old cell onto the undo stack, calls
     * onGridChange, pulses the tile and renders. Ignores an out-of-range color, a cell that
     * already has that color, and a cell outside the grid.
     */
    paintCell(col: number, row: number, colorIndex: number): void {
      if (colorIndex < 0 || colorIndex > 7) {
        console.warn(`paintCell: colorIndex ${colorIndex} is out of range 0–7, ignoring`);
        return;
      }
      // Skip no-op writes so a drag inside one cell does not flood the undo stack.
      if (cellAt(grid, col, row)?.colorIndex === colorIndex) return;
      const existing = cellAt(grid, col, row);
      const prev: Cell = existing ?? { colorIndex: null };
      if (undoStack.length >= UNDO_STACK_MAX) undoStack.shift();
      undoStack.push({ col, row, prev });
      try {
        grid = withCell(grid, col, row, { colorIndex: colorIndex as ColorIndex });
      } catch {
        undoStack.pop();
        return;
      }
      api.onGridChange?.(grid);
      updateMeshColor(col, row, colorIndex as ColorIndex);
      api.triggerCellPulse(col, row);
      renderNow();
    },

    /**
     * Clears (col, row), pushes the old cell onto the undo stack, calls onGridChange and renders.
     * Ignores a cell that is already empty or outside the grid.
     */
    eraseCell(col: number, row: number): void {
      // Skip no-op writes so a drag inside one cell does not flood the undo stack.
      if ((cellAt(grid, col, row)?.colorIndex ?? null) === null) return;
      const existing = cellAt(grid, col, row);
      const prev: Cell = existing ?? { colorIndex: null };
      if (undoStack.length >= UNDO_STACK_MAX) undoStack.shift();
      undoStack.push({ col, row, prev });
      try {
        grid = withCell(grid, col, row, { colorIndex: null });
      } catch {
        undoStack.pop();
        return;
      }
      api.onGridChange?.(grid);
      updateMeshColor(col, row, null);
      renderNow();
    },

    /**
     * Restores the cell changed by the latest paint or erase (the stack keeps the last 10), calls
     * onGridChange and renders. Does nothing when the stack is empty; setGridSize and
     * restoreState empty it, so Undo never crosses a grid-size change.
     */
    undo(): void {
      if (undoStack.length === 0) return;
      const entry = undoStack[undoStack.length - 1];
      try {
        grid = withCell(grid, entry.col, entry.row, entry.prev);
      } catch {
        return;
      }
      undoStack.pop();
      api.onGridChange?.(grid);
      updateMeshColor(entry.col, entry.row, entry.prev.colorIndex ?? null);
      renderNow();
    },

    /** The current grid. It is the live object, not a copy; treat it as read-only. */
    getFullState(): { grid: Grid } {
      return { grid };
    },

    /**
     * Replaces the grid with `state.grid`, clears the undo stack, calls onGridChange and redraws.
     * When `state.grid` has a different size from the Canvas, it first rebuilds at that size
     * through the setGridSize path (which also refits the camera and calls onResize). A width or
     * height that is not an integer from GRID_MIN_SIZE to GRID_MAX_SIZE throws a RangeError
     * before anything changes.
     */
    restoreState(state: { grid: Grid }): void {
      const { width, height } = state.grid;
      if (width !== gridWidth || height !== gridHeight) {
        resizeAltar('restoreState', width, height);
      }
      grid = state.grid;
      // Entries from the previous painting must not apply to the restored one.
      undoStack.length = 0;
      api.onGridChange?.(grid);
      for (let row = 0; row < gridHeight; row++) {
        for (let col = 0; col < gridWidth; col++) {
          const colorIndex = cellAt(grid, col, row)?.colorIndex ?? null;
          updateMeshColor(col, row, colorIndex);
        }
      }
      renderNow();
    },

    /**
     * Resizes the Altar to `width` x `height` cells. Rebuilds the tiles, rune marks, mortar
     * plane, raycast targets and stage, disposing the old per-tile materials and the mortar, and
     * moves the built-in camera to the framing for the new size and the current frame shape
     * (solveFraming; a pose held by setCameraPose stays put). The far plane grows with
     * max(width, height) / 16. Resets the grid to an empty grid of the new size and clears the
     * undo stack, also when the size is unchanged. Renders and calls onResize, but does not call
     * onGridChange: call restoreState right after with the content for the new size. Throws a
     * RangeError, before changing anything, unless both sides are integers from GRID_MIN_SIZE to
     * GRID_MAX_SIZE (1–64); the HUD clamps to 8–32 first.
     */
    setGridSize(width: number, height: number): void {
      resizeAltar('setGridSize', width, height);
    },

    /** The current grid size in cells (a new object on each call). */
    getGridSize(): { width: number; height: number } {
      return { width: gridWidth, height: gridHeight };
    },

    /**
     * Sets the tool used by pointer presses. 'critter' leaves cells alone; onCellClick handles
     * the press.
     */
    setActiveTool(tool: CanvasTool): void {
      activeTool = tool;
    },

    /** The tool set by setActiveTool. Defaults to 'paint'. */
    getActiveTool(): CanvasTool {
      return activeTool;
    },

    /** Sets the color index the paint tool uses. paintCell ignores values outside 0–7. */
    setActiveColor(colorIndex: number): void {
      activeColor = colorIndex;
    },

    /**
     * Switches between the tilted '3d' view and the top-down '2d' view, then refits the viewport
     * (renders and calls onResize). While setCameraPose holds the camera, only the mode and the
     * field of view change; setCameraPose(null) later moves the camera to the mode's pose.
     */
    setCameraMode(mode: CameraViewMode): void {
      cameraMode = mode;
      applyCameraPose(mode);
      resize();
    },

    /** The mode set by setCameraMode. Defaults to '3d'. */
    getCameraMode(): CameraViewMode {
      return cameraMode;
    },

    /**
     * Holds the camera at `pose` (Freecam), or releases it with null.
     * Non-null: copies the position and the normalised quaternion onto the camera on every call
     * and suspends the built-in 3D/2D poses, so setCameraMode, setGridSize and resizes leave the
     * pose alone; the field of view still follows the camera mode and the aspect. A pose with a
     * non-finite number or a zero-length quaternion is ignored.
     * Null: releases the camera and moves it to the built-in pose of the current camera mode,
     * framed for the current grid size and frame shape.
     * Does not render; the next frame shows the change.
     */
    setCameraPose(pose: CameraPose | null): void {
      if (!camera) return;
      if (pose === null) {
        cameraPoseOverridden = false;
        applyCameraPose(cameraMode);
        camera.updateMatrixWorld();
        return;
      }
      const { position: p, quaternion: q } = pose;
      const values = [p.x, p.y, p.z, q.x, q.y, q.z, q.w];
      if (!values.every((value) => Number.isFinite(value))) return;
      const length = Math.hypot(q.x, q.y, q.z, q.w);
      if (!(length > 0) || !Number.isFinite(length)) return;
      cameraPoseOverridden = true;
      camera.position.set(p.x, p.y, p.z);
      camera.quaternion.set(q.x / length, q.y / length, q.z / length, q.w / length);
      // Keep matrixWorld current for anything that projects through the camera before the render.
      camera.updateMatrixWorld();
    },

    /** True while setCameraPose holds the camera. */
    isCameraPoseOverridden(): boolean {
      return cameraPoseOverridden;
    },

    /**
     * Turns pointer editing on or off (on by default). While off, pointer presses and moves do
     * not raycast, paint, erase, call onCellClick or take pointer capture, and the hover outline
     * stays hidden. Turning it off ends a stroke in progress. paintCell, eraseCell and undo still
     * work when called directly.
     */
    setPaintingEnabled(enabled: boolean): void {
      paintingEnabled = enabled;
      if (enabled) return;
      endStroke();
      if (hoverOutline) hoverOutline.visible = false;
    },

    /** False while setPaintingEnabled(false) is in effect. */
    isPaintingEnabled(): boolean {
      return paintingEnabled;
    },

    /**
     * Starts a bounce and glow flash on the tile at (col, row), and lights the inside of its
     * carving in the slot colour (painted tiles only); tickEffects fades both over the pulse.
     * Ignores cells outside the grid.
     */
    triggerCellPulse(col: number, row: number): void {
      if (col < 0 || col >= gridWidth || row < 0 || row >= gridHeight) return;
      pulseRemaining[row * gridWidth + col] = PULSE_DURATION;
    },

    /**
     * Advances the tile bounces, the carving glows, and the stage's lantern flicker and motes.
     * Call once per frame with the elapsed and frame-delta times in seconds. With reducedMotion
     * the tiles stay still and the flash and the carving glow are softer.
     */
    tickEffects(elapsedSec: number, dt: number, reducedMotion: boolean): void {
      stageHandle?.update(elapsedSec);
      const glowPeak = reducedMotion ? RUNE_GLOW_PEAK_REDUCED : RUNE_GLOW_PEAK;
      for (let i = 0; i < meshGrid.length; i += 1) {
        const rem = pulseRemaining[i];
        const mesh = meshGrid[i];
        if (!mesh) continue;
        if (rem <= 0) continue;
        const nextRem = Math.max(0, rem - dt);
        pulseRemaining[i] = nextRem;
        const t = nextRem / PULSE_DURATION;
        const lift = reducedMotion ? 0 : Math.sin(t * Math.PI) * 0.14;
        mesh.position.y = TILE_BASE_Y + lift;
        mesh.material.emissiveIntensity = RUNE_EMISSIVE + (reducedMotion ? 0.25 : 0.57) * t;
        // The approved preview's ease: bright at the hit, falling off quadratically. The glow is
        // drawn only while the tile pulses and has a carving; at the end it is hidden again.
        const glow = runeGlows[i];
        glow.material.opacity = glowPeak * t * t;
        glow.visible = nextRem > 0 && runeMarks[i].visible;
      }
    },

    /**
     * World units the viewport height spans at the built-in camera's aim point: twice the
     * visible half-height of the built-in framing (solveFraming) for the current camera mode,
     * grid size and frame shape. That equals 2 * distance * tan(camera.fov / 2) for the built-in
     * pose, so it changes with each of the four. Divide the drawing-buffer height by it for
     * pixels per world unit; while setAltarViewport holds a rect, divide the altar viewport's
     * height in buffer pixels instead. A setCameraPose pose does not change it.
     */
    getViewportWorldHeight(): number {
      return 2 * getBaseParams(cameraMode, frameAspect).visibleHalfHeight;
    },

    /** The scene, camera and renderer, for effects (lighting, bloom) and Freecam listeners. */
    getSceneHandles(): {
      scene: THREE.Scene;
      camera: THREE.PerspectiveCamera;
      renderer: THREE.WebGLRenderer;
    } {
      if (!scene || !camera || !renderer)
        throw new Error('getSceneHandles() called before initCanvas()');
      return { scene, camera, renderer };
    },

    /**
     * Replaces Canvas's own renderer.render call (after edits and resizes) with `fn`, for
     * example a bloom composer. Null restores the default. A render manager set by
     * setRenderManager takes precedence over it.
     */
    setRenderOverride(fn: (() => void) | null): void {
      renderOverride = fn;
    },

    /**
     * Hands the drawing buffer, the canvas element's box and every render to `manager` (the
     * Frame_Manager), or takes them back with null.
     * Non-null: Canvas no longer calls renderer.setSize or renders itself, and never moves or
     * sizes the canvas element; CSS or the manager owns its box, which may cover more than the
     * altar (the whole HUD overlay, say). When Canvas held the size until now, it first removes
     * the inline width and height its renderer.setSize wrote on the element (display: block
     * stays). Then it calls `manager.syncSizes()` once. A manager that does not size the element
     * needs CSS that does; without either, the element shows at its drawing buffer size.
     * Wherever Canvas renders (paintCell, eraseCell, undo, restoreState, setGridSize,
     * setCameraMode, resizes, a context restore) it calls `manager.renderFrame()`, ahead of any
     * render override. A container or window resize calls `manager.syncSizes()` instead of
     * renderer.setSize. Where ResizeObserver exists, a size change of the canvas element alone
     * (the overlay grows while the container does not) also calls `manager.syncSizes()`, without
     * rendering. Canvas still frames the camera (aspect, fov and the built-in pose), from the
     * altar viewport when one is set, else from the container as before. Setting a manager does
     * not render.
     * Null, after a manager: stops watching the canvas element, restores the default path
     * (render override, else renderer.render) and refits once like a resize: renderer.setSize to
     * the container (which writes the element's inline width and height again), camera framing,
     * onResize, render. The pixel ratio is left as the manager set it.
     */
    setRenderManager(manager: RenderManager | null): void {
      const previous = renderManager;
      renderManager = manager;
      if (manager === null) {
        if (previous === null) return;
        watchCanvasElement(false);
        resize();
        return;
      }
      if (previous === null) releaseCanvasElementSize();
      manager.syncSizes();
      watchCanvasElement(true);
    },

    /**
     * Limits picking and camera framing to `rect`, the altar's part of the canvas, or restores
     * the whole canvas with null. `rect` is in CSS pixels relative to the canvas element's
     * top-left corner, y down (the Frame_Manager's Layout_Area convention, with `width` and
     * `height` for its `w` and `h`), wherever CSS puts that element. While a render manager is
     * set, Canvas never moves or sizes the canvas element; CSS or the manager owns its box, so
     * the element may cover the whole HUD overlay with the rect inside it. A rect with a
     * non-finite field, or a width or height that is not above 0, is ignored and the previous
     * one is kept.
     * Picking: every pointer event reads the canvas element's getBoundingClientRect, subtracts
     * the rect's offset and maps the rect to NDC; outside the rect the pointer hits nothing,
     * hides the hover outline, starts no stroke and does not call onCellClick.
     * Framing: the camera's aspect and fov, and the built-in camera's distance, come from the
     * rect's shape, so the grid fits it (a pose held by setCameraPose stays put). When the size
     * used for framing changes, refits the camera and calls onResize with it. Does not render;
     * the next frame shows the change.
     */
    setAltarViewport(rect: AltarViewportRect | null): void {
      if (rect !== null && !isValidAltarViewport(rect)) return;
      altarViewport =
        rect === null ? null : { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
      const frame = altarViewport ?? containerSize();
      if (frame.width === frameWidth && frame.height === frameHeight) return;
      frameCamera(frame.width, frame.height);
      api.onResize?.(frame.width, frame.height);
    },

    /**
     * Calls `cb` when the WebGL context is lost (`webglcontextlost` on the canvas). Canvas calls
     * preventDefault on the event first, so the browser can restore the context. A callback that
     * throws is logged and does not stop the others. Returns a function that unsubscribes `cb`.
     */
    onContextLost(cb: () => void): () => void {
      return subscribe(contextLostCallbacks, cb);
    },

    /**
     * Calls `cb` when the WebGL context comes back (`webglcontextrestored` on the canvas), after
     * Canvas has marked its rune carving textures, glow masks and the stage's stone grain for
     * upload and before it renders once (render manager, else render override, else
     * renderer.render). A callback that throws is logged and does not stop the others. Returns a
     * function that unsubscribes `cb`.
     */
    onContextRestored(cb: () => void): () => void {
      return subscribe(contextRestoredCallbacks, cb);
    },

    /** True between a `webglcontextlost` event and the next `webglcontextrestored`. */
    isContextLost(): boolean {
      return contextLost;
    },
  };

  // ----- Resize handling -----

  /** The container's size in CSS px, FALLBACK_SIZE for a side that reports 0. */
  function containerSize(): { width: number; height: number } {
    return {
      width: container.clientWidth || FALLBACK_SIZE,
      height: container.clientHeight || FALLBACK_SIZE,
    };
  }

  /**
   * Frames the camera for a `width` x `height` frame and records that size and its aspect: sets
   * the camera's aspect and fov, then moves the built-in camera to the framing for the new shape.
   * Every frame-shape change (resize, setAltarViewport set, changed or cleared) comes through
   * here. A pose held by setCameraPose stays put; only its fov and aspect follow the frame.
   */
  function frameCamera(width: number, height: number): void {
    frameWidth = width;
    frameHeight = height;
    frameAspect = width / height;
    if (!camera) return;
    camera.fov = framingFov(getBaseParams(cameraMode, frameAspect).baseFov, frameAspect);
    camera.aspect = frameAspect;
    camera.updateProjectionMatrix();
    applyCameraPose(cameraMode);
    // Keep matrixWorld current so a pick before the next render already sees the new pose.
    camera.updateMatrixWorld();
  }

  /**
   * Sizes the drawing buffer to the container (or asks the render manager to sync), frames the
   * camera for the altar viewport or the container, calls onResize and renders. `notify` is
   * 'always' for the refits that change getViewportWorldHeight and for container resizes without
   * an altar viewport; 'ifChanged' calls onResize only when the framed size changed.
   */
  function resize(notify: 'always' | 'ifChanged' = 'always'): void {
    if (!renderer || !camera) return;
    const size = containerSize();
    if (renderManager) renderManager.syncSizes();
    else renderer.setSize(size.width, size.height);

    const frame = altarViewport ?? size;
    const changed = frame.width !== frameWidth || frame.height !== frameHeight;
    frameCamera(frame.width, frame.height);

    if (notify === 'always' || changed) api.onResize?.(frame.width, frame.height);

    renderNow();
  }

  /** ResizeObserver / window resize: onResize only on a size change while a rect is set. */
  function onContainerResize(): void {
    resize(altarViewport ? 'ifChanged' : 'always');
  }

  const canvasElement = renderer.domElement;
  /** Watches the container, and the canvas element while a render manager is set. */
  let resizeObserver: ResizeObserver | null = null;
  let watchingCanvasElement = false;

  /**
   * Removes the inline width and height renderer.setSize wrote on the canvas element, so CSS or
   * the render manager sizes it. Leaves display: block alone.
   */
  function releaseCanvasElementSize(): void {
    canvasElement.style.removeProperty('width');
    canvasElement.style.removeProperty('height');
  }

  /** Starts or stops watching the canvas element's own box. Does nothing without ResizeObserver. */
  function watchCanvasElement(watch: boolean): void {
    if (!resizeObserver || watch === watchingCanvasElement) return;
    if (watch) resizeObserver.observe(canvasElement);
    else resizeObserver.unobserve(canvasElement);
    watchingCanvasElement = watch;
  }

  /**
   * A container change refits through onContainerResize, which also syncs a render manager. A
   * change of the canvas element alone only asks the render manager to sync. Canvas writes no
   * element size while a manager is set, so this cannot feed itself.
   */
  function onObservedResize(entries: readonly ResizeObserverEntry[]): void {
    if (entries.some((entry) => entry.target === container)) onContainerResize();
    else renderManager?.syncSizes();
  }

  resize();

  if (typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(onObservedResize);
    resizeObserver.observe(container);
  } else {
    window.addEventListener('resize', onContainerResize);
  }

  // ----- WebGL context loss -----

  /**
   * Marks the textures Canvas owns for upload: the rune carving textures, the glow masks and
   * the stage's stone grain. The turf texture inside the stage is not reachable from here; three
   * re-uploads it anyway, because its own restore handler (registered first) starts from empty
   * GPU state.
   */
  function markTexturesForUpload(): void {
    for (const material of runeMaterials) {
      if (material.map) material.map.needsUpdate = true;
    }
    for (const mask of runeMasks) mask.needsUpdate = true;
    if (stageHandle) stageHandle.stoneGrain.needsUpdate = true;
  }

  renderer.domElement.addEventListener('webglcontextlost', (event) => {
    event.preventDefault();
    contextLost = true;
    notifyAll(contextLostCallbacks, 'onContextLost');
  });

  renderer.domElement.addEventListener('webglcontextrestored', () => {
    contextLost = false;
    markTexturesForUpload();
    notifyAll(contextRestoredCallbacks, 'onContextRestored');
    renderNow();
  });

  return api;
}
