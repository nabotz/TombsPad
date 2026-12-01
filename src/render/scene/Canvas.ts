/**
 * Canvas.ts
 * Main Three.js 3D canvas module for TombsPad.
 *
 * Owns the Three.js scene, OrthographicCamera, WebGLRenderer, and 16×16 mesh grid.
 * Handles paint/erase actions, undo stack, and state serialization.
 */

import * as THREE from 'three';
import { cellAt, withCell, createInitialState } from '../../core/model';
import type { Grid, Cell, ColorIndex } from '../../core/model';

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

/** Currently active tool: 'paint' | 'erase' */
let activeTool: 'paint' | 'erase' = 'paint';

/** Currently active color index (0–7) */
let activeColor = 0;

/** Flat array of 256 THREE.Mesh objects. Index = row * 16 + col. */
let meshGrid: THREE.Mesh[] = [];

/** Module-level reference to the canvas API (set inside initCanvas) */
let _canvasAPI: ReturnType<typeof initCanvas> | null = null;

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
// Module-level export (delegates to _canvasAPI)
// ---------------------------------------------------------------------------

/**
 * Returns the ColorIndex stored for the cell at (col, row), or null if unpainted.
 * Delegates to the active canvas API instance so callers always read the live grid state.
 */
export function getCellColor(col: number, row: number): number | null {
  return _canvasAPI?.getCellColor(col, row) ?? null;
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
  // OrthographicCamera(-8, 8, 8, -8, 0.1, 100) looking straight down the Y-axis
  camera = new THREE.OrthographicCamera(-8, 8, 8, -8, 0.1, 100);
  camera.position.set(0, 10, 0);
  camera.lookAt(0, 0, 0);
  camera.up.set(0, 0, -1);

  // ----- Renderer -----
  renderer = new THREE.WebGLRenderer({ antialias: true });
  const width = container.clientWidth || 512;
  const height = container.clientHeight || 512;
  renderer.setSize(width, height);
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

  // ----- Initial render -----
  renderer.render(scene, camera);

  // ----- Raycasting pointer interaction -----
  const raycaster = new THREE.Raycaster();
  const mouse = new THREE.Vector2();
  let isPointerDown = false;

  /**
   * Convert a pointer event's client coords to NDC and run a raycast.
   * Fires onCellClick, then calls paintCell or eraseCell, based on activeTool.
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

      if (api.onCellClick) api.onCellClick(col, row, event);
      if (activeTool === 'paint') api.paintCell(col, row, activeColor);
      else if (activeTool === 'erase') api.eraseCell(col, row);
    }
  }

  renderer.domElement.addEventListener('pointerdown', (event) => {
    isPointerDown = true;
    handlePointerHit(event);
  });

  renderer.domElement.addEventListener('pointermove', (event) => {
    if (!isPointerDown) return;
    handlePointerHit(event);
  });

  renderer.domElement.addEventListener('pointerup', () => {
    isPointerDown = false;
  });

  // ----- Public API object -----
  const api = {
    /** Optional callback fired when a cell is clicked/dragged over, before tool action. */
    onCellClick: null as ((col: number, row: number, event: PointerEvent) => void) | null,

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
      updateMeshColor(col, row, colorIndex as ColorIndex);
      if (renderOverride) renderOverride();
      else if (renderer && scene && camera) renderer.render(scene, camera);
    },

    /**
     * Erase a cell (set its color to null).
     * Pushes the previous state onto the undo stack (capped at UNDO_STACK_MAX).
     */
    eraseCell(col: number, row: number): void {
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
      const entry = undoStack.pop()!;
      try {
        grid = withCell(grid, entry.col, entry.row, entry.prev);
      } catch {
        return;
      }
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
     * Accepts new grid format or legacy cells array.
     */
    restoreState(state: { grid?: Grid; cells?: (number | null)[] }): void {
      if (state.grid) {
        grid = state.grid;
      }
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
    setActiveTool(tool: 'paint' | 'erase'): void {
      activeTool = tool;
    },

    /**
     * Set the active paint color index.
     */
    setActiveColor(colorIndex: number): void {
      activeColor = colorIndex;
    },

    /**
     * Access the underlying Three.js scene handles.
     */
    getSceneHandles(): {
      scene: THREE.Scene;
      camera: THREE.OrthographicCamera;
      renderer: THREE.WebGLRenderer;
    } {
      return { scene: scene!, camera: camera!, renderer: renderer! };
    },

    /**
     * Override the default renderer.render() call after a paint/erase/undo action.
     * Pass null to restore the default behaviour.
     */
    setRenderOverride(fn: (() => void) | null): void {
      renderOverride = fn;
    },
  };

  // Store reference for the module-level getCellColor export
  _canvasAPI = api;

  return api;
}
