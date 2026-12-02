/**
 * Canvas.ts
 * Main Three.js 3D canvas module for TombsPad.
 *
 * Owns the Three.js scene, OrthographicCamera, WebGLRenderer, and 16×16 mesh grid.
 * Handles paint/erase actions, undo stack, and state serialization.
 */

import * as THREE from 'three';
import { cellAt, withCell } from '../../core/model/grid';
import { createInitialState } from '../../core/model/state';
import type { Grid, Cell, ColorIndex } from '../../core/model/types';

/** Tools selectable on the canvas. */
export type CanvasTool = 'paint' | 'erase' | 'critter';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const GRID_SIZE = 16; // 16×16 grid

/** 8 Halloween-themed colors, index 0–7 */
const COLOR_PALETTE: string[] = [
  '#ff6b00', // orange
  '#8b00ff', // purple
  '#00ff41', // green
  '#ff0040', // red
  '#ffff00', // yellow
  '#00cfff', // cyan
  '#ff69b4', // pink
  '#ffffff', // white
];

/** Default unpainted cell color */
const UNPAINTED_COLOR = '#1a0a2e';

/** Maximum entries retained in the undo stack */
const UNDO_STACK_MAX = 10;

/** Half-extent of the orthographic frustum on its shorter axis, in world units */
const CAMERA_HALF_EXTENT = 8;

/** Fallback canvas size in CSS pixels when the container reports 0 */
const FALLBACK_SIZE = 512;

// ---------------------------------------------------------------------------
// Module-level state (initialized by initCanvas)
// ---------------------------------------------------------------------------

let scene: THREE.Scene | null = null;
let camera: THREE.OrthographicCamera | null = null;
let renderer: THREE.WebGLRenderer | null = null;

/** Grid state from core/model */
let grid: Grid = createInitialState().grid;

/** LIFO stack of { col, row, prev } snapshots, max length UNDO_STACK_MAX */
const undoStack: Array<{ col: number; row: number; prev: Cell }> = [];

/** Currently active tool */
let activeTool: CanvasTool = 'paint';

/** Currently active color index (0–7) */
let activeColor = 0;

/** Flat array of 256 THREE.Mesh objects. Index = row * 16 + col. */
let meshGrid: THREE.Mesh[] = [];

/** Override render callback (e.g. for external render loops) */
let renderOverride: (() => void) | null = null;

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

/**
 * Update a mesh's material color based on a ColorIndex (or null for unpainted).
 */
function updateMeshColor(col: number, row: number, colorIndex: ColorIndex | null): void {
  const index = row * GRID_SIZE + col;
  const mesh = meshGrid[index];
  if (!mesh) return;
  const material = mesh.material as THREE.MeshBasicMaterial;
  material.color.set(colorIndex !== null ? COLOR_PALETTE[colorIndex] : UNPAINTED_COLOR);
}

// ---------------------------------------------------------------------------
// Initialization
// ---------------------------------------------------------------------------

/**
 * Initialize the Three.js canvas inside the given container element.
 *
 * Sets up the scene, camera, renderer, and 16×16 mesh grid.
 * Returns the public API object.
 */
