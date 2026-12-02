// Minimal plain-DOM toolbar for TombsPad (Part B). No framework, no CSS files: one <style>
// element is injected. The canvas is typed structurally so this file does not import Canvas.ts.
//
// mountToolbar() runs before initCanvas() so the layout (and so the size of #app) is final when
// Canvas measures its container. connect() wires the buttons once the canvas and critter tool
// exist; until then the buttons do nothing.

import type { CritterType, Direction } from '../core/model/index.js';
import type { CritterToolHandle, CritterToolMode } from './critterTool.js';

/** Mirrors CanvasTool in src/render/scene/Canvas.ts. */
export type ToolName = 'paint' | 'erase' | 'critter';

/** The part of Canvas's api the toolbar uses. */
export interface ToolbarCanvas {
  setActiveTool(tool: ToolName): void;
  getActiveTool(): ToolName;
  setActiveColor(colorIndex: number): void;
  undo(): void;
}

export interface Toolbar {
  /** Wire the buttons to the canvas and the critter tool, and sync the pressed states. */
  connect(canvas: ToolbarCanvas, critterTool: CritterToolHandle): void;
  /** Error or info message in the status line; null clears it. */
  setMessage(text: string | null): void;
  /** Hint in the status line (e.g. "click to start sound"); null clears it. */
  setHint(text: string | null): void;
}

// Mirrors COLOR_PALETTE in src/render/scene/Canvas.ts (index 0-7). Keep the two in sync.
const SWATCHES: ReadonlyArray<{ readonly hex: number; readonly name: string }> = [
  { hex: 0xff6b00, name: 'orange' },
  { hex: 0x8b00ff, name: 'purple' },
  { hex: 0x00ff41, name: 'green' },
  { hex: 0xff0040, name: 'red' },
  { hex: 0xffff00, name: 'yellow' },
  { hex: 0x00cfff, name: 'cyan' },
  { hex: 0xff69b4, name: 'pink' },
  { hex: 0xffffff, name: 'white' },
];

const STYLE_ID = 'tp-toolbar-style';

const CSS = `
.tp-root {
  margin: 0;
  height: 100vh;
  height: 100dvh;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background: #0d0d1a;
  color: #e8e0ff;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, 'Liberation Mono', monospace;
  font-size: 13px;
}
.tp-toolbar {
  flex: none;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 16px;
  padding: 8px 12px;
  border-bottom: 1px solid #2a2440;
}
.tp-group { display: flex; align-items: center; gap: 4px; }
.tp-label { color: #8a80b0; margin-right: 2px; }
.tp-toolbar button {
  font: inherit;
  color: inherit;
  background: #1a1530;
  border: 1px solid #3a3260;
  border-radius: 4px;
  padding: 4px 8px;
  cursor: pointer;
}
.tp-toolbar button:hover { border-color: #6a5ca0; }
.tp-toolbar button[aria-pressed='true'] { background: #ff6b00; border-color: #ff6b00; color: #0d0d1a; }
.tp-toolbar button:focus-visible { outline: 2px solid #00cfff; outline-offset: 2px; }
.tp-toolbar .tp-swatch { width: 22px; height: 22px; padding: 0; }
.tp-toolbar .tp-swatch[aria-pressed='true'] { box-shadow: 0 0 0 2px #0d0d1a, 0 0 0 4px #ffffff; }
.tp-status { flex-basis: 100%; margin: 0; min-height: 1.4em; color: #c0b8e0; }
.tp-status .tp-message { color: #ff6b8a; }
.tp-status .tp-hint + .tp-message:not(:empty)::before { content: ' '; }
/* #app: takes all the height the toolbar leaves, so Canvas never falls back to 512px. */
.tp-stage { flex: 1 1 0; min-height: 0; overflow: hidden; position: relative; }
`;

function injectStyle(): void {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = CSS;
  document.head.appendChild(style);
}

interface ToggleItem<T> {
  readonly value: T;
  readonly label: string;
  readonly ariaLabel?: string;
  readonly swatch?: number;
}

interface ToggleGroup<T> {
  readonly element: HTMLElement;
  setPressed(value: T): void;
}

/** A labelled group of toggle buttons; exactly one is aria-pressed at a time. */
function toggleGroup<T>(
  name: string,
  items: ReadonlyArray<ToggleItem<T>>,
  onSelect: (value: T) => void,
): ToggleGroup<T> {
  const element = document.createElement('div');
  element.className = 'tp-group';
  element.setAttribute('role', 'group');
  element.setAttribute('aria-label', name);

  const label = document.createElement('span');
  label.className = 'tp-label';
  label.textContent = name;
  label.setAttribute('aria-hidden', 'true');
  element.appendChild(label);

  const buttons: Array<{ value: T; button: HTMLButtonElement }> = [];
  for (const item of items) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = item.label;
    button.setAttribute('aria-pressed', 'false');
    if (item.ariaLabel) {
      button.setAttribute('aria-label', item.ariaLabel);
      button.title = item.ariaLabel;
    }
    if (item.swatch !== undefined) {
      button.classList.add('tp-swatch');
      button.style.background = `#${item.swatch.toString(16).padStart(6, '0')}`;
    }
    button.addEventListener('click', () => onSelect(item.value));
    element.appendChild(button);
    buttons.push({ value: item.value, button });
  }

  return {
    element,
    setPressed(value) {
      for (const b of buttons) b.button.setAttribute('aria-pressed', String(b.value === value));
    },
  };
}

