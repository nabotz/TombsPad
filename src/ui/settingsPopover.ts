// Settings popover for the TombsPad HUD (ui-polish Settings_Popover; Requirements 4.1, 4.2, 9.1,
// 9.2, 11.1 and 11.2). One settings button for the top-right cluster opens a small panel with
// Tempo (− / value / +), Scale, Volume and the 3D view toggle.
//
// Data flow. Every control talks only to a SettingsPort (ports.ts); nothing here imports
// src/audio/ or an owner HUD file. After each setter the component calls syncFromPort(), which
// re-reads every value through the getters, so startApp's validation (normalizeTempo, isScaleId,
// the engine's clamps) decides what is shown and a rejected entry snaps back. startApp also calls
// syncFromPort() when something else changes a value, e.g. after loading an example.
//
// Open and close belong to the popover primitive (popover.ts). It wires the anchor's click to
// toggle and manages aria-expanded, Escape, outside click, focus return and viewport clamping, so
// this module adds no click listener to the anchor.
//
// Tempo reuses main's toolbar behaviour: −/+ step by TEMPO_STEP from the stored tempo; the number
// input commits on change and on Enter, never per keystroke, and skips the commit when its text
// already shows the stored tempo (Enter followed by change would otherwise commit twice). Closing
// the popover counts as leaving the field, like a blur: a pending entry is committed then, because
// a browser may not fire change for a focused input that is hidden.
//
// The pure helpers at the top take plain values, so Node tests can cover them without a DOM.
//
// Styling hooks for the HUD stylesheet (task 5.1). This module sets no colours and no inline
// styles; text goes in through textContent and value only.
// - `.tp-settings-anchor`: the settings button. Holds `.tp-settings-anchor-icon` (the svg) and
//   `.tp-settings-summary` (the live "116 · Harmonic minor" text; give it tabular-nums).
//   aria-expanded is set by the primitive.
// - `.tp-settings`: the body inside `.tp-popover`. `.tp-settings-title` is the Cinzel heading.
// - `.tp-settings-row` per setting, with `data-setting="tempo" | "scale" | "master" | "tilt"`.
//   Each row is a `.tp-settings-label` (a <label for>) then a `.tp-settings-control` wrapper.
// - Tempo: `.tp-settings-step` (− and +), `.tp-settings-tempo` (the number input), and
//   `.tp-settings-unit` (BPM). step=5 flags off-grid tempos such as 116 as :invalid, so do not
//   style :invalid on the input.
// - Scale: `.tp-settings-select`. Master: `.tp-settings-range` and `.tp-settings-readout` (%).
// - 3D view: `.tp-settings-switch` (a button with aria-pressed) holding `.tp-settings-switch-thumb`.

import { SCALE_IDS, TEMPO_MAX, TEMPO_MIN } from '../core/model/index.js';
import { COPY, percentValueText, settingsSummary, tempoValueText } from './copy.js';
import type { CopyTable } from './copy.js';
import { icon } from './icons.js';
import { createPopover } from './popover.js';
import type { SettingsPort } from './ports.js';

// ---------------------------------------------------------------------------------------------
// Pure helpers
// ---------------------------------------------------------------------------------------------

/** Tempo change of the −/+ buttons and the number input's step, in beats per minute (as on main). */
export const TEMPO_STEP = 5;

/** Master range resolution: whole percents. */
const MASTER_STEP = 0.01;

/**
 * The tempo the −/+ buttons ask for: `current + delta`, clamped to [TEMPO_MIN, TEMPO_MAX]. Not
 * snapped to the step grid, so 116 + 5 is 121, as on main. NaN stays NaN, which the port rejects.
 */
export function stepTempo(current: number, delta: number): number {
  return Math.min(TEMPO_MAX, Math.max(TEMPO_MIN, current + delta));
}

/**
 * False when the number input's text already shows the stored tempo. Keeps Enter and the change
 * event that can follow it from committing the same entry twice.
 */
export function shouldCommitTempo(inputText: string, storedTempo: number): boolean {
  return inputText !== String(storedTempo);
}

/** Master volume (0..1) as a whole percent in 0..100. Clamped; non-finite input reads as 0. */
export function masterPercent(volume: number): number {
  if (!Number.isFinite(volume)) return 0;
  return Math.round(Math.min(1, Math.max(0, volume)) * 100);
}

// ---------------------------------------------------------------------------------------------
// DOM component
// ---------------------------------------------------------------------------------------------

