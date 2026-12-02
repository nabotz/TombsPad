// Transport, editing tools, and mixer surrounding the playable altar.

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
import {
  getChannelSettings,
  getKitColorLabel,
  type SampleLoadStatus,
} from '../audio/AudioEngine.js';
import type { CameraViewMode } from '../render/scene/Canvas.js';
import { drawRune, RUNES } from '../render/scene/runePalette.js';
import { createDawMixer, type DawMixerHandle } from './dawMixer.js';
import { injectSpookyHudStyle } from './spookyHudStyles.js';
import type { CritterToolHandle, CritterToolMode } from './critterTool.js';

/** Mirrors CanvasTool in src/render/scene/Canvas.ts. */
export type ToolName = 'paint' | 'erase' | 'critter';

export type ToastTone = 'info' | 'error' | 'success' | 'empty';

/** The part of Canvas's api the toolbar uses. */
export interface ToolbarCanvas {
  setActiveTool(tool: ToolName): void;
  getActiveTool(): ToolName;
  setActiveColor(colorIndex: number): void;
  undo(): void;
}

/** DAW transport, camera, and project callbacks wired by startApp(). */
export interface DawControls {
  getTempo(): number;
  setTempo(tempo: number): void;
  getScaleId(): ScaleId;
  setScaleId(scaleId: ScaleId): void;
  getPlaying(): boolean;
  setPlaying(playing: boolean): void;
  getMasterVolume(): number;
  setMasterVolume(volume: number): void;
  getCameraMode?: () => CameraViewMode;
  setCameraMode?: (mode: CameraViewMode) => void;
  loadDemo(): void;
  copyShareLink(): Promise<boolean> | boolean;
  onAudition?: () => void;
  onChannelChange?: (type: CritterType) => void;
  onInspectChannel?: (type: CritterType) => void;
}

export interface Toolbar {
  connect(canvas: ToolbarCanvas, critterTool: CritterToolHandle, daw?: DawControls): void;
  setMessage(text: string | null, tone?: ToastTone): void;
  setHint(text: string | null): void;
  syncDawControls(): void;
  syncAudioState(status: SampleLoadStatus, audioStarted: boolean): void;
  pulseBeat(): void;
  pulseChannel(type: CritterType): void;
  getOverlayElement(): HTMLElement;
}

