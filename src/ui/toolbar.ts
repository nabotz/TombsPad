// Transport, editing tools, and mixer surrounding the playable altar.

import {
  DEFAULT_GRID_SIZE,
  DEFAULT_SCALE_ID,
  SCALE_IDS,
  TEMPO_MAX,
  TEMPO_MIN,
  type ColorIndex,
  type CritterType,
  type Direction,
  type ScaleId,
} from '../core/model/index.js';
import { colorToNote, midiNoteName, midiPitchClass, SCALES } from '../core/scale.js';
import {
  getChannelSettings,
  getKitColorLabel,
  type SampleLoadStatus,
} from '../audio/AudioEngine.js';
import type { CameraViewMode } from '../render/scene/Canvas.js';
import { drawRune, RUNES } from '../render/scene/runePalette.js';
import { createDawMixer, type DawMixerHandle } from './dawMixer.js';
import { GRID_SIZE_MAX, GRID_SIZE_MIN } from './gridResize.js';
import { createGuide } from './guide.js';
import { createInstrumentNotesDialog } from './instrumentNotes.js';
import { createPresetExportDialog, createPresetImportDialog } from './presetDialogs.js';
import type { PresetKind, ProjectPreset } from './presetFiles.js';
import { createShareDialog } from './shareDialog.js';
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
  getSelectedMixerChannel?: () => CritterType | undefined;
  /** Sends the raw select value; startApp checks it with isScaleId. */
  setScaleId(rawValue: string): void;
  getPlaying(): boolean;
  setPlaying(playing: boolean): void;
  getMasterVolume(): number;
  setMasterVolume(volume: number): void;
  getCameraMode?: () => CameraViewMode;
  setCameraMode?: (mode: CameraViewMode) => void;
  /** Freecam button: startApp enters or leaves Freecam, then calls syncFreecam. */
  onFreecamToggle(): void;
  /**
   * Grid inputs, on change (Enter or blur): the typed width and height, both finite numbers.
   * startApp clamps them to 8-32, resizes the Altar and calls syncGridSize with the real size.
   */
  onGridSizeChange(width: number, height: number): void;
  readonly templates: ReadonlyArray<{ readonly name: string; readonly group: string }>;
  /** Loads the entry at `index`; startApp validates it and may ask before replacing work. */
  loadTemplate(index: number): void;
  createShareLink(): string | null;
  getPreset(kind: PresetKind): ProjectPreset;
  hasAltarWork(): boolean;
  applyPreset(preset: ProjectPreset): void;
  onAudition?: () => void;
  onChannelChange?: (type: CritterType) => void;
  onInspectChannel?: (type: CritterType) => void;
}

export interface Toolbar {
  connect(canvas: ToolbarCanvas, critterTool: CritterToolHandle, daw?: DawControls): void;
  setMessage(text: string | null, tone?: ToastTone): void;
  setHint(text: string | null): void;
  /** Moves focus to Play when an action in the welcome strip hides it. */
  focusFirstControl(): void;
  syncDawControls(): void;
  /** Shows Freecam as on or off on the Freecam button. */
  syncFreecam(active: boolean): void;
  /** Shows the Altar's real size in the grid inputs. An empty or invalid entry snaps back to it. */
  syncGridSize(width: number, height: number): void;
  syncAudioState(status: SampleLoadStatus, audioStarted: boolean): void;
  pulseBeat(): void;
  pulseChannel(type: CritterType): void;
  addWelcome(element: HTMLElement): void;
}

/**
 * Sets `text` as the control's tooltip. With `asName` it is also the aria-label: for a control
 * whose visible text is a symbol or empty, or is not its name (sliders, selects). Without it the
 * control's own text stays its accessible name and the title is its description.
 */
function setTip(control: HTMLElement, text: string, asName = false): void {
  control.title = text;
  if (asName) control.setAttribute('aria-label', text);
}

