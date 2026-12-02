// Minimal plain-DOM toolbar and DAW transport + mixer container for TombsPad.
// No framework, no external CSS files: one <style> element is injected.
//
// mountToolbar() runs before initCanvas() so the layout (and so the size of #app) is final when
// Canvas measures its container. connect() wires the buttons once the canvas, critter tool, and
// optional DAW transport/mixer controls exist.

import {
  SCALE_IDS,
  TEMPO_MAX,
  TEMPO_MIN,
  type ColorIndex,
  type CritterType,
  type Direction,
  type ScaleId,
} from '../core/model/index.js';
import { SCALES } from '../core/scale.js';
import { getChannelSettings, getKitColorLabel } from '../audio/AudioEngine.js';
import { createDawMixer, type DawMixerHandle } from './dawMixer.js';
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

/** Optional DAW transport & composition callbacks wired by startApp(). */
export interface DawControls {
  getTempo(): number;
  setTempo(tempo: number): void;
  getScaleId(): ScaleId;
  setScaleId(scaleId: ScaleId): void;
  getPlaying(): boolean;
  setPlaying(playing: boolean): void;
  getMasterVolume(): number;
  setMasterVolume(volume: number): void;
  loadDemo(): void;
  copyShareLink(): Promise<boolean> | boolean;
  onAudition?: () => void;
}

