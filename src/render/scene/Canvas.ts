/**
 * Canvas.ts
 * Main Three.js 3D canvas module for TombsPad.
 *
 * Owns the Three.js scene, perspective camera (tilted 3D / top-down 2D),
 * WebGLRenderer, 16x16 raised 3D rune tiles with beat bounce + hover ring, and spooky stage.
 * Handles paint/erase actions, undo stack, and grid state restoration.
 */

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { cellAt, withCell } from '../../core/model/grid';
import { createInitialState } from '../../core/model/state';
import type { Grid, Cell, ColorIndex } from '../../core/model/types';
import { createSpookyStage, type SpookyStageHandle } from './spookyStage';
import { drawRune, RUNES } from './runePalette';

/** Tools selectable on the canvas. */
export type CanvasTool = 'paint' | 'erase' | 'critter';

/** Camera perspective presets. */
export type CameraViewMode = '3d' | '2d';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const GRID_SIZE = 16; // 16x16 grid

const STONE_TINTS = [0x4e4b55, 0x504d56, 0x54505a, 0x4b4853, 0x514d54];
const RUNE_EMISSIVE = 0.28;

/** Maximum entries retained in the undo stack */
const UNDO_STACK_MAX = 10;

const BASE_HALF_EXTENT_3D = 11.05;
const BASE_FOV_3D = 34;
const TILT_DEG = 28;
const TARGET_Z_3D = 0.8;

const BASE_HALF_EXTENT_2D = 11.4;
const BASE_FOV_2D = 14;
const TARGET_Z_2D = 0;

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

/** LIFO stack of { col, row, prev } snapshots, max length UNDO_STACK_MAX */
const undoStack: Array<{ col: number; row: number; prev: Cell }> = [];

/** Currently active tool */
let activeTool: CanvasTool = 'paint';

/** Currently active color index (0–7) */
let activeColor = 0;

/** Camera view mode ('3d' subtle front-tilted perspective default or '2d' top-down) */
let cameraMode: CameraViewMode = '3d';

type RuneMark = THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
type StoneTile = THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;

/** Flat tile arrays. Index = row * 16 + col. The raycaster only sees the stone surfaces. */
let meshGrid: StoneTile[] = [];
let runeMarks: RuneMark[] = [];
let runeMaterials: THREE.MeshBasicMaterial[] = [];

/** Active vertical pulse timers (in seconds remaining) per cell index. */
const pulseRemaining = new Float32Array(GRID_SIZE * GRID_SIZE);
const PULSE_DURATION = 0.34;

/** Hover frame mesh over the pointed cell */
let hoverOutline: THREE.LineSegments | null = null;

/** Override render callback (e.g. for external render loops) */
let renderOverride: (() => void) | null = null;

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

function createRuneMaterial(path: string, color: string): THREE.MeshBasicMaterial {
  const map = new THREE.CanvasTexture(drawRune(path));
  map.colorSpace = THREE.SRGBColorSpace;
  const ink = new THREE.Color(color).lerp(new THREE.Color('#fff2d7'), 0.36);
  return new THREE.MeshBasicMaterial({ color: ink, map, transparent: true, depthWrite: false });
}

function updateMeshColor(col: number, row: number, colorIndex: ColorIndex | null): void {
  const index = row * GRID_SIZE + col;
  const mesh = meshGrid[index];
  if (!mesh) return;
  const material = mesh.material;
  const mark = runeMarks[index];
  material.color.set(STONE_TINTS[(col * 3 + row * 7) % STONE_TINTS.length]);
  mark.visible = colorIndex !== null;
  if (colorIndex !== null) {
    const hex = RUNES[colorIndex].color;
    material.emissive.set(hex);
    material.color.lerp(material.emissive, 0.18);
    material.emissiveIntensity = RUNE_EMISSIVE;
    mark.material = runeMaterials[colorIndex];
  } else {
    material.emissive.set(0x000000);
  }
}

function getBaseParams(mode: CameraViewMode): {
  readonly baseHalfExtent: number;
  readonly baseFov: number;
  readonly distance: number;
  readonly targetZ: number;
} {
  const baseHalfExtent = mode === '3d' ? BASE_HALF_EXTENT_3D : BASE_HALF_EXTENT_2D;
  const baseFov = mode === '3d' ? BASE_FOV_3D : BASE_FOV_2D;
  const distance = baseHalfExtent / Math.tan(THREE.MathUtils.degToRad(baseFov / 2));
  const targetZ = mode === '3d' ? TARGET_Z_3D : TARGET_Z_2D;
  return { baseHalfExtent, baseFov, distance, targetZ };
}