/** Play/Pause keeps this one accessible name; aria-pressed="true" means paused. */
const PLAY_NAME = 'Pause';
const PAUSE_TIP = 'Pause playback: critters stop and go quiet.';
const RESUME_TIP = 'Resume playback: critters walk and play again.';
const FREECAM_TIP =
  'Freecam: fly the camera around the graveyard. W A S D move, Q and E go up and down, and dragging with the middle mouse button looks around. Painting pauses while you fly. Press Esc or this button to return to the normal view.';
const GRID_TIP_TAIL = `${GRID_SIZE_MIN} to ${GRID_SIZE_MAX}. Type a number, then press Enter. Shrinking sets aside the note symbols and critters that no longer fit, and growing brings them back. Resizing clears Undo.`;
const GRID_WIDTH_TIP = `Grid width: columns on the altar, ${GRID_TIP_TAIL}`;
const GRID_HEIGHT_TIP = `Grid height: rows on the altar, ${GRID_TIP_TAIL}`;
/**
 * A rune key's tooltip and aria-label: the symbol and slot colour, then the base note the active
 * scale gives the slot (`note`, empty until a scale is known) and, with a drum kit on the active
 * critter, the kit sound it plays.
 */
function runeTip(index: number, note: string, kitLabel?: string | null): string {
  const { symbol, name } = RUNES[index];
  const action = kitLabel
    ? `plays ${kitLabel}${note && `, base note ${note}`}`
    : `paints ${note && `base note ${note}, `}note ${index + 1} of ${RUNES.length} of the scale`;
  return `${symbol} note symbol (${name}) ${action}.`;
}

