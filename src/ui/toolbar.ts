// Minimal plain-DOM toolbar for TombsPad (Part B). No framework, no CSS files: one <style>
// element is injected. The canvas is typed structurally so this file does not import Canvas.ts.
//
// mountToolbar() runs before initCanvas() so the layout (and so the size of #app) is final when
// Canvas measures its container. connect() wires the buttons once the canvas and critter tool
// exist; until then the buttons do nothing.
//
// The playback controls (play/pause, tempo, scale, share, examples) only talk to a ToolbarPlayback.
// They stay disabled until connect() receives one. After every change the toolbar re-reads the
// values through the getters (syncPlayback), so startApp's validation decides what is shown. The
// examples picker only knows the preset names it is given; startApp owns the presets.
//
// Tooltips (plain `title`, no library): every control has one, written for a first-time user.
// Controls whose visible text is a symbol or empty (swatches, arrows, tempo −/+) or whose visible
// name is a separate <label> (tempo input, scale and examples selects) also get the same text as
// `aria-label`, starting with the visible label's word. Controls whose own text is already their
// full name (Paint, Undo, Ghost, Add, Share, ...) get no `aria-label`: the text stays the
// accessible name and the title is read as the description. Play/Pause has one fixed name,
// "Pause", and `aria-pressed` carries the state, while its text and title follow the action a
// click would take.

import {
  DEFAULT_SCALE_ID,
  DEFAULT_TEMPO,
  SCALE_IDS,
  TEMPO_MAX,
  TEMPO_MIN,
} from '../core/model/index.js';
import type { CritterType, Direction, ScaleId } from '../core/model/index.js';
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

export interface ToolbarPlayback {
  isPaused(): boolean;
  setPaused(paused: boolean): void;
  getTempo(): number;
  /** Sends the raw input value to startApp, which validates and updates the state. */
  setTempo(rawValue: number): void;
  getScale(): ScaleId;
  setScale(rawValue: string): void;
  share(): void;
  /** Names of the example paintings, in picker order. Empty disables the picker. */
  readonly examples: ReadonlyArray<string>;
  /**
   * Loads the example at `index` into `examples`, replacing the current pad. startApp validates
   * the index and may ask before replacing work.
   */
  loadExample(index: number): void;
}

export interface Toolbar {
  /**
   * Wire the buttons to the canvas and the critter tool, and sync the pressed states. Without
   * `playback` the play/pause, tempo, scale, share and examples controls stay disabled; with no
   * `playback.examples` the examples picker does.
   */
  connect(canvas: ToolbarCanvas, critterTool: CritterToolHandle, playback?: ToolbarPlayback): void;
  /** Error or info message in the status line; null clears it. */
  setMessage(text: string | null): void;
  /** Hint in the status line (e.g. "click to start sound"); null clears it. */
  setHint(text: string | null): void;
  /**
   * Shows `text` in a read-only field on its own row above the status line, focused and selected
   * so it can be copied by hand (the Share fallback when the clipboard is unavailable). null hides it.
   */
  setCopyField(text: string | null): void;
  /** Moves focus to the first toolbar control (used by the start screen on dismissal). */
  focusFirstControl(): void;
  /** Re-reads tempo/scale/paused from `playback` and updates the controls' shown values. */
  syncPlayback(): void;
}

/** Tempo change of the −/+ buttons and the number input's step, in beats per minute. */
const TEMPO_STEP = 5;

const TEMPO_INPUT_ID = 'tp-tempo-input';
const SCALE_SELECT_ID = 'tp-scale-select';
const EXAMPLE_SELECT_ID = 'tp-example-select';

/** Value of the examples picker's placeholder; every other option's value is its index. */
const EXAMPLE_PLACEHOLDER_VALUE = '';

/** Enabled controls that focusFirstControl() may land on, in document order. */
const FOCUSABLE_CONTROL = 'button:not(:disabled), input:not(:disabled), select:not(:disabled)';

// Mirrors COLOR_PALETTE in src/render/scene/Canvas.ts (index 0-7). Keep the two in sync. `name` is
// the colour's display name in its tooltip. Index i plays note i + 1 of the chosen scale; every
// scale in src/core/scale.ts lists its notes from low to high.
const SWATCHES: ReadonlyArray<{ readonly hex: number; readonly name: string }> = [
  { hex: 0xff6b00, name: 'Orange' },
  { hex: 0x8b00ff, name: 'Purple' },
  { hex: 0x00ff41, name: 'Green' },
  { hex: 0xff0040, name: 'Red' },
  { hex: 0xffff00, name: 'Yellow' },
  { hex: 0x00cfff, name: 'Cyan' },
  { hex: 0xff69b4, name: 'Pink' },
  { hex: 0xffffff, name: 'White' },
];