function applyCameraPose(mode: CameraViewMode): void {
  if (!camera) return;
  const { distance, targetZ } = getBaseParams(mode);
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

// ---------------------------------------------------------------------------
// Initialization
// ---------------------------------------------------------------------------

/**
 * Initialize the Three.js canvas inside the given container element.
 * Sets up the scene, 3D camera, renderer, spooky altar stage, and 16x16 3D tile grid.
 */
export function initCanvas(container: HTMLElement) {
  scene = new THREE.Scene();

  if (stageHandle) {
    stageHandle.dispose();
  }
  stageHandle = createSpookyStage(scene);

  camera = new THREE.PerspectiveCamera(BASE_FOV_3D, 1, 0.1, 200);
  cameraMode = '3d';
  applyCameraPose(cameraMode);

  renderer = new THREE.WebGLRenderer({ antialias: true });
  // Sharp on HiDPI screens; capped at 2 to keep phones with 3x screens fast.
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  // Block display removes the inline-canvas line-box gap that would otherwise make the ResizeObserver grow the canvas in a loop.
  renderer.domElement.style.display = 'block';
  // Start at the fallback size so an auto-height container measures 512px instead of the canvas element's default 300×150.
  renderer.setSize(FALLBACK_SIZE, FALLBACK_SIZE);
  container.appendChild(renderer.domElement);

  // Dark slate mortar plane beneath the 3D tiles.
  const mortarGeo = new THREE.PlaneGeometry(16.1, 16.1);
  const mortarMat = new THREE.MeshBasicMaterial({ color: '#211f28' });
  const mortar = new THREE.Mesh(mortarGeo, mortarMat);
  mortar.rotation.x = -Math.PI / 2;
  mortar.position.set(0, -0.275, 0);
  scene.add(mortar);

  // Raised 3D bevel rune tiles (top faces sit cleanly at y = 0).
  const geometry = new RoundedBoxGeometry(0.93, TILE_HEIGHT, 0.93, 1, 0.045);
  const markGeometry = new THREE.PlaneGeometry(0.77, 0.77);
  markGeometry.rotateX(-Math.PI / 2);
  meshGrid = [];
  runeMarks = [];
  runeMaterials = RUNES.map(({ path, color }) => createRuneMaterial(path, color));
  pulseRemaining.fill(0);

  for (let row = 0; row < GRID_SIZE; row++) {
    for (let col = 0; col < GRID_SIZE; col++) {
      const material = new THREE.MeshStandardMaterial({
        map: stageHandle.stoneGrain,
        roughness: 0.96,
      });
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(col - 7.5, TILE_BASE_Y, row - 7.5);
      mesh.userData = { col, row };

      scene.add(mesh);
      meshGrid[row * GRID_SIZE + col] = mesh;
      const mark = new THREE.Mesh(markGeometry, runeMaterials[0]);
      mark.position.y = TILE_HEIGHT / 2 + 0.007;
      mesh.add(mark);
      runeMarks[row * GRID_SIZE + col] = mark;
      updateMeshColor(col, row, null);
    }
  }

  // Hover indicator frame for accurate 3D painting.
  const hoverEdges = new THREE.EdgesGeometry(new THREE.BoxGeometry(0.96, 0.06, 0.96));
  const hoverMat = new THREE.LineBasicMaterial({
    color: 0x00cfff,
    transparent: true,
    opacity: 0.85,
  });
  hoverOutline = new THREE.LineSegments(hoverEdges, hoverMat);
  hoverOutline.visible = false;
  scene.add(hoverOutline);

  // ----- Raycasting pointer interaction -----
  const raycaster = new THREE.Raycaster();
  const mouse = new THREE.Vector2();
  let isPointerDown = false;
  let lastPaintedKey = '';

  function raycastCell(event: PointerEvent): { col: number; row: number } | null {
    if (!renderer || !camera) return null;
    const rect = renderer.domElement.getBoundingClientRect();
    mouse.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    mouse.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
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
    const cell = raycastCell(event);
    if (hoverOutline) {
      if (cell) {
        hoverOutline.visible = true;
        hoverOutline.position.set(cell.col - 7.5, 0.025, cell.row - 7.5);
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

  // ----- Public API object -----
  const api = {
    onCellClick: null as ((col: number, row: number, event: PointerEvent) => boolean | void) | null,
    onGridChange: null as ((grid: Grid) => void) | null,
    onResize: null as ((width: number, height: number) => void) | null,

    getCellColor(col: number, row: number): number | null {
      return cellAt(grid, col, row)?.colorIndex ?? null;
    },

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
      if (renderOverride) renderOverride();
      else if (renderer && scene && camera) renderer.render(scene, camera);
    },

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
      if (renderOverride) renderOverride();
      else if (renderer && scene && camera) renderer.render(scene, camera);
    },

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
      if (renderOverride) renderOverride();
      else if (renderer && scene && camera) renderer.render(scene, camera);
    },

    getFullState(): { grid: Grid } {
      return { grid };
    },

    restoreState(state: { grid: Grid }): void {
      grid = state.grid;
      // Entries from the previous painting must not apply to the restored one.
      undoStack.length = 0;
      api.onGridChange?.(grid);
      for (let row = 0; row < GRID_SIZE; row++) {
        for (let col = 0; col < GRID_SIZE; col++) {
          const colorIndex = cellAt(grid, col, row)?.colorIndex ?? null;
          updateMeshColor(col, row, colorIndex);
        }
      }
      if (renderOverride) renderOverride();
      else if (renderer && scene && camera) renderer.render(scene, camera);
    },

    setActiveTool(tool: CanvasTool): void {
      activeTool = tool;
    },

    getActiveTool(): CanvasTool {
      return activeTool;
    },

    setActiveColor(colorIndex: number): void {
      activeColor = colorIndex;
    },

    setCameraMode(mode: CameraViewMode): void {
      cameraMode = mode;
      applyCameraPose(mode);
      resize();
    },

    getCameraMode(): CameraViewMode {
      return cameraMode;
    },

    /** Trigger a 3D bounce and glow flash on the tile at (col, row). */
    triggerCellPulse(col: number, row: number): void {
      if (col < 0 || col >= GRID_SIZE || row < 0 || row >= GRID_SIZE) return;
      pulseRemaining[row * GRID_SIZE + col] = PULSE_DURATION;
    },

    /** Advance 3D tile bounce animations and spooky lantern/firefly atmosphere. */
    tickEffects(elapsedSec: number, dt: number, reducedMotion: boolean): void {
      stageHandle?.update(elapsedSec);
      for (let i = 0; i < GRID_SIZE * GRID_SIZE; i += 1) {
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
      }
    },

    getViewportWorldHeight(): number {
      const { distance } = getBaseParams(cameraMode);
      const fov = camera ? camera.fov : BASE_FOV_3D;
      return 2 * distance * Math.tan(THREE.MathUtils.degToRad(fov / 2));
    },

    getSceneHandles(): {
      scene: THREE.Scene;
      camera: THREE.PerspectiveCamera;
      renderer: THREE.WebGLRenderer;
    } {
      if (!scene || !camera || !renderer)
        throw new Error('getSceneHandles() called before initCanvas()');
      return { scene, camera, renderer };
    },

    setRenderOverride(fn: (() => void) | null): void {
      renderOverride = fn;
    },
  };

  // ----- Resize handling -----

  function resize(): void {
    if (!renderer || !camera) return;
    const w = container.clientWidth || FALLBACK_SIZE;
    const h = container.clientHeight || FALLBACK_SIZE;
    renderer.setSize(w, h);

    const aspect = w / h;
    const { baseFov } = getBaseParams(cameraMode);
    if (aspect >= 1) {
      camera.fov = baseFov;
    } else {
      const baseHalfTan = Math.tan(THREE.MathUtils.degToRad(baseFov / 2));
      camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(baseHalfTan / aspect));
    }
    camera.aspect = aspect;
    camera.updateProjectionMatrix();

    api.onResize?.(w, h);

    if (renderOverride) renderOverride();
    else if (scene) renderer.render(scene, camera);
  }

  resize();

  if (typeof ResizeObserver !== 'undefined') {
    new ResizeObserver(resize).observe(container);
  } else {
    window.addEventListener('resize', resize);
  }

  return api;
}