interface ToggleItem<T> {
  readonly value: T;
  readonly label: string;
  readonly tip: string;
  /** Also use `tip` as the aria-label (the label is a symbol or empty). */
  readonly tipIsName?: boolean;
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
    setTip(button, item.tip, item.tipIsName);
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
  beatLed.title = 'Flashes on every beat.';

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
  // One fixed accessible name; aria-pressed carries the state. Text and title show the action.
  playButton.setAttribute('aria-label', PLAY_NAME);
  playButton.setAttribute('aria-pressed', 'true');
  playButton.title = RESUME_TIP;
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
  setTip(
    bpmInput,
    `Tempo: beats per minute, ${TEMPO_MIN} to ${TEMPO_MAX}. Critters take one step per beat.`,
    true,
  );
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
    daw.setTempo(bpmInput.valueAsNumber);
    bpmReadout.textContent = String(daw.getTempo());
  });
  bpmWrap.append(bpmDisplay, bpmInput);

  const scaleSelect = document.createElement('select');
  scaleSelect.className = 'tp-scale';
  setTip(scaleSelect, 'Scale: choose the base notes shown on the symbol keys.', true);
  for (const id of SCALE_IDS) {
    const opt = document.createElement('option');
    opt.value = id;
    const { name, notes } = SCALES[id];
    opt.textContent = `${midiPitchClass(notes[0])} ${name}`;
    scaleSelect.appendChild(opt);
  }
  scaleSelect.addEventListener('change', () => {
    if (!daw) return;
    daw.setScaleId(scaleSelect.value);
    scaleSelect.value = daw.getScaleId();
    syncSwatchLabels();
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
  setTip(masterInput, 'Master volume: how loud the whole altar plays.', true);
  masterInput.addEventListener('input', () => {
    if (!daw) return;
    daw.setMasterVolume(Number(masterInput.value) / 100);
  });
  masterWrap.append(masterLabel, masterInput);

  const viewToggleBtn = document.createElement('button');
  viewToggleBtn.type = 'button';
  viewToggleBtn.textContent = '3D Tilt';
  viewToggleBtn.title = 'Camera: switch between the tilted 3D view and a flat top-down view.';
  viewToggleBtn.setAttribute('aria-pressed', 'true');
  viewToggleBtn.addEventListener('click', () => {
    if (!daw?.getCameraMode || !daw.setCameraMode) return;
    const next: CameraViewMode = daw.getCameraMode() === '3d' ? '2d' : '3d';
    daw.setCameraMode(next);
    syncDawUI();
  });

  const freecamButton = document.createElement('button');
  freecamButton.type = 'button';
  freecamButton.className = 'tp-freecam';
  freecamButton.textContent = 'Freecam';
  freecamButton.setAttribute('aria-pressed', 'false');
  setTip(freecamButton, FREECAM_TIP, true);
  freecamButton.addEventListener('click', () => daw?.onFreecamToggle());

  // Grid size: a visible axis mark and a number field. The field's aria-label is its name.
  const makeGridField = (
    axisMark: string,
    name: string,
    tip: string,
  ): { readonly field: HTMLLabelElement; readonly input: HTMLInputElement } => {
    const field = document.createElement('label');
    field.className = 'tp-grid-field';
    field.title = tip;
    const mark = document.createElement('span');
    mark.className = 'tp-grid-axis';
    mark.textContent = axisMark;
    mark.setAttribute('aria-hidden', 'true');
    const input = document.createElement('input');
    input.type = 'number';
    input.min = String(GRID_SIZE_MIN);
    input.max = String(GRID_SIZE_MAX);
    input.step = '1';
    input.inputMode = 'numeric';
    input.enterKeyHint = 'done';
    input.value = String(DEFAULT_GRID_SIZE);
    input.title = tip;
    input.setAttribute('aria-label', name);
    field.append(mark, input);
    return { field, input };
  };
  const gridWidthField = makeGridField('W', 'Grid width', GRID_WIDTH_TIP);
  const gridHeightField = makeGridField('H', 'Grid height', GRID_HEIGHT_TIP);
  /** The size last passed to syncGridSize; startApp syncs it right after mount. */
  let shownGridSize = { width: DEFAULT_GRID_SIZE, height: DEFAULT_GRID_SIZE };
  const syncGridSizeUI = (width: number, height: number): void => {
    shownGridSize = { width, height };
    gridWidthField.input.value = String(width);
    gridHeightField.input.value = String(height);
  };
  // Runs on change (Enter or blur), not on every keystroke. An empty or non-numeric entry snaps
  // back to the real size; an out-of-range number goes to startApp, which clamps it.
  const commitGridSize = (): void => {
    const width = gridWidthField.input.valueAsNumber;
    const height = gridHeightField.input.valueAsNumber;
    if (!daw || !Number.isFinite(width) || !Number.isFinite(height)) {
      syncGridSizeUI(shownGridSize.width, shownGridSize.height);
      return;
    }
    daw.onGridSizeChange(width, height);
  };
  gridWidthField.input.addEventListener('change', commitGridSize);
  gridHeightField.input.addEventListener('change', commitGridSize);

  const share = createShareDialog();
  const shareButton = document.createElement('button');
  shareButton.type = 'button';
  shareButton.textContent = 'Share';
  shareButton.title = 'Get a link to this altar.';
  shareButton.setAttribute('aria-haspopup', 'dialog');
  shareButton.setAttribute('aria-controls', share.element.id);
  shareButton.addEventListener('click', () => {
    if (!daw) return;
    const url = daw.createShareLink();
    if (url) share.show(url);
    else setMessage('Could not build a share link.');
  });

  const templatePlaceholder = document.createElement('option');
  templatePlaceholder.value = '';
  templatePlaceholder.textContent = 'Templates';
  const templateSelect = document.createElement('select');
  templateSelect.className = 'tp-templates';
  templateSelect.appendChild(templatePlaceholder);
  templateSelect.disabled = true;
  templateSelect.setAttribute('aria-label', 'Templates');
  templateSelect.title = 'Templates: load a ready-made pattern on the altar.';
  // Reset the action so the same template can be selected again.
  templateSelect.addEventListener('change', () => {
    const value = templateSelect.value;
    templateSelect.value = '';
    if (value !== '') daw?.loadTemplate(Number(value));
  });
  const setTemplates = (templates: DawControls['templates']): void => {
    const groups = new Map<string, HTMLOptGroupElement>();
    templates.forEach(({ name, group }, index) => {
      let options = groups.get(group);
      if (!options) {
        options = document.createElement('optgroup');
        options.label = group;
        groups.set(group, options);
      }
      const option = document.createElement('option');
      option.value = String(index);
      option.textContent = name;
      options.appendChild(option);
    });
    templateSelect.replaceChildren(templatePlaceholder, ...groups.values());
    templateSelect.value = '';
    templateSelect.disabled = templates.length === 0;
  };

  const guide = createGuide();
  const guideButton = document.createElement('button');
  guideButton.type = 'button';
  guideButton.textContent = 'Guide';
  guideButton.setAttribute('aria-haspopup', 'dialog');
  guideButton.setAttribute('aria-controls', guide.id);
  guideButton.addEventListener('click', () => guide.showModal());

  const presetImport = createPresetImportDialog(
    () => daw?.hasAltarWork() ?? false,
    (preset) => daw?.applyPreset(preset),
  );
  const presetExport = createPresetExportDialog((kind) => {
    if (!daw) throw new Error('The altar is still loading.');
    return daw.getPreset(kind);
  });
  const presetButtons = [
    { name: 'Import', dialog: presetImport },
    { name: 'Export', dialog: presetExport },
  ].map(({ name, dialog }) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = name;
    button.setAttribute('aria-haspopup', 'dialog');
    button.setAttribute('aria-controls', dialog.element.id);
    button.addEventListener('click', () => {
      if (daw) dialog.show();
    });
    return button;
  });

  const projectGroup = document.createElement('div');
  projectGroup.className = 'tp-project-controls';
  projectGroup.id = 'tp-project-group';
  projectGroup.append(templateSelect, guideButton, ...presetButtons, shareButton);

  // Camera cluster in the dock's right-hand rack: Freecam and the grid size at every width, plus
  // 3D Tilt below 1200 px (placeViewToggle puts it first).
  const cameraControls = document.createElement('div');
  cameraControls.className = 'tp-camera-controls';
  cameraControls.setAttribute('role', 'group');
  cameraControls.setAttribute('aria-label', 'Camera and grid');
  cameraControls.append(freecamButton, gridWidthField.field, gridHeightField.field);

  // Phones: one disclosure button reveals the same projectGroup node set; CSS moves its box.
  const MORE_TIP = 'More project controls';
  const moreButton = document.createElement('button');
  moreButton.type = 'button';
  moreButton.className = 'tp-more';
  moreButton.textContent = 'More';
  setTip(moreButton, MORE_TIP, true);
  moreButton.setAttribute('aria-controls', projectGroup.id);
  const setMoreOpen = (open: boolean): void => {
    moreButton.setAttribute('aria-expanded', String(open));
    topHud.dataset.moreOpen = String(open);
  };
  const isMoreOpen = (): boolean => moreButton.getAttribute('aria-expanded') === 'true';
  setMoreOpen(false);
  moreButton.addEventListener('click', () => setMoreOpen(!isMoreOpen()));
  // Esc closes the open More sheet first. preventDefault marks the key as handled, so startApp's
  // window-level Esc (leave Freecam) waits for the next press.
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !isMoreOpen()) return;
    event.preventDefault();
    const focusWasInside = topHud.contains(document.activeElement);
    setMoreOpen(false);
    if (focusWasInside) moreButton.focus();
  });
  document.addEventListener('pointerdown', (event) => {
    if (
      !isMoreOpen() ||
      guide.open ||
      share.element.open ||
      presetImport.element.open ||
      presetExport.element.open
    )
      return;
    if (event.target instanceof Node && topHud.contains(event.target)) return;
    setMoreOpen(false);
  });

  dawGroup.append(playButton, bpmWrap, scaleSelect, masterWrap);
  topHud.append(brandWrap, moreButton, projectGroup, dawGroup);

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
      {
        value: 'paint',
        label: 'Paint',
        tip: 'Paint: click or drag over tiles to paint the selected note symbol.',
      },
      {
        value: 'erase',
        label: 'Erase',
        tip: 'Erase: click or drag over cells to clear them.',
      },
      {
        value: 'critter',
        label: 'Critter',
        tip: 'Critter: click a tile to place the selected critter. It walks one tile per beat and plays the note it lands on.',
      },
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
  undoButton.title = 'Undo: take back the last painted or erased cell.';
  undoButton.addEventListener('click', () => canvas?.undo());
  undoGroup.appendChild(undoButton);

  const colours = toggleGroup<number>(
    'Symbols',
    RUNES.map((s, i) => ({
      value: i,
      label: '',
      tip: runeTip(i, ''),
      tipIsName: true,
      swatch: s,
    })),
    (index) => {
      if (!canvas) return;
      canvas.setActiveColor(index);
      colours.setPressed(index);
    },
  );

  const syncSwatchLabels = (): void => {
    const scaleId = daw?.getScaleId() ?? DEFAULT_SCALE_ID;
    const activeCritter = critterTool?.getSelection().type;
    const channel = activeCritter && getChannelSettings(activeCritter);
    for (const entry of colours.buttons) {
      const index = entry.value as ColorIndex;
      const midi = colorToNote(scaleId, index);
      const note = midi === null ? '' : midiNoteName(midi);
      const kitLabel = channel && getKitColorLabel(channel.presetId, index);
      entry.button.textContent = note;
      setTip(entry.button, runeTip(index, note, kitLabel), true);
    }
  };

  const types = toggleGroup<CritterType>(
    'Critter',
    [
      {
        value: 'ghost',
        label: 'Ghost',
        tip: 'Ghost: place ghosts with the Critter tool. Pick its sound in the Mixer.',
      },
      {
        value: 'pumpkin',
        label: 'Pumpkin',
        tip: 'Pumpkin: place pumpkins with the Critter tool. Pick its sound in the Mixer.',
      },
      {
        value: 'bat',
        label: 'Bat',
        tip: 'Bat: place bats with the Critter tool. Pick its sound in the Mixer.',
      },
      {
        value: 'spider',
        label: 'Spider',
        tip: 'Spider: place spiders with the Critter tool. Pick its sound in the Mixer.',
      },
    ],
    (type) => {
      if (!critterTool) return;
      critterTool.setSelection({ ...critterTool.getSelection(), type });
      const selectedType = critterTool.getSelection().type;
      types.setPressed(selectedType);
      syncSwatchLabels();
    },
  );

  const directions = toggleGroup<Direction>(
    'Dir',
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
        tip: 'Remove: with the Critter tool, click a critter to take it off the altar.',
      },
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
  mixerToggleBtn.title = 'Mixer: show or hide the sound controls for each critter.';
  mixerToggleBtn.setAttribute('aria-controls', 'tp-mixer');
  mixerToggleBtn.addEventListener('click', () => {
    if (!mixer) return;
    setMixerVisible(!mixer.isVisible());
  });

  const notes = createInstrumentNotesDialog(
    () => daw?.getScaleId() ?? DEFAULT_SCALE_ID,
    colours.buttons.map(({ button }) => button.style.getPropertyValue('--tp-rune-cut')),
  );
  const notesButton = document.createElement('button');
  notesButton.type = 'button';
  notesButton.textContent = 'Notes';
  notesButton.title = 'See which sound each symbol plays in the mixer.';
  notesButton.setAttribute('aria-haspopup', 'dialog');
  notesButton.setAttribute('aria-controls', notes.element.id);
  notesButton.addEventListener('click', () => {
    notes.show(daw?.getSelectedMixerChannel?.() ?? mixer?.selectedChannel() ?? 'ghost');
  });

  mixer = createDawMixer({
    getScaleId: () => daw?.getScaleId() ?? DEFAULT_SCALE_ID,
    onAudition: () => daw?.onAudition?.(),
    onChannelChange: (type) => {
      syncSwatchLabels();
      daw?.onChannelChange?.(type);
    },
    onInspectChannel: (type) => daw?.onInspectChannel?.(type),
  });
  const setMixerVisible = (visible: boolean): void => {
    mixer?.setVisible(visible);
    mixerToggleBtn.setAttribute('aria-expanded', String(visible));
    notesButton.hidden = !visible;
  };
  const desktopMixer = window.matchMedia('(min-width: 850px)');
  setMixerVisible(desktopMixer.matches);
  desktopMixer.addEventListener('change', ({ matches }) => setMixerVisible(matches));

  const syncDawUI = (): void => {
    syncSwatchLabels();
    if (!daw) return;
    const isPlayingNow = daw.getPlaying();
    playButton.textContent = isPlayingNow ? 'Pause' : 'Play';
    playButton.dataset.playing = String(isPlayingNow);
    playButton.setAttribute('aria-pressed', String(!isPlayingNow));
    playButton.title = isPlayingNow ? PAUSE_TIP : RESUME_TIP;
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

  const TOOL_HINTS: Record<ToolName, string> = {
    paint: 'Pick a note symbol, then click or drag on the altar.',
    erase: 'Click or drag over note symbols to clear them.',
    critter: 'Pick a critter, then click a tile to place it.',
  };
  const hint = document.createElement('p');
  hint.className = 'tp-hint';
  hint.textContent = TOOL_HINTS.paint;

  const syncTools = (): void => {
    if (!canvas) return;
    const tool = canvas.getActiveTool();
    tools.setPressed(tool);
    hint.textContent = TOOL_HINTS[tool];
    colours.element.hidden = tool === 'critter';
    critterOptions.hidden = tool !== 'critter';
  };

  // Bottom row of the left panel: Mixer, Notes and 3D Tilt. Below 1200 px it uses display: contents
  // and 3D Tilt leads the camera cluster, so the phone layout keeps its budget.
  const panelFoot = document.createElement('div');
  panelFoot.className = 'tp-panel-foot';
  const mixerTools = document.createElement('div');
  mixerTools.className = 'tp-mixer-tools';
  mixerTools.append(mixerToggleBtn, notesButton);
  panelFoot.appendChild(mixerTools);
  toolbar.append(primaryTools, colours.element, hint, critterOptions, panelFoot);
  const widePanel = window.matchMedia('(min-width: 1200px)');
  const placeViewToggle = (wide: boolean): void => {
    if (wide) panelFoot.append(viewToggleBtn);
    else cameraControls.prepend(viewToggleBtn);
  };
  placeViewToggle(widePanel.matches);
  widePanel.addEventListener('change', ({ matches }) => placeViewToggle(matches));
  const dockRack = document.createElement('div');
  dockRack.className = 'tp-dock-rack';
  dockRack.append(cameraControls, mixer.element);
  dock.append(toolbar, dockRack);
  bottomWrap.appendChild(dock);

  container.replaceWith(overlay);
  overlay.append(
    topRow,
    container,
    bottomWrap,
    guide,
    share.element,
    notes.element,
    presetImport.element,
    presetExport.element,
  );

  function setMessage(text: string | null, tone: ToastTone = 'error'): void {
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
  }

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
      setTemplates(daw?.templates ?? []);
      syncDawUI();
    },
    setMessage,
    setHint(text) {
      currentHint = text;
      updateToast();
    },
    focusFirstControl() {
      playButton.focus();
    },
    syncDawControls: syncDawUI,
    syncFreecam(active) {
      freecamButton.setAttribute('aria-pressed', String(active));
    },
    syncGridSize: syncGridSizeUI,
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
    addWelcome(element) {
      topRow.appendChild(element);
    },
  };
}