export interface SettingsPopoverHandle {
  /** The single settings control for the top-right cluster. The caller places it in the DOM. */
  readonly anchorButton: HTMLButtonElement;
  /** Re-read every value through the port and update the controls and the anchor summary. */
  syncFromPort(): void;
  /** Close if open, then remove the panel, the anchor and every listener. Idempotent. */
  dispose(): void;
}

let instanceCount = 0;

function textButton(
  className: string,
  text: string,
  ariaLabel: string,
  tip: string,
): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = className;
  button.textContent = text;
  button.setAttribute('aria-label', ariaLabel);
  button.title = tip;
  return button;
}

function settingRow(
  setting: 'tempo' | 'scale' | 'master' | 'tilt',
  labelText: string,
  controlId: string,
  ...controls: HTMLElement[]
): HTMLDivElement {
  const row = document.createElement('div');
  row.className = 'tp-settings-row';
  row.dataset.setting = setting;
  const label = document.createElement('label');
  label.className = 'tp-settings-label';
  label.htmlFor = controlId;
  label.textContent = labelText;
  const control = document.createElement('div');
  control.className = 'tp-settings-control';
  control.append(...controls);
  row.append(label, control);
  return row;
}

/**
 * Build the settings control and its popover, driven by `port`. The panel is mounted (hidden) on
 * document.body by the primitive; place `anchorButton` in the HUD. Values are read from the port
 * once here, so construct it only after the port is wired.
 */