interface ToggleItem<T> {
  readonly value: T;
  readonly label: string;
  readonly ariaLabel?: string;
  readonly swatch?: (typeof RUNES)[number];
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
      button.style.setProperty('--tp-rune', item.swatch.color);
      button.style.setProperty('--tp-rune-cut', `url("${drawRune(item.swatch.path).toDataURL()}")`);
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

/** Frame the 3D stage with the transport and editing console. */
export function mountToolbar(container: HTMLElement): Toolbar {
  injectSpookyHudStyle();
  container.parentElement?.classList.add('tp-root');
  container.classList.add('tp-stage');

  let canvas: ToolbarCanvas | null = null;
  let critterTool: CritterToolHandle | null = null;
  let daw: DawControls | null = null;
  let mixer: DawMixerHandle | null = null;
  let beatPulseTimer: number | null = null;
  let toastClearTimer: number | null = null;

  let currentHint: string | null = null;
  let currentMessage: string | null = null;
  let currentTone: ToastTone = 'info';

  const overlay = document.createElement('div');
  overlay.className = 'tp-hud-overlay';

  const topRow = document.createElement('div');
  topRow.className = 'tp-top-row';

  const topHud = document.createElement('header');
  topHud.className = 'tp-top-hud';

  const brandWrap = document.createElement('div');
  brandWrap.className = 'tp-brand-wrap';

  const brandTitle = document.createElement('h1');
  brandTitle.className = 'tp-brand';
  brandTitle.textContent = 'TombsPad';

  const beatLed = document.createElement('span');
  beatLed.className = 'tp-beat-led';
  beatLed.title = 'Beat clock pulse';

  const audioStatus = document.createElement('div');
  audioStatus.className = 'tp-audio-status';
  audioStatus.setAttribute('role', 'status');
  audioStatus.hidden = true;

  brandWrap.append(brandTitle);

  const dawGroup = document.createElement('div');
  dawGroup.className = 'tp-transport';
  dawGroup.setAttribute('role', 'group');
  dawGroup.setAttribute('aria-label', 'DAW Transport');

  const playButton = document.createElement('button');
  playButton.type = 'button';
  playButton.className = 'tp-play-btn';
  playButton.textContent = 'Play';
  playButton.dataset.playing = 'false';
  playButton.addEventListener('click', () => {
    if (!daw) return;
    daw.setPlaying(!daw.getPlaying());
    syncDawUI();
  });

  const bpmWrap = document.createElement('label');
  bpmWrap.className = 'tp-tempo';
  const bpmInput = document.createElement('input');
  bpmInput.type = 'range';
  bpmInput.min = String(TEMPO_MIN);
  bpmInput.max = String(TEMPO_MAX);
  bpmInput.value = '120';
  bpmInput.setAttribute('aria-label', 'Tempo BPM');
  const bpmReadout = document.createElement('span');
  bpmReadout.className = 'tp-bpm-val';
  bpmReadout.textContent = '120';
  const bpmUnit = document.createElement('span');
  bpmUnit.textContent = 'BPM';
  const bpmDisplay = document.createElement('span');
  bpmDisplay.className = 'tp-tempo-display';
  bpmDisplay.append(beatLed, bpmReadout, bpmUnit);
  bpmInput.addEventListener('input', () => {
    if (!daw) return;
    const val = Number(bpmInput.value);
    daw.setTempo(val);
    bpmReadout.textContent = String(Math.round(val));
  });
  bpmWrap.append(bpmDisplay, bpmInput);

  const scaleSelect = document.createElement('select');
  scaleSelect.className = 'tp-scale';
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
  masterLabel.textContent = 'Master';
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

  const viewToggleBtn = document.createElement('button');
  viewToggleBtn.type = 'button';
  viewToggleBtn.textContent = '3D Tilt';
  viewToggleBtn.title = 'Toggle 3D tilted / 2D top camera view';
  viewToggleBtn.setAttribute('aria-pressed', 'true');
  viewToggleBtn.addEventListener('click', () => {
    if (!daw?.getCameraMode || !daw.setCameraMode) return;
    const next: CameraViewMode = daw.getCameraMode() === '3d' ? '2d' : '3d';
    daw.setCameraMode(next);
    syncDawUI();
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

  const projectGroup = document.createElement('div');
  projectGroup.className = 'tp-project-controls';
  projectGroup.append(viewToggleBtn, demoButton, shareButton);

  dawGroup.append(playButton, bpmWrap, scaleSelect, masterWrap);
  topHud.append(brandWrap, projectGroup, dawGroup);

  const toast = document.createElement('div');
  toast.className = 'tp-toast';
  toast.setAttribute('role', 'status');
  toast.setAttribute('aria-live', 'polite');
  toast.hidden = true;

  const updateToast = (): void => {
    const text = currentMessage ?? currentHint;
    if (!text) {
      toast.hidden = true;
      toast.textContent = '';
      return;
    }
    toast.hidden = false;
    toast.dataset.tone = currentMessage !== null ? currentTone : 'info';
    toast.textContent = text;
  };

  topRow.append(topHud);
  container.append(toast, audioStatus);

  const bottomWrap = document.createElement('div');
  bottomWrap.className = 'tp-bottom-wrap';

  const dock = document.createElement('div');
  dock.className = 'tp-dock';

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
      syncTools();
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
    'Runes',
    RUNES.map((s, i) => ({
      value: i,
      label: '',
      ariaLabel: `Rune ${i + 1} (${s.name})`,
      swatch: s,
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
      const swatch = RUNES[entry.value];
      const kitLabel = getKitColorLabel(ch.presetId, entry.value as ColorIndex);
      const label = kitLabel
        ? `Rune ${entry.value + 1} (${swatch.name}) \u00b7 ${kitLabel}`
        : `Rune ${entry.value + 1} (${swatch.name})`;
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

  const mixerToggleBtn = document.createElement('button');
  mixerToggleBtn.type = 'button';
  mixerToggleBtn.className = 'tp-mixer-toggle';
  mixerToggleBtn.textContent = 'Mixer';
  mixerToggleBtn.setAttribute('aria-controls', 'tp-mixer');
  mixerToggleBtn.addEventListener('click', () => {
    if (!mixer) return;
    setMixerVisible(!mixer.isVisible());
  });

  mixer = createDawMixer({
    getScaleId: () => daw?.getScaleId() ?? 'pentatonic_minor',
    onAudition: () => daw?.onAudition?.(),
    onChannelChange: (type) => {
      if (critterTool) {
        updateSwatchHints(critterTool.getSelection().type);
      }
      daw?.onChannelChange?.(type);
    },
    onInspectChannel: (type) => daw?.onInspectChannel?.(type),
  });
  const setMixerVisible = (visible: boolean): void => {
    mixer?.setVisible(visible);
    mixerToggleBtn.setAttribute('aria-expanded', String(visible));
  };
  const desktopMixer = window.matchMedia('(min-width: 850px)');
  setMixerVisible(desktopMixer.matches);
  desktopMixer.addEventListener('change', ({ matches }) => setMixerVisible(matches));

  const syncDawUI = (): void => {
    if (!daw) return;
    const isPlayingNow = daw.getPlaying();
    playButton.textContent = isPlayingNow ? 'Pause' : 'Play';
    playButton.dataset.playing = String(isPlayingNow);
    const tempo = Math.round(daw.getTempo());
    bpmInput.value = String(tempo);
    bpmReadout.textContent = String(tempo);
    scaleSelect.value = daw.getScaleId();
    masterInput.value = String(Math.round(daw.getMasterVolume() * 100));
    if (daw.getCameraMode) {
      const mode = daw.getCameraMode();
      viewToggleBtn.textContent = mode === '3d' ? '3D Tilt' : '2D Top';
      viewToggleBtn.setAttribute('aria-pressed', String(mode === '3d'));
    }
    mixer?.refresh();
  };

  const primaryTools = document.createElement('div');
  primaryTools.className = 'tp-primary-tools';
  primaryTools.append(tools.element, undoGroup);

  const critterOptions = document.createElement('div');
  critterOptions.className = 'tp-critter-options';
  critterOptions.append(types.element, directions.element, modes.element);

  const syncTools = (): void => {
    if (!canvas) return;
    const tool = canvas.getActiveTool();
    tools.setPressed(tool);
    colours.element.hidden = tool === 'critter';
    critterOptions.hidden = tool !== 'critter';
  };

  toolbar.append(primaryTools, colours.element, critterOptions, mixerToggleBtn);
  dock.append(toolbar, mixer.element);
  bottomWrap.appendChild(dock);

  container.replaceWith(overlay);
  overlay.append(topRow, container, bottomWrap);

  return {
    connect(nextCanvas, nextCritterTool, nextDaw) {
      canvas = nextCanvas;
      critterTool = nextCritterTool;
      daw = nextDaw ?? null;
      canvas.setActiveColor(0);
      colours.setPressed(0);
      syncTools();
      const selection = critterTool.getSelection();
      types.setPressed(selection.type);
      directions.setPressed(selection.direction);
      modes.setPressed(critterTool.getMode());
      updateSwatchHints(selection.type);
      syncDawUI();
    },
    setMessage(text, tone = 'error') {
      if (toastClearTimer !== null) {
        window.clearTimeout(toastClearTimer);
        toastClearTimer = null;
      }
      currentMessage = text;
      currentTone = text === null ? 'info' : tone;
      updateToast();
      if (text !== null && (tone === 'success' || tone === 'info')) {
        toastClearTimer = window.setTimeout(() => {
          currentMessage = null;
          currentTone = 'info';
          toastClearTimer = null;
          updateToast();
        }, 4200);
      }
    },
    setHint(text) {
      currentHint = text;
      updateToast();
    },
    syncDawControls: syncDawUI,
    syncAudioState(status, audioStarted) {
      audioStatus.hidden = !audioStarted || (!status.loading && status.loaded > 0);
      const label = status.loading
        ? `Loading samples ${status.loaded}/${status.loaded + status.pending}`
        : 'Samples unavailable · Synth fallback';
      if (!audioStatus.hidden && audioStatus.textContent !== label) audioStatus.textContent = label;
    },
    pulseBeat() {
      beatLed.dataset.pulse = 'on';
      if (beatPulseTimer !== null) {
        window.clearTimeout(beatPulseTimer);
      }
      beatPulseTimer = window.setTimeout(() => {
        beatLed.dataset.pulse = 'off';
        beatPulseTimer = null;
      }, 110);
    },
    pulseChannel(type) {
      mixer?.pulseChannel(type);
    },
    getOverlayElement() {
      return overlay;
    },
  };
}