/**
 * Build the toolbar, insert it before `container` (#app), and lay out the page so `container`
 * fills the rest of the viewport.
 */
export function mountToolbar(container: HTMLElement): Toolbar {
  injectStyle();
  container.parentElement?.classList.add('tp-root');
  container.classList.add('tp-stage');

  let canvas: ToolbarCanvas | null = null;
  let critterTool: CritterToolHandle | null = null;

  const toolbar = document.createElement('div');
  toolbar.className = 'tp-toolbar';
  toolbar.setAttribute('role', 'toolbar');
  toolbar.setAttribute('aria-label', 'TombsPad tools');

  const tools = toggleGroup<ToolName>(
    'Tool',
    [
      { value: 'paint', label: 'Paint' },
      { value: 'erase', label: 'Erase' },
      { value: 'critter', label: 'Critter' },
    ],
    (tool) => {
      if (!canvas) return;
      canvas.setActiveTool(tool);
      tools.setPressed(canvas.getActiveTool());
    },
  );

  const undoGroup = document.createElement('div');
  undoGroup.className = 'tp-group';
  const undoButton = document.createElement('button');
  undoButton.type = 'button';
  undoButton.textContent = 'Undo';
  undoButton.title = 'Undo the last paint or erase';
  undoButton.addEventListener('click', () => canvas?.undo());
  undoGroup.appendChild(undoButton);

  const colours = toggleGroup<number>(
    'Colour',
    SWATCHES.map((s, i) => ({
      value: i,
      label: '',
      ariaLabel: `Colour ${i + 1} (${s.name})`,
      swatch: s.hex,
    })),
    (index) => {
      if (!canvas) return;
      canvas.setActiveColor(index);
      colours.setPressed(index);
    },
  );

  const types = toggleGroup<CritterType>(
    'Critter',
    [
      { value: 'ghost', label: 'Ghost' },
      { value: 'pumpkin', label: 'Pumpkin' },
      { value: 'bat', label: 'Bat' },
      { value: 'spider', label: 'Spider' },
    ],
    (type) => {
      if (!critterTool) return;
      critterTool.setSelection({ ...critterTool.getSelection(), type });
      types.setPressed(critterTool.getSelection().type);
    },
  );

  const directions = toggleGroup<Direction>(
    'Dir',
    [
      { value: 'up', label: '\u2191', ariaLabel: 'Direction up' },
      { value: 'down', label: '\u2193', ariaLabel: 'Direction down' },
      { value: 'left', label: '\u2190', ariaLabel: 'Direction left' },
      { value: 'right', label: '\u2192', ariaLabel: 'Direction right' },
    ],
    (direction) => {
      if (!critterTool) return;
      critterTool.setSelection({ ...critterTool.getSelection(), direction });
      directions.setPressed(critterTool.getSelection().direction);
    },
  );

  const modes = toggleGroup<CritterToolMode>(
    'Mode',
    [
      { value: 'add', label: 'Add' },
      { value: 'remove', label: 'Remove' },
    ],
    (mode) => {
      if (!critterTool) return;
      critterTool.setMode(mode);
      modes.setPressed(critterTool.getMode());
    },
  );

  const status = document.createElement('p');
  status.className = 'tp-status';
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');
  const hint = document.createElement('span');
  hint.className = 'tp-hint';
  const message = document.createElement('span');
  message.className = 'tp-message';
  status.append(hint, message);

  toolbar.append(
    tools.element,
    undoGroup,
    colours.element,
    types.element,
    directions.element,
    modes.element,
    status,
  );
  container.before(toolbar);

  return {
    connect(nextCanvas, nextCritterTool) {
      canvas = nextCanvas;
      critterTool = nextCritterTool;
      // Canvas has no colour getter, so set the shown default explicitly.
      canvas.setActiveColor(0);
      colours.setPressed(0);
      tools.setPressed(canvas.getActiveTool());
      const selection = critterTool.getSelection();
      types.setPressed(selection.type);
      directions.setPressed(selection.direction);
      modes.setPressed(critterTool.getMode());
    },
    setMessage(text) {
      message.textContent = text ?? '';
    },
    setHint(text) {
      hint.textContent = text ?? '';
    },
  };
}