export interface Toolbar {
  /** Wire the buttons to the canvas, critter tool, and optional DAW transport/mixer controls. */
  connect(canvas: ToolbarCanvas, critterTool: CritterToolHandle, daw?: DawControls): void;
  /** Error or info message in the status line; null clears it. */
  setMessage(text: string | null): void;
  /** Hint in the status line (e.g. "click to start sound"); null clears it. */
  setHint(text: string | null): void;
  /** Re-sync DAW control values after state changes externally (e.g. demo load). */
  syncDawControls(): void;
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
  font-size: 12px;
}
.tp-chrome {
  flex: none;
  display: flex;
  flex-direction: column;
  border-bottom: 1px solid #2a2440;
  background: #100e20;
}
.tp-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 12px;
  padding: 6px 12px;
}
.tp-group { display: flex; align-items: center; gap: 4px; }
.tp-label { color: #8a80b0; margin-right: 2px; }
.tp-toolbar button,
.tp-toolbar select,
.tp-mixer button,
.tp-mixer select {
  font: inherit;
  color: inherit;
  background: #1a1530;
  border: 1px solid #3a3260;
  border-radius: 4px;
  padding: 3px 7px;
  cursor: pointer;
}
.tp-toolbar button:hover,
.tp-toolbar select:hover,
.tp-mixer button:hover,
.tp-mixer select:hover { border-color: #6a5ca0; }
.tp-toolbar button[aria-pressed='true'] { background: #ff6b00; border-color: #ff6b00; color: #0d0d1a; }
.tp-toolbar button:focus-visible,
.tp-toolbar select:focus-visible,
.tp-toolbar input:focus-visible,
.tp-mixer button:focus-visible,
.tp-mixer select:focus-visible,
.tp-mixer input:focus-visible { outline: 2px solid #00cfff; outline-offset: 2px; }
.tp-toolbar .tp-swatch { width: 20px; height: 20px; padding: 0; }
.tp-toolbar .tp-swatch[aria-pressed='true'] { box-shadow: 0 0 0 2px #0d0d1a, 0 0 0 4px #ffffff; }
.tp-range-wrap { display: flex; align-items: center; gap: 5px; color: #c0b8e0; }
.tp-range-wrap input[type='range'] { width: 72px; accent-color: #ff6b00; cursor: pointer; }
.tp-bpm-val { min-width: 52px; color: #ffad66; }
.tp-play-btn[aria-pressed='true'] { background: #00ff41; border-color: #00ff41; color: #0d0d1a; }
.tp-status { flex-basis: 100%; margin: 0; min-height: 1.3em; color: #c0b8e0; font-size: 11px; }
.tp-status .tp-message { color: #ff6b8a; }
.tp-status .tp-hint + .tp-message:not(:empty)::before { content: ' '; }
.tp-mixer {
  display: grid;
  grid-template-columns: repeat(4, minmax(180px, 1fr));
  gap: 8px;
  padding: 6px 12px 8px;
  border-top: 1px solid #221c38;
  background: #0c0a17;
}
.tp-mixer[hidden] { display: none; }
@media (max-width: 900px) {
  .tp-mixer { grid-template-columns: repeat(2, minmax(160px, 1fr)); }
}
.tp-ch-card {
  display: flex;
  flex-direction: column;
  gap: 5px;
  padding: 6px 8px;
  background: #151128;
  border: 1px solid #2d264a;
  border-left: 3px solid var(--tp-ch-accent, #ff6b00);
  border-radius: 5px;
}
.tp-ch-head { display: flex; align-items: center; justify-content: space-between; gap: 6px; }
.tp-ch-title-wrap { display: flex; align-items: center; gap: 5px; min-width: 0; }
.tp-ch-dot { width: 8px; height: 8px; border-radius: 50%; background: var(--tp-ch-accent, #ff6b00); flex: none; }
.tp-ch-title { font-weight: 700; color: #f0ebff; }
.tp-ch-badge {
  font-size: 9px;
  padding: 1px 4px;
  border-radius: 3px;
  background: #231d3d;
  color: #a99ed6;
  border: 1px solid #393060;
}
.tp-ch-badge[data-kind='sample'] { color: #00cfff; border-color: #1c5a70; }
.tp-ch-badge[data-kind='kit'] { color: #ff69b4; border-color: #6b2952; }
.tp-ch-badge[data-kind='synth'] { color: #00ff41; border-color: #195b2a; }
.tp-ch-actions { display: flex; align-items: center; gap: 3px; }
.tp-ch-btn { padding: 1px 6px; font-size: 11px; line-height: 1.3; }
.tp-ch-mute[aria-pressed='true'] { background: #ff0040; border-color: #ff0040; color: #fff; }
.tp-ch-solo[aria-pressed='true'] { background: #ffff00; border-color: #ffff00; color: #0d0d1a; }
.tp-ch-select-row { display: flex; align-items: center; gap: 4px; }
.tp-ch-select { flex: 1 1 auto; min-width: 0; font-size: 11px; padding: 2px 5px; }
.tp-ch-oct { flex: none; width: 46px; font-size: 11px; padding: 2px 4px; }
.tp-ch-kittag {
  flex: none;
  font-size: 10px;
  padding: 2px 5px;
  border-radius: 3px;
  background: #26162d;
  color: #ff9fd2;
  border: 1px solid #592647;
}
.tp-ch-sliders { display: flex; align-items: center; gap: 8px; }
.tp-ch-slider { display: flex; align-items: center; gap: 4px; flex: 1 1 0; color: #9c92c6; font-size: 10px; }
.tp-ch-slider input[type='range'] { width: 100%; min-width: 40px; accent-color: var(--tp-ch-accent, #ff6b00); cursor: pointer; }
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
  readonly buttons: ReadonlyArray<{ readonly value: T; readonly button: HTMLButtonElement }>;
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
    buttons,
    setPressed(value) {
      for (const b of buttons) b.button.setAttribute('aria-pressed', String(b.value === value));
    },
  };
}

/**
 * Build the toolbar + DAW mixer chrome, insert it before `container` (#app), and lay out the page
 * so `container` fills the rest of the viewport.
 */
export function mountToolbar(container: HTMLElement): Toolbar {
  injectStyle();
  container.parentElement?.classList.add('tp-root');
  container.classList.add('tp-stage');

  let canvas: ToolbarCanvas | null = null;
  let critterTool: CritterToolHandle | null = null;
  let daw: DawControls | null = null;
  let mixer: DawMixerHandle | null = null;

  const chrome = document.createElement('div');
  chrome.className = 'tp-chrome';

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

  const updateSwatchHints = (activeCritter: CritterType): void => {
    const ch = getChannelSettings(activeCritter);
    for (const entry of colours.buttons) {
      const swatch = SWATCHES[entry.value];
      const kitLabel = getKitColorLabel(ch.presetId, entry.value as ColorIndex);
      const label = kitLabel
        ? `Colour ${entry.value + 1} (${swatch.name}) \u00b7 ${kitLabel}`
        : `Colour ${entry.value + 1} (${swatch.name})`;
      entry.button.title = label;
      entry.button.setAttribute('aria-label', label);
    }
  };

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
      const selectedType = critterTool.getSelection().type;
      types.setPressed(selectedType);
      updateSwatchHints(selectedType);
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

  // DAW Transport & Song Controls
  const dawGroup = document.createElement('div');
  dawGroup.className = 'tp-group';
  dawGroup.setAttribute('aria-label', 'DAW Transport');

  const playButton = document.createElement('button');
  playButton.type = 'button';
  playButton.className = 'tp-play-btn';
  playButton.textContent = '\u25b6 Play';
  playButton.setAttribute('aria-pressed', 'true');
  playButton.addEventListener('click', () => {
    if (!daw) return;
    const next = !daw.getPlaying();
    daw.setPlaying(next);
    syncDawUI();
  });

  const bpmWrap = document.createElement('label');
  bpmWrap.className = 'tp-range-wrap';
  const bpmInput = document.createElement('input');
  bpmInput.type = 'range';
  bpmInput.min = String(TEMPO_MIN);
  bpmInput.max = String(TEMPO_MAX);
  bpmInput.value = '120';
  bpmInput.setAttribute('aria-label', 'Tempo BPM');
  const bpmReadout = document.createElement('span');
  bpmReadout.className = 'tp-bpm-val';
  bpmReadout.textContent = '120 BPM';
  bpmInput.addEventListener('input', () => {
    if (!daw) return;
    const val = Number(bpmInput.value);
    daw.setTempo(val);
    bpmReadout.textContent = `${Math.round(val)} BPM`;
  });
  bpmWrap.append(bpmInput, bpmReadout);

  const scaleSelect = document.createElement('select');
  scaleSelect.setAttribute('aria-label', 'Musical scale');
  for (const id of SCALE_IDS) {
    const opt = document.createElement('option');
    opt.value = id;
    opt.textContent = SCALES[id].name;
    scaleSelect.appendChild(opt);
  }
  scaleSelect.addEventListener('change', () => {
    if (!daw) return;
    daw.setScaleId(scaleSelect.value as ScaleId);
  });

  const masterWrap = document.createElement('label');
  masterWrap.className = 'tp-range-wrap';
  const masterLabel = document.createElement('span');
  masterLabel.className = 'tp-label';
  masterLabel.textContent = 'Vol';
  const masterInput = document.createElement('input');
  masterInput.type = 'range';
  masterInput.min = '0';
  masterInput.max = '100';
  masterInput.value = '80';
  masterInput.setAttribute('aria-label', 'Master volume');
  masterInput.addEventListener('input', () => {
    if (!daw) return;
    daw.setMasterVolume(Number(masterInput.value) / 100);
  });
  masterWrap.append(masterLabel, masterInput);

  const mixerToggleBtn = document.createElement('button');
  mixerToggleBtn.type = 'button';
  mixerToggleBtn.textContent = 'Mixer';
  mixerToggleBtn.title = 'Toggle 4-channel DAW instrument rack';
  mixerToggleBtn.setAttribute('aria-pressed', 'true');
  mixerToggleBtn.addEventListener('click', () => {
    if (!mixer) return;
    const next = !mixer.isVisible();
    mixer.setVisible(next);
    mixerToggleBtn.setAttribute('aria-pressed', String(next));
  });

  const demoButton = document.createElement('button');
  demoButton.type = 'button';
  demoButton.textContent = 'Demo';
  demoButton.title = 'Load ready-to-play 4-channel Halloween groove';
  demoButton.addEventListener('click', () => {
    daw?.loadDemo();
    syncDawUI();
  });

  const shareButton = document.createElement('button');
  shareButton.type = 'button';
  shareButton.textContent = 'Share';
  shareButton.title = 'Copy creation link to clipboard';
  shareButton.addEventListener('click', () => {
    void daw?.copyShareLink();
  });

  dawGroup.append(
    playButton,
    bpmWrap,
    scaleSelect,
    masterWrap,
    mixerToggleBtn,
    demoButton,
    shareButton,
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

  mixer = createDawMixer({
    getScaleId: () => daw?.getScaleId() ?? 'pentatonic_minor',
    onAudition: () => daw?.onAudition?.(),
    onChannelChange: () => {
      if (critterTool) {
        updateSwatchHints(critterTool.getSelection().type);
      }
    },
  });

  const syncDawUI = (): void => {
    if (!daw) return;
    const isPlayingNow = daw.getPlaying();
    playButton.textContent = isPlayingNow ? '\u23f8 Pause' : '\u25b6 Play';
    playButton.setAttribute('aria-pressed', String(isPlayingNow));
    const tempo = Math.round(daw.getTempo());
    bpmInput.value = String(tempo);
    bpmReadout.textContent = `${tempo} BPM`;
    scaleSelect.value = daw.getScaleId();
    masterInput.value = String(Math.round(daw.getMasterVolume() * 100));
    mixer?.refresh();
  };

  toolbar.append(
    tools.element,
    undoGroup,
    colours.element,
    types.element,
    directions.element,
    modes.element,
    dawGroup,
    status,
  );
  chrome.append(toolbar, mixer.element);
  container.before(chrome);

  return {
    connect(nextCanvas, nextCritterTool, nextDaw) {
      canvas = nextCanvas;
      critterTool = nextCritterTool;
      daw = nextDaw ?? null;
      // Canvas has no colour getter, so set the shown default explicitly.
      canvas.setActiveColor(0);
      colours.setPressed(0);
      tools.setPressed(canvas.getActiveTool());
      const selection = critterTool.getSelection();
      types.setPressed(selection.type);
      directions.setPressed(selection.direction);
      modes.setPressed(critterTool.getMode());
      updateSwatchHints(selection.type);
      syncDawUI();
    },
    setMessage(text) {
      message.textContent = text ?? '';
    },
    setHint(text) {
      hint.textContent = text ?? '';
    },
    syncDawControls: syncDawUI,
  };
}