/** 'Orange: paint with note 1 of 8 (lowest). Each colour is a note of the chosen scale.' */
function swatchTip(name: string, index: number): string {
  const note = index + 1;
  const count = SWATCHES.length;
  const where = note === 1 ? ' (lowest)' : note === count ? ' (highest)' : '';
  return `${name}: paint with note ${note} of ${count}${where}. Each colour is a note of the chosen scale.`;
}

const PLAY_NAME = 'Pause';
const PAUSE_TIP = 'Pause playback: critters stop and go quiet.';
const RESUME_TIP = 'Resume playback: critters walk and play again.';

const EXAMPLES_TIP =
  'Examples: load a ready-made spooky tune to hear how it works. It replaces the current pad.';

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
.tp-toolbar input,
.tp-toolbar select {
  font: inherit;
  color: inherit;
  background: #1a1530;
  border: 1px solid #3a3260;
  border-radius: 4px;
  padding: 4px 6px;
  color-scheme: dark;
}
.tp-toolbar input:hover,
.tp-toolbar select:hover { border-color: #6a5ca0; }
.tp-toolbar input:focus-visible,
.tp-toolbar select:focus-visible { outline: 2px solid #00cfff; outline-offset: 2px; }
.tp-toolbar .tp-tempo { width: 6ch; }
/* Fits "Pause", so switching to "Play" does not shift the controls after it. */
.tp-toolbar .tp-play { min-width: calc(5ch + 18px); }
.tp-toolbar button:disabled,
.tp-toolbar input:disabled,
.tp-toolbar select:disabled { opacity: 0.45; cursor: not-allowed; border-color: #3a3260; }
/* Share fallback: a selectable link on its own row, just above the status line. */
.tp-toolbar .tp-copy { flex-basis: 100%; min-width: 0; box-sizing: border-box; }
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

/**
 * Sets `text` as the control's tooltip. With `asName` the same text is also its aria-label: for a
 * control whose visible text is a symbol or empty, or whose visible name is a separate <label>.
 * Without it the control's own text stays its accessible name and the title is its description.
 */
function setTip(control: HTMLElement, text: string, asName = false): void {
  control.title = text;
  if (asName) control.setAttribute('aria-label', text);
}

interface ToggleItem<T> {
  readonly value: T;
  /** Visible text; '' for a colour swatch. */
  readonly label: string;
  /** Tooltip, see setTip. */
  readonly tip: string;
  /** Also use `tip` as the aria-label (the label is a symbol or empty). */
  readonly tipIsName?: boolean;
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
    setTip(button, item.tip, item.tipIsName);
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

/** A plain button with a tooltip; `tipIsName` as in ToggleItem. */
function plainButton(label: string, tip: string, tipIsName = false): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = label;
  setTip(button, tip, tipIsName);
  return button;
}

/** A visible label tied to the control with `controlId`. */
function controlLabel(text: string, controlId: string): HTMLLabelElement {
  const label = document.createElement('label');
  label.className = 'tp-label';
  label.htmlFor = controlId;
  label.textContent = text;
  return label;
}

/** 'pentatonic_minor' -> 'Pentatonic minor'. */
function scaleLabel(id: ScaleId): string {
  const words = id.replace(/_/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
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
  let playback: ToolbarPlayback | null = null;

  const toolbar = document.createElement('div');
  toolbar.className = 'tp-toolbar';
  toolbar.setAttribute('role', 'toolbar');
  toolbar.setAttribute('aria-label', 'TombsPad tools');

  const tools = toggleGroup<ToolName>(
    'Tool',
    [
      {
        value: 'paint',
        label: 'Paint',
        tip: 'Paint: click or drag over cells to paint them with the selected colour.',
      },
      {
        value: 'erase',
        label: 'Erase',
        tip: 'Erase: click or drag over cells to clear their colour.',
      },
      {
        value: 'critter',
        label: 'Critter',
        tip: 'Critter: click a cell to place the selected critter. It walks one cell per beat and plays the colour it lands on.',
      },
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
  // Canvas keeps the last 10 single-cell paint/erase writes; critter edits are not undone.
  setTip(undoButton, 'Undo: take back the last painted or erased cell (up to 10).');
  undoButton.addEventListener('click', () => canvas?.undo());
  undoGroup.appendChild(undoButton);

  const colours = toggleGroup<number>(
    'Colour',
    SWATCHES.map((s, i) => ({
      value: i,
      label: '',
      tip: swatchTip(s.name, i),
      tipIsName: true,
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
    // Tones follow the per-type oscillator and filter presets in src/audio/AudioEngine.ts.
    [
      {
        value: 'ghost',
        label: 'Ghost',
        tip: 'Ghost: place ghosts with the Critter tool. Soft, pure tone.',
      },
      {
        value: 'pumpkin',
        label: 'Pumpkin',
        tip: 'Pumpkin: place pumpkins with the Critter tool. Buzzy, rich tone.',
      },
      {
        value: 'bat',
        label: 'Bat',
        tip: 'Bat: place bats with the Critter tool. Bright, hollow tone.',
      },
      {
        value: 'spider',
        label: 'Spider',
        tip: 'Spider: place spiders with the Critter tool. Muffled, mellow tone.',
      },
    ],
    (type) => {
      if (!critterTool) return;
      critterTool.setSelection({ ...critterTool.getSelection(), type });
      types.setPressed(critterTool.getSelection().type);
    },
  );

  const directions = toggleGroup<Direction>(
    'Dir',
    // Critters reverse at the grid edge (src/core/critters/move.ts).
    [
      {
        value: 'up',
        label: '\u2191',
        tip: 'Up: new critters walk up and turn back at the edge.',
        tipIsName: true,
      },
      {
        value: 'down',
        label: '\u2193',
        tip: 'Down: new critters walk down and turn back at the edge.',
        tipIsName: true,
      },
      {
        value: 'left',
        label: '\u2190',
        tip: 'Left: new critters walk left and turn back at the edge.',
        tipIsName: true,
      },
      {
        value: 'right',
        label: '\u2192',
        tip: 'Right: new critters walk right and turn back at the edge.',
        tipIsName: true,
      },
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
      {
        value: 'add',
        label: 'Add',
        tip: 'Add: with the Critter tool, each click places the selected critter.',
      },
      {
        value: 'remove',
        label: 'Remove',
        tip: 'Remove: with the Critter tool, click a critter to take it off the pad.',
      },
    ],
    (mode) => {
      if (!critterTool) return;
      critterTool.setMode(mode);
      modes.setPressed(critterTool.getMode());
    },
  );

  // Playback controls. The values set here are placeholders for the disabled state; once
  // connect() has a playback, syncPlayback() shows the real ones.
  // One fixed accessible name; aria-pressed="true" means paused. The visible text and the title
  // show what a click would do, so a paused pad reads "Play" / "Resume playback".
  const playButton = document.createElement('button');
  playButton.type = 'button';
  playButton.classList.add('tp-play');
  playButton.setAttribute('aria-label', PLAY_NAME);
  const showPaused = (paused: boolean): void => {
    playButton.setAttribute('aria-pressed', String(paused));
    playButton.textContent = paused ? 'Play' : 'Pause';
    playButton.title = paused ? RESUME_TIP : PAUSE_TIP;
  };
  showPaused(false);
  const playGroup = document.createElement('div');
  playGroup.className = 'tp-group';
  playGroup.appendChild(playButton);

  const tempoDown = plainButton(
    '\u2212',
    `Slower: lower the tempo by ${TEMPO_STEP} beats per minute.`,
    true,
  );
  const tempoUp = plainButton(
    '+',
    `Faster: raise the tempo by ${TEMPO_STEP} beats per minute.`,
    true,
  );
  const tempoInput = document.createElement('input');
  tempoInput.type = 'number';
  tempoInput.id = TEMPO_INPUT_ID;
  tempoInput.className = 'tp-tempo';
  tempoInput.min = String(TEMPO_MIN);
  tempoInput.max = String(TEMPO_MAX);
  tempoInput.step = String(TEMPO_STEP);
  tempoInput.value = String(DEFAULT_TEMPO);
  setTip(
    tempoInput,
    `Tempo: beats per minute, ${TEMPO_MIN} to ${TEMPO_MAX}. Critters take one step per beat.`,
    true,
  );
  const tempoGroup = document.createElement('div');
  tempoGroup.className = 'tp-group';
  tempoGroup.setAttribute('role', 'group');
  tempoGroup.setAttribute('aria-label', 'Tempo');
  tempoGroup.append(controlLabel('Tempo', TEMPO_INPUT_ID), tempoDown, tempoInput, tempoUp);

  const scaleSelect = document.createElement('select');
  scaleSelect.id = SCALE_SELECT_ID;
  for (const id of SCALE_IDS) {
    const option = document.createElement('option');
    option.value = id;
    option.textContent = scaleLabel(id);
    scaleSelect.appendChild(option);
  }
  scaleSelect.value = DEFAULT_SCALE_ID;
  setTip(
    scaleSelect,
    `Scale: the ${SWATCHES.length} notes the colours play. Any painting stays in key.`,
    true,
  );
  const scaleGroup = document.createElement('div');
  scaleGroup.className = 'tp-group';
  scaleGroup.append(controlLabel('Scale', SCALE_SELECT_ID), scaleSelect);

  const shareButton = plainButton('Share', 'Share: copy a link that reopens this exact pad.');
  const shareGroup = document.createElement('div');
  shareGroup.className = 'tp-group';
  shareGroup.appendChild(shareButton);

  // Options other than the placeholder are built in connect() from playback.examples.
  const examplePlaceholder = document.createElement('option');
  examplePlaceholder.value = EXAMPLE_PLACEHOLDER_VALUE;
  examplePlaceholder.textContent = 'Load an example\u2026';
  const exampleSelect = document.createElement('select');
  exampleSelect.id = EXAMPLE_SELECT_ID;
  exampleSelect.appendChild(examplePlaceholder);
  exampleSelect.disabled = true;
  setTip(exampleSelect, EXAMPLES_TIP, true);
  const exampleGroup = document.createElement('div');
  exampleGroup.className = 'tp-group';
  exampleGroup.append(controlLabel('Examples', EXAMPLE_SELECT_ID), exampleSelect);

  const playbackControls = [playButton, tempoDown, tempoInput, tempoUp, scaleSelect, shareButton];
  const setPlaybackEnabled = (enabled: boolean): void => {
    for (const control of playbackControls) control.disabled = !enabled;
  };
  setPlaybackEnabled(false);

  const syncPlayback = (): void => {
    if (!playback) return;
    showPaused(playback.isPaused());
    tempoInput.value = String(playback.getTempo());
    scaleSelect.value = playback.getScale();
  };

  playButton.addEventListener('click', () => {
    if (!playback) return;
    playback.setPaused(!playback.isPaused());
    syncPlayback();
  });

  const stepTempo = (delta: number): void => {
    if (!playback) return;
    playback.setTempo(playback.getTempo() + delta);
    syncPlayback();
  };
  tempoDown.addEventListener('click', () => stepTempo(-TEMPO_STEP));
  tempoUp.addEventListener('click', () => stepTempo(TEMPO_STEP));

  // Commit on change and on Enter, not on every keystroke. The raw number goes to setTempo
  // (an empty or invalid entry reads as NaN); syncPlayback() then shows the stored tempo, so a
  // rejected or out-of-range entry snaps back.
  const commitTempo = (): void => {
    if (!playback) return;
    // Enter and the change event that can follow it would otherwise commit the same entry twice.
    if (tempoInput.value === String(playback.getTempo())) return;
    playback.setTempo(tempoInput.valueAsNumber);
    syncPlayback();
  };
  tempoInput.addEventListener('change', commitTempo);
  tempoInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.isComposing) commitTempo();
  });

  scaleSelect.addEventListener('change', () => {
    if (!playback) return;
    playback.setScale(scaleSelect.value);
    syncPlayback();
  });

  shareButton.addEventListener('click', () => playback?.share());

  // The picker is an action, not a setting: after each choice it goes back to the placeholder, so
  // the same example can be chosen again. The placeholder itself loads nothing (Number('') is 0).
  exampleSelect.addEventListener('change', () => {
    const value = exampleSelect.value;
    if (playback && value !== EXAMPLE_PLACEHOLDER_VALUE) playback.loadExample(Number(value));
    exampleSelect.value = EXAMPLE_PLACEHOLDER_VALUE;
  });

  const setExamples = (names: ReadonlyArray<string>): void => {
    const options = names.map((name, index) => {
      const option = document.createElement('option');
      option.value = String(index);
      option.textContent = name;
      return option;
    });
    exampleSelect.replaceChildren(examplePlaceholder, ...options);
    exampleSelect.value = EXAMPLE_PLACEHOLDER_VALUE;
    exampleSelect.disabled = names.length === 0;
  };

  const copyField = document.createElement('input');
  copyField.type = 'text';
  copyField.readOnly = true;
  copyField.className = 'tp-copy';
  setTip(copyField, 'Share link: copy it to reopen this exact pad.', true);
  copyField.hidden = true;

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
    playGroup,
    tempoGroup,
    scaleGroup,
    shareGroup,
    exampleGroup,
    copyField,
    status,
  );
  container.before(toolbar);

  return {
    connect(nextCanvas, nextCritterTool, nextPlayback) {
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
      playback = nextPlayback ?? null;
      setPlaybackEnabled(playback !== null);
      setExamples(playback?.examples ?? []);
      syncPlayback();
    },
    setMessage(text) {
      message.textContent = text ?? '';
    },
    setHint(text) {
      hint.textContent = text ?? '';
    },
    setCopyField(text) {
      copyField.value = text ?? '';
      copyField.hidden = text === null;
      if (text !== null) {
        copyField.focus();
        copyField.select();
      }
    },
    focusFirstControl() {
      toolbar.querySelector<HTMLElement>(FOCUSABLE_CONTROL)?.focus();
    },
    syncPlayback,
  };
}