export function initCanvas(container: HTMLElement) {
  // ----- Scene -----
  scene = new THREE.Scene();
  scene.background = new THREE.Color('#0d0d1a');

  // ----- Camera -----
  // OrthographicCamera looking straight down the Y-axis. The frustum starts square
  // and is refitted to the container's aspect ratio by resize() below.
  camera = new THREE.OrthographicCamera(
    -CAMERA_HALF_EXTENT,
    CAMERA_HALF_EXTENT,
    CAMERA_HALF_EXTENT,
    -CAMERA_HALF_EXTENT,
    0.1,
    100,
  );
  camera.position.set(0, 10, 0);
  camera.lookAt(0, 0, 0);
  camera.up.set(0, 0, -1);

  // ----- Renderer -----
  // Sized by resize() once the public API object exists.
  renderer = new THREE.WebGLRenderer({ antialias: true });
  // Sharp on HiDPI screens; capped at 2 to keep phones with 3x screens fast.
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  // Block display removes the inline-canvas line-box gap that would otherwise make the ResizeObserver grow the canvas in a loop.
  renderer.domElement.style.display = 'block';
  // Start at the fallback size so an auto-height container measures 512px instead of the canvas element's default 300×150.
  renderer.setSize(FALLBACK_SIZE, FALLBACK_SIZE);
  container.appendChild(renderer.domElement);

  // ----- Mesh grid -----
  const geometry = new THREE.PlaneGeometry(1, 1);

  meshGrid = [];
  for (let row = 0; row < GRID_SIZE; row++) {
    for (let col = 0; col < GRID_SIZE; col++) {
      const material = new THREE.MeshBasicMaterial({
        color: new THREE.Color(UNPAINTED_COLOR),
      });
      const mesh = new THREE.Mesh(geometry, material);

      // Position on XZ plane; Y=0
      mesh.position.set(col - 7.5, 0, row - 7.5);

      // Rotate so the PlaneGeometry (which faces +Z by default) faces +Y (up)
      mesh.rotation.x = -Math.PI / 2;

      mesh.userData = { col, row };

      scene.add(mesh);
      meshGrid[row * GRID_SIZE + col] = mesh;
    }
  }

  // ----- Raycasting pointer interaction -----
  const raycaster = new THREE.Raycaster();
  const mouse = new THREE.Vector2();
  let isPointerDown = false;

  /**
   * Convert a pointer event's client coords to NDC and run a raycast.
   * Fires onCellClick only on pointerdown; if it returns false, skips the tool action.
   * Calls paintCell or eraseCell based on activeTool ('critter' is handled by onCellClick).
   */
  function handlePointerHit(event: PointerEvent): void {
    if (!renderer || !camera) return;
    const rect = renderer.domElement.getBoundingClientRect();
    mouse.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    mouse.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;

    raycaster.setFromCamera(mouse, camera);
    const hits = raycaster.intersectObjects(meshGrid);

    if (hits.length > 0) {
      const hit = hits[0];
      const { col, row } = hit.object.userData as { col: number; row: number };

      if (event.type === 'pointerdown' && api.onCellClick) {
        const cancelled = api.onCellClick(col, row, event);
        if (cancelled === false) return;
      }
      if (activeTool === 'paint') api.paintCell(col, row, activeColor);
      else if (activeTool === 'erase') api.eraseCell(col, row);
      // 'critter' tool handled by onCellClick
    }
  }

  renderer.domElement.addEventListener('pointerdown', (event) => {
    isPointerDown = true;
    // Capture the pointer so pointerup still reaches the canvas when the button is released outside it.
    try {
      renderer?.domElement.setPointerCapture(event.pointerId);
    } catch {
      // Throws for an inactive pointer id; painting still works without capture.
    }
    handlePointerHit(event);
  });

  renderer.domElement.addEventListener('pointermove', (event) => {
    if (!isPointerDown) return;
    handlePointerHit(event);
  });

  // Releasing the button, a cancelled gesture, or lost capture all end the stroke.
  const endStroke = (): void => {
    isPointerDown = false;
  };
  renderer.domElement.addEventListener('pointerup', endStroke);
  renderer.domElement.addEventListener('pointercancel', endStroke);
  renderer.domElement.addEventListener('lostpointercapture', endStroke);

  // ----- Public API object -----
  const api = {
    /**
     * Optional callback fired when a cell is clicked (pointerdown only), before tool action.
     * Return false to cancel the tool action.
     */
    onCellClick: null as ((col: number, row: number, event: PointerEvent) => boolean | void) | null,

    /**
     * Optional callback fired after paint, erase, undo and restoreState with the new
     * immutable Grid. Not fired when a write fails or is rejected.
     * main.ts should use it to keep `state.grid` in sync, e.g.
     * `canvas.onGridChange = (grid) => { state = { ...state, grid }; }`.
     */
    onGridChange: null as ((grid: Grid) => void) | null,

    /**
     * Fires after the canvas has been resized, with the new size in CSS pixels.
     * Use it to resize post-processing, e.g. `canvas.onResize = (w, h) => bloom.setSize(w, h)`.
     */
    onResize: null as ((width: number, height: number) => void) | null,

    /**
     * Returns the ColorIndex stored for the cell at (col, row), or null if unpainted.
     */
    getCellColor(col: number, row: number): number | null {
      return cellAt(grid, col, row)?.colorIndex ?? null;
    },

    /**
     * Paint a cell with the given ColorIndex.
     * Pushes the previous state onto the undo stack (capped at UNDO_STACK_MAX).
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
      if (renderOverride) renderOverride();
      else if (renderer && scene && camera) renderer.render(scene, camera);
    },

    /**
     * Erase a cell (set its color to null).
     * Pushes the previous state onto the undo stack (capped at UNDO_STACK_MAX).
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
      if (renderOverride) renderOverride();
      else if (renderer && scene && camera) renderer.render(scene, camera);
    },

    /**
     * Undo the most recent paint or erase action.
     * No-op if the undo stack is empty.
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
      if (renderOverride) renderOverride();
      else if (renderer && scene && camera) renderer.render(scene, camera);
    },

    /**
     * Returns a serializable snapshot of the full canvas state.
     */
    getFullState(): { grid: Grid } {
      return { grid };
    },

    /**
     * Restore the canvas to a previously captured state.
     */
    restoreState(state: { grid: Grid }): void {
      grid = state.grid;
      // Entries from the previous painting must not apply to the restored one.
      undoStack.length = 0;
      api.onGridChange?.(grid);
      // re-render all meshes
      for (let row = 0; row < GRID_SIZE; row++) {
        for (let col = 0; col < GRID_SIZE; col++) {
          const colorIndex = cellAt(grid, col, row)?.colorIndex ?? null;
          updateMeshColor(col, row, colorIndex);
        }
      }
      if (renderOverride) renderOverride();
      else if (renderer && scene && camera) renderer.render(scene, camera);
    },

    /**
     * Set the active tool.
     */
    setActiveTool(tool: CanvasTool): void {
      activeTool = tool;
    },

    /**
     * Returns the currently active tool.
     */
    getActiveTool(): CanvasTool {
      return activeTool;
    },

    /**
     * Set the active paint color index.
     */
    setActiveColor(colorIndex: number): void {
      activeColor = colorIndex;
    },

    /**
     * Access the underlying Three.js scene handles.
     * Throws if called before initCanvas() has completed setup.
     */
    getSceneHandles(): {
      scene: THREE.Scene;
      camera: THREE.OrthographicCamera;
      renderer: THREE.WebGLRenderer;
    } {
      if (!scene || !camera || !renderer)
        throw new Error('getSceneHandles() called before initCanvas()');
      return { scene, camera, renderer };
    },

    /**
     * Override the default renderer.render() call after a paint/erase/undo action.
     * Pass null to restore the default behaviour.
     */
    setRenderOverride(fn: (() => void) | null): void {
      renderOverride = fn;
    },
  };

  // ----- Resize handling -----

  /**
   * Match the renderer to the container size and refit the orthographic frustum
   * so the whole 16×16 grid stays visible and cells stay square.
   * Defined after `api` so it can never run before `api` is assigned.
   */
  function resize(): void {
    if (!renderer || !camera) return;
    const w = container.clientWidth || FALLBACK_SIZE;
    const h = container.clientHeight || FALLBACK_SIZE;
    renderer.setSize(w, h);

    const aspect = w / h;
    if (aspect >= 1) {
      camera.left = -CAMERA_HALF_EXTENT * aspect;
      camera.right = CAMERA_HALF_EXTENT * aspect;
      camera.top = CAMERA_HALF_EXTENT;
      camera.bottom = -CAMERA_HALF_EXTENT;
    } else {
      camera.left = -CAMERA_HALF_EXTENT;
      camera.right = CAMERA_HALF_EXTENT;
      camera.top = CAMERA_HALF_EXTENT / aspect;
      camera.bottom = -CAMERA_HALF_EXTENT / aspect;
    }
    camera.updateProjectionMatrix();

    api.onResize?.(w, h);

    if (renderOverride) renderOverride();
    else if (scene) renderer.render(scene, camera);
  }

  // Size the renderer and frustum before the first frame.
  resize();

  if (typeof ResizeObserver !== 'undefined') {
    new ResizeObserver(resize).observe(container);
  } else {
    window.addEventListener('resize', resize);
  }

  return api;
}