export function createSettingsPopover(
  port: SettingsPort,
  labels: CopyTable = COPY,
): SettingsPopoverHandle {
  const copy = labels.settings;
  instanceCount += 1;
  const idPrefix = `tp-settings-${instanceCount}`;
  const titleId = `${idPrefix}-title`;
  const tempoInputId = `${idPrefix}-tempo`;
  const scaleSelectId = `${idPrefix}-scale`;
  const masterRangeId = `${idPrefix}-master`;
  const tiltButtonId = `${idPrefix}-tilt`;

  // Anchor: settings icon plus the live summary. The name comes from aria-label, so the summary
  // is a visual readout; the same values are reachable inside the popover.
  const anchorButton = document.createElement('button');
  anchorButton.type = 'button';
  anchorButton.className = 'tp-settings-anchor';
  anchorButton.setAttribute('aria-label', copy.label);
  anchorButton.title = copy.tip;
  const summary = document.createElement('span');
  summary.className = 'tp-settings-summary';
  anchorButton.append(
    icon('settings', { size: 18, className: 'tp-settings-anchor-icon' }),
    summary,
  );

  const title = document.createElement('h2');
  title.id = titleId;
  title.className = 'tp-settings-title';
  title.textContent = copy.title;

  // Tempo: − / number input / BPM / +.
  const slower = textButton('tp-settings-step', copy.slowerGlyph, copy.slower, copy.slowerTip);
  const faster = textButton('tp-settings-step', copy.fasterGlyph, copy.faster, copy.fasterTip);
  const tempoInput = document.createElement('input');
  tempoInput.type = 'number';
  tempoInput.id = tempoInputId;
  tempoInput.className = 'tp-settings-tempo';
  tempoInput.min = String(TEMPO_MIN);
  tempoInput.max = String(TEMPO_MAX);
  tempoInput.step = String(TEMPO_STEP);
  tempoInput.title = copy.tempoTip;
  // aria-valuetext already says "beats per minute", so the visible unit is not read twice.
  const tempoUnit = document.createElement('span');
  tempoUnit.className = 'tp-settings-unit';
  tempoUnit.textContent = copy.tempoUnit;
  tempoUnit.setAttribute('aria-hidden', 'true');

  // Scale: human names from the copy table, in SCALE_IDS order.
  const scaleSelect = document.createElement('select');
  scaleSelect.id = scaleSelectId;
  scaleSelect.className = 'tp-settings-select';
  scaleSelect.title = copy.scaleTip;
  for (const id of SCALE_IDS) {
    const option = document.createElement('option');
    option.value = id;
    option.textContent = copy.scales[id];
    scaleSelect.append(option);
  }

  // Master: 0..1 range and a % readout. The range speaks the same % through aria-valuetext.
  const masterRange = document.createElement('input');
  masterRange.type = 'range';
  masterRange.id = masterRangeId;
  masterRange.className = 'tp-settings-range';
  masterRange.min = '0';
  masterRange.max = '1';
  masterRange.step = String(MASTER_STEP);
  masterRange.title = copy.masterTip;
  const masterReadout = document.createElement('span');
  masterReadout.className = 'tp-settings-readout';
  masterReadout.setAttribute('aria-hidden', 'true');

  // 3D view: a toggle button; the state is aria-pressed, the thumb is drawn by 5.1.
  const tiltButton = document.createElement('button');
  tiltButton.type = 'button';
  tiltButton.id = tiltButtonId;
  tiltButton.className = 'tp-settings-switch';
  tiltButton.setAttribute('aria-label', copy.tilt);
  tiltButton.setAttribute('aria-pressed', 'false');
  tiltButton.title = copy.tiltTip;
  const tiltThumb = document.createElement('span');
  tiltThumb.className = 'tp-settings-switch-thumb';
  tiltButton.append(tiltThumb);

  const body = document.createElement('div');
  body.className = 'tp-settings';
  body.append(
    title,
    settingRow('tempo', copy.tempo, tempoInputId, slower, tempoInput, tempoUnit, faster),
    settingRow('scale', copy.scale, scaleSelectId, scaleSelect),
    settingRow('master', copy.master, masterRangeId, masterRange, masterReadout),
    settingRow('tilt', copy.tilt, tiltButtonId, tiltButton),
  );

  let disposed = false;

  const popover = createPopover({
    anchor: anchorButton,
    content: body,
    labelledBy: titleId,
    onClose: () => commitTempo(),
  });

  function syncFromPort(): void {
    if (disposed) return;
    const tempo = port.getTempo();
    const scale = port.getScale();
    const master = port.getMaster();
    const percent = percentValueText(masterPercent(master));

    tempoInput.value = String(tempo);
    tempoInput.setAttribute('aria-valuetext', tempoValueText(tempo));
    scaleSelect.value = scale;
    masterRange.value = String(master);
    masterRange.setAttribute('aria-valuetext', percent);
    masterReadout.textContent = percent;
    tiltButton.setAttribute('aria-pressed', String(port.getTilt()));
    summary.textContent = settingsSummary(tempo, scale);
    // The summary can change the anchor's width; keep an open panel attached to it.
    popover.reposition();
  }

  function nudgeTempo(delta: number): void {
    port.setTempo(stepTempo(port.getTempo(), delta));
    syncFromPort();
  }

  // The raw number goes to setTempo (an empty or invalid entry reads as NaN); syncFromPort() then
  // shows the stored tempo, so a rejected or out-of-range entry snaps back.
  function commitTempo(): void {
    if (disposed || !shouldCommitTempo(tempoInput.value, port.getTempo())) return;
    port.setTempo(tempoInput.valueAsNumber);
    syncFromPort();
  }

  const lifetime = new AbortController();
  const { signal } = lifetime;

  slower.addEventListener('click', () => nudgeTempo(-TEMPO_STEP), { signal });
  faster.addEventListener('click', () => nudgeTempo(TEMPO_STEP), { signal });
  tempoInput.addEventListener('change', commitTempo, { signal });
  tempoInput.addEventListener(
    'keydown',
    (event) => {
      if (event.key === 'Enter' && !event.isComposing) commitTempo();
    },
    { signal },
  );
  // Keep the spoken value in step with what is typed; the commit still waits for change or Enter.
  tempoInput.addEventListener(
    'input',
    () => {
      const typed = tempoInput.valueAsNumber;
      if (Number.isFinite(typed)) tempoInput.setAttribute('aria-valuetext', tempoValueText(typed));
      else tempoInput.removeAttribute('aria-valuetext');
    },
    { signal },
  );
  scaleSelect.addEventListener(
    'change',
    () => {
      port.setScale(scaleSelect.value);
      syncFromPort();
    },
    { signal },
  );
  masterRange.addEventListener(
    'input',
    () => {
      port.setMaster(masterRange.valueAsNumber);
      syncFromPort();
    },
    { signal },
  );
  tiltButton.addEventListener(
    'click',
    () => {
      port.setTilt(!port.getTilt());
      syncFromPort();
    },
    { signal },
  );

  syncFromPort();

  return {
    anchorButton,
    syncFromPort,
    dispose() {
      if (disposed) return;
      // Set first, so the close inside popover.dispose() does not commit a pending entry.
      disposed = true;
      lifetime.abort();
      popover.dispose();
      anchorButton.remove();
    },
  };
}
