// Slim mixer panel for the HUD (ui-polish Mixer_Panel; Requirements 5.1-5.3, 5.5, 5.6, 9.1-9.3,
// 10.2, 11.1 and 11.2). It replaces the owner's four tombstone cards (dawMixer.ts) with one
// compact panel of four one-line Channel_Rows, collapsed by default.
//
// Structure. The top half of this file is pure helpers that take plain values, so Node tests can
// cover them without a DOM: groupInstruments, levelPercent, levelFromPercent, octaveOptions,
// octaveValue, channelState and noteTint. The bottom half, createMixerPanel(), is the DOM shell.
// Importing this module touches no DOM; only createMixerPanel() does.
//
// Data. Everything goes through a MixerPort (ports.ts); nothing is imported from src/audio/.
// Pull model: after every setter the row is re-read through port.getChannel, because the engine
// may clamp the value and setInstrument resets octave and reverb. A solo change re-reads every
// row, since it changes which channels are heard. Expanding the panel also re-reads every row.
// refresh() is public so startApp can re-read after an outside change (an example load, say).
//
// Markup (class names are the styling hooks for task 5.1; this module sets no colours):
//
//   button.tp-mix-toggle [aria-expanded, aria-controls]   the dock's Mixer toggle
//     svg.tp-mix-toggle-icon, span.tp-mix-toggle-label
//   section.tp-mix-panel [hidden while collapsed, aria-labelledby the title]
//     div.tp-mix-header
//       h2.tp-mix-title                                   Cinzel section title
//       button.tp-mix-close                               collapses, focus back to the toggle
//     ul.tp-mix-rows
//       li.tp-mix-row [data-channel, data-state, style="--tp-note: <Note_Color>"]
//         div.tp-mix-line                                 the one-line row
//           span.tp-mix-glyph [data-pulse while pulsing] > svg.tp-mix-glyph-icon
//           span.tp-mix-name                              small-caps micro-label
//           select.tp-mix-instrument                      optgroups with human labels
//           span.tp-mix-level > input.tp-mix-range + span.tp-mix-value
//           button.tp-mix-flag.tp-mix-mute [aria-pressed]      visible "M", named "Ghost: Mute"
//           button.tp-mix-flag.tp-mix-solo [aria-pressed]      visible "S", named "Ghost: Solo"
//           button.tp-mix-more [aria-expanded, aria-controls] > svg.tp-mix-chevron
//         div.tp-mix-detail [hidden while closed]         the disclosure's second line
//           label.tp-mix-field.tp-mix-octave-field > span.tp-mix-field-label + select.tp-mix-octave
//           label.tp-mix-field.tp-mix-reverb-field
//             > span.tp-mix-field-label + input.tp-mix-range.tp-mix-reverb + span.tp-mix-value
//           button.tp-mix-audition > svg.tp-mix-audition-icon + span.tp-mix-audition-label
//
// - data-state on a row is "ready", "muted", "solo" or "suppressed" (another channel is on solo).
// - The --tp-note custom property is the only colour this module writes, and only when the port's
//   noteColor is one of the eight Note_Colors (Requirement 2.2).
// - The tp-mix- prefix keeps clear of the owner's .tp-mixer, .tp-mixer-toggle and .tp-ch-* rules,
//   so both mixers can coexist until task 5.1 rewrites the stylesheet.
// - 5.1 must keep `[hidden] { display: none }` for .tp-mix-panel and .tp-mix-detail if it sets
//   their display, and should cap .tp-mix-panel's height (Requirement 5.4): with every row's
//   disclosure open the rows are taller than the 42% budget.
//
// Pulse. pulse(id) sets data-pulse on the row's glyph and removes it MOTION.base (180 ms) later,
// with one timer per row that a retrigger resets. It writes one attribute and reads no layout, so
// it is cheap enough to call on every note. 5.1 styles [data-pulse] with opacity and transform
// only (Requirement 10.2). Muted and suppressed rows, and a collapsed panel, do not pulse.
//
// Focus and Escape. Expanding moves focus to the first row's instrument select. Collapsing moves
// focus to the toggle when focus was inside the panel, so a programmatic collapse never steals
// focus from the board. Escape collapses the panel while it is expanded; the listener sits on the
// panel and on the toggle, not on the document. It ignores an Escape that something else already
// handled (defaultPrevented), and marks its own Escape as handled, like the popover primitive.
//
// Text is written with textContent, value, label and attributes only; never innerHTML. Every
// string comes from the Copy_Table (`labels`), from copy.ts helpers, or from the port's channel
// name (itself from the Copy_Table). The percent readouts use percentValueText from copy.ts.

import type { CritterType } from '../core/model/index.js';
import {
  COPY,
  critterControlLabel,
  instrumentLabel,
  octaveLabel,
  percentValueText,
} from './copy.js';
import type { CopyTable } from './copy.js';
import { MOTION, NOTE_COLORS } from './designTokens.js';
import { icon } from './icons.js';
import { isEscapeKey } from './popover.js';
import type {
  InstrumentGroup,
  InstrumentKind,
  InstrumentOption,
  MixerChannel,
  MixerPort,
} from './ports.js';

// ---------------------------------------------------------------------------------------------
// Pure helpers
// ---------------------------------------------------------------------------------------------

/** An option-group heading key in COPY.instruments.groups. */
export type InstrumentGroupKey = keyof CopyTable['instruments']['groups'];

/** The owner's categories mapped to the select's option groups: percussion and effects merge. */
const GROUP_KEYS = {
  synth: 'synth',
  bass: 'bass',
  lead: 'lead',
  arpeggio: 'arpeggio',
  harmony: 'harmony',
  percussion: 'kit',
  effects: 'kit',
} as const satisfies Record<InstrumentGroup, InstrumentGroupKey>;

/** Display order of the instrument option groups. */
export const INSTRUMENT_GROUP_ORDER = Object.freeze([
  'synth',
  'bass',
  'lead',
  'arpeggio',
  'harmony',
  'kit',
] as const satisfies ReadonlyArray<InstrumentGroupKey>);

/** One <optgroup> of the instrument select. */
export interface InstrumentGroupView {
  readonly key: InstrumentGroupKey;
  readonly options: ReadonlyArray<InstrumentOption>;
}

/**
 * Sort instruments into the select's option groups, in INSTRUMENT_GROUP_ORDER, with percussion and
 * effects merged into the one kit group. Options keep their input order inside a group; empty
 * groups are left out. An option whose group is not an InstrumentGroup is dropped.
 */
export function groupInstruments(
  list: ReadonlyArray<InstrumentOption>,
): ReadonlyArray<InstrumentGroupView> {
  const buckets = new Map<InstrumentGroupKey, InstrumentOption[]>();
  for (const option of list) {
    const key: InstrumentGroupKey | undefined = GROUP_KEYS[option.group];
    if (key === undefined) continue;
    const bucket = buckets.get(key);
    if (bucket) bucket.push(option);
    else buckets.set(key, [option]);
  }
  return INSTRUMENT_GROUP_ORDER.flatMap((key) => {
    const options = buckets.get(key);
    return options ? [{ key, options }] : [];
  });
}

/** A 0..1 level (or reverb send) as a whole percent in 0..100 for the range. NaN counts as 0. */
export function levelPercent(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(Math.min(1, Math.max(0, value)) * 100);
}

/** A range position (0..100) back to a 0..1 level. NaN counts as 0. */
export function levelFromPercent(percent: number): number {
  if (!Number.isFinite(percent)) return 0;
  return Math.min(100, Math.max(0, percent)) / 100;
}

/** Lowest and highest octave shift, as in ports.ts (MixerChannelSettings.octave). */
export const OCTAVE_MIN = -2;
export const OCTAVE_MAX = 2;

/** One <option> of the octave select. */
export interface OctaveOption {
  /** The option value, e.g. "-1". */
  readonly value: string;
  /** The shown label from copy.ts, e.g. "−1" with a true minus sign. */
  readonly label: string;
}

const OCTAVE_OPTIONS: ReadonlyArray<OctaveOption> = Object.freeze(
  Array.from({ length: OCTAVE_MAX - OCTAVE_MIN + 1 }, (_, index) => {
    const shift = OCTAVE_MIN + index;
    return Object.freeze({ value: String(shift), label: octaveLabel(shift) });
  }),
);

/** The octave select's options, lowest first: −2, −1, 0, +1, +2. */
export function octaveOptions(): ReadonlyArray<OctaveOption> {
  return OCTAVE_OPTIONS;
}

/** The octave select value for a channel's octave: rounded and clamped to the options. */
export function octaveValue(octave: number): string {
  const shift = Number.isFinite(octave) ? Math.round(octave) : 0;
  // `+ 0` turns -0 into 0, so the value is "0" and never "-0".
  return String(Math.min(OCTAVE_MAX, Math.max(OCTAVE_MIN, shift)) + 0);
}

/** How a row reads: heard, muted, on solo, or silenced because another channel is on solo. */
export type ChannelState = 'ready' | 'muted' | 'solo' | 'suppressed';

/** A row's state from its own mute and solo and whether any channel is on solo. Mute wins. */
export function channelState(muted: boolean, solo: boolean, anySolo: boolean): ChannelState {
  if (muted) return 'muted';
  if (solo) return 'solo';
  return anySolo ? 'suppressed' : 'ready';
}

const NOTE_COLOR_SET: ReadonlySet<string> = new Set<string>(NOTE_COLORS);

/**
 * The glyph tint for a port noteColor: the lower-case hex when it is one of the eight Note_Colors,
 * else null (no tint is written, so the stylesheet's default applies).
 */
export function noteTint(color: string): string | null {
  const hex = color.trim().toLowerCase();
  return NOTE_COLOR_SET.has(hex) ? hex : null;
}

// ---------------------------------------------------------------------------------------------
// DOM shell
// ---------------------------------------------------------------------------------------------

/** How long a glyph stays lit after pulse(), in ms. */
export const PULSE_MS = MOTION.base;

export interface MixerPanelHandle {
  /** The dock's Mixer toggle: aria-expanded and aria-controls are managed here. */
  readonly toggleButton: HTMLButtonElement;
  /** The panel region. The caller mounts it, and the toggle, where the HUD needs them. */
  readonly element: HTMLElement;
  isExpanded(): boolean;
  /** Expand or collapse; updates the toggle's aria-expanded. No-op when already in that state. */
  setExpanded(expanded: boolean): void;
  /** Re-read every row from the port. */
  refresh(): void;
  /** Light the channel's glyph briefly (opacity/transform in CSS). Cheap; call it on every note. */
  pulse(id: MixerChannel['id']): void;
  /** Clear the pulse timers, remove every listener, and remove the panel and the toggle. Idempotent. */
  dispose(): void;
}

/** The DOM of one Channel_Row and the last values read for it. */
interface RowView {
  readonly channel: MixerChannel;
  readonly row: HTMLLIElement;
  readonly glyph: HTMLSpanElement;
  readonly instrument: HTMLSelectElement;
  readonly level: HTMLInputElement;
  readonly levelValue: HTMLSpanElement;
  readonly mute: HTMLButtonElement;
  readonly solo: HTMLButtonElement;
  readonly more: HTMLButtonElement;
  readonly detail: HTMLDivElement;
  readonly octaveField: HTMLLabelElement;
  readonly octave: HTMLSelectElement;
  readonly reverb: HTMLInputElement;
  readonly reverbValue: HTMLSpanElement;
  muted: boolean;
  soloOn: boolean;
  state: ChannelState;
  /** Pending pulse timeout id; 0 when the glyph is not lit. */
  pulseTimer: number;
}

const ID_PREFIX = 'tp-mix-';

let idCounter = 0;

/** An id prefix unused in the document, for the panel and its disclosures. */
function nextIdBase(): string {
  let base: string;
  do {
    idCounter += 1;
    base = `${ID_PREFIX}${idCounter}`;
  } while (document.getElementById(base) !== null);
  return base;
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  return node;
}

function makeButton(className: string): HTMLButtonElement {
  const node = el('button', className);
  node.type = 'button';
  return node;
}

function makeRange(className: string): HTMLInputElement {
  const node = el('input', className);
  node.type = 'range';
  node.min = '0';
  node.max = '100';
  node.step = '1';
  return node;
}

function text(className: string, value: string): HTMLSpanElement {
  const node = el('span', className);
  node.textContent = value;
  return node;
}

function writeValue(control: HTMLInputElement | HTMLSelectElement, value: string): void {
  if (control.value !== value) control.value = value;
}

function writeAttribute(node: Element, name: string, value: string): void {
  if (node.getAttribute(name) !== value) node.setAttribute(name, value);
}

/** Set a 0..100 range and its visible and spoken percent. */
function writePercent(input: HTMLInputElement, readout: HTMLElement, percent: number): void {
  writeValue(input, String(percent));
  const shown = percentValueText(percent);
  if (readout.textContent !== shown) readout.textContent = shown;
  writeAttribute(input, 'aria-valuetext', shown);
}

/**
 * Build the mixer panel and its toggle, collapsed, with every row read from `port`. Nothing is
 * mounted: place `toggleButton` in the dock and `element` in the HUD.
 */
export function createMixerPanel(port: MixerPort, labels: CopyTable = COPY): MixerPanelHandle {
  const copy = labels.mixer;
  const idBase = nextIdBase();
  const listeners = new AbortController();
  const { signal } = listeners;

  const instruments = port.instruments();
  const groups = groupInstruments(instruments);
  const kindById = new Map<string, InstrumentKind>(instruments.map((i) => [i.id, i.kind]));

  let expanded = false;
  let disposed = false;

  // Panel and header.
  const panel = el('section', 'tp-mix-panel');
  panel.id = idBase;
  panel.hidden = true;

  const header = el('div', 'tp-mix-header');
  const title = el('h2', 'tp-mix-title');
  title.id = `${idBase}-title`;
  title.textContent = copy.title;
  panel.setAttribute('aria-labelledby', title.id);

  const closeButton = makeButton('tp-mix-close');
  closeButton.setAttribute('aria-label', copy.close);
  closeButton.append(icon('close', { size: 16 }));
  header.append(title, closeButton);

  const list = el('ul', 'tp-mix-rows');
  panel.append(header, list);

  // Toggle.
  const toggleButton = makeButton('tp-mix-toggle');
  toggleButton.title = copy.tip;
  toggleButton.setAttribute('aria-expanded', 'false');
  toggleButton.setAttribute('aria-controls', panel.id);
  toggleButton.append(
    icon('mixer', { size: 20, className: 'tp-mix-toggle-icon' }),
    text('tp-mix-toggle-label', copy.label),
  );

  // Rows.
  const rows: RowView[] = [];
  const rowsById = new Map<CritterType, RowView>();

  function readRow(view: RowView): void {
    const settings = port.getChannel(view.channel.id);
    writeValue(view.instrument, settings.presetId);
    writePercent(view.level, view.levelValue, levelPercent(settings.volume));
    writeAttribute(view.mute, 'aria-pressed', String(settings.muted));
    writeAttribute(view.solo, 'aria-pressed', String(settings.solo));

    // A kit plays one sample per rune and ignores the octave.
    const kit = kindById.get(settings.presetId) === 'kit';
    if (view.octave.disabled !== kit) view.octave.disabled = kit;
    const octaveTip = kit ? copy.kitOctaveTip : copy.octaveTip;
    if (view.octaveField.title !== octaveTip) {
      view.octaveField.title = octaveTip;
      view.octave.title = octaveTip;
    }
    writeValue(view.octave, octaveValue(settings.octave));
    writePercent(view.reverb, view.reverbValue, levelPercent(settings.reverbSend));

    view.muted = settings.muted;
    view.soloOn = settings.solo;
  }

  /** Recompute every row's data-state from the values last read; no port calls. */
  function applyStates(): void {
    const anySolo = rows.some((view) => view.soloOn);
    for (const view of rows) {
      view.state = channelState(view.muted, view.soloOn, anySolo);
      if (view.row.dataset.state !== view.state) view.row.dataset.state = view.state;
    }
  }

  function syncRow(view: RowView): void {
    readRow(view);
    applyStates();
  }

  function refresh(): void {
    if (disposed) return;
    for (const view of rows) readRow(view);
    applyStates();
  }

  function buildRow(channel: MixerChannel): RowView {
    const { id, name } = channel;

    const row = el('li', 'tp-mix-row');
    row.dataset.channel = id;
    row.dataset.state = 'ready';
    const tint = noteTint(channel.noteColor);
    if (tint !== null) row.style.setProperty('--tp-note', tint);

    // First line: glyph, name, instrument, level, mute, solo, disclosure.
    const line = el('div', 'tp-mix-line');

    const glyph = el('span', 'tp-mix-glyph');
    glyph.append(icon(id, { size: 20, className: 'tp-mix-glyph-icon' }));

    const instrument = el('select', 'tp-mix-instrument');
    instrument.setAttribute('aria-label', critterControlLabel(name, copy.instrument));
    instrument.title = copy.instrumentTip;
    for (const group of groups) {
      const optgroup = document.createElement('optgroup');
      optgroup.label = labels.instruments.groups[group.key];
      for (const option of group.options) {
        const item = document.createElement('option');
        item.value = option.id;
        item.textContent = instrumentLabel(option.id, option.label);
        optgroup.append(item);
      }
      instrument.append(optgroup);
    }

    const levelWrap = el('span', 'tp-mix-level');
    const level = makeRange('tp-mix-range');
    level.setAttribute('aria-label', critterControlLabel(name, copy.level));
    level.title = copy.levelTip;
    const levelValue = el('span', 'tp-mix-value');
    levelValue.setAttribute('aria-hidden', 'true');
    levelWrap.append(level, levelValue);

    const mute = makeButton('tp-mix-flag tp-mix-mute');
    mute.textContent = copy.muteShort;
    mute.title = copy.muteTip;
    mute.setAttribute('aria-label', critterControlLabel(name, copy.mute));
    mute.setAttribute('aria-pressed', 'false');

    const solo = makeButton('tp-mix-flag tp-mix-solo');
    solo.textContent = copy.soloShort;
    solo.title = copy.soloTip;
    solo.setAttribute('aria-label', critterControlLabel(name, copy.solo));
    solo.setAttribute('aria-pressed', 'false');

    const detailId = `${idBase}-${id}-more`;
    const more = makeButton('tp-mix-more');
    more.title = copy.moreTip;
    more.setAttribute('aria-label', critterControlLabel(name, copy.more));
    more.setAttribute('aria-expanded', 'false');
    more.setAttribute('aria-controls', detailId);
    more.append(icon('chevron', { size: 16, className: 'tp-mix-chevron' }));

    line.append(glyph, text('tp-mix-name', name), instrument, levelWrap, mute, solo, more);

    // Second line, behind the disclosure: octave, reverb, audition.
    const detail = el('div', 'tp-mix-detail');
    detail.id = detailId;
    detail.hidden = true;

    const octaveField = el('label', 'tp-mix-field tp-mix-octave-field');
    const octave = el('select', 'tp-mix-octave');
    octave.setAttribute('aria-label', critterControlLabel(name, copy.octave));
    for (const option of octaveOptions()) {
      const item = document.createElement('option');
      item.value = option.value;
      item.textContent = option.label;
      octave.append(item);
    }
    octaveField.append(text('tp-mix-field-label', copy.octave), octave);

    const reverbField = el('label', 'tp-mix-field tp-mix-reverb-field');
    const reverb = makeRange('tp-mix-range tp-mix-reverb');
    reverb.setAttribute('aria-label', critterControlLabel(name, copy.reverb));
    reverb.title = copy.reverbTip;
    const reverbValue = el('span', 'tp-mix-value');
    reverbValue.setAttribute('aria-hidden', 'true');
    reverbField.append(text('tp-mix-field-label', copy.reverb), reverb, reverbValue);

    const audition = makeButton('tp-mix-audition');
    audition.title = copy.auditionTip;
    audition.setAttribute('aria-label', critterControlLabel(name, copy.audition));
    audition.append(
      icon('play', { size: 14, className: 'tp-mix-audition-icon' }),
      text('tp-mix-audition-label', copy.audition),
    );

    detail.append(octaveField, reverbField, audition);
    row.append(line, detail);

    const view: RowView = {
      channel,
      row,
      glyph,
      instrument,
      level,
      levelValue,
      mute,
      solo,
      more,
      detail,
      octaveField,
      octave,
      reverb,
      reverbValue,
      muted: false,
      soloOn: false,
      state: 'ready',
      pulseTimer: 0,
    };

    instrument.addEventListener(
      'change',
      () => {
        port.setInstrument(id, instrument.value);
        syncRow(view);
      },
      { signal },
    );
    level.addEventListener(
      'input',
      () => {
        port.setLevel(id, levelFromPercent(level.valueAsNumber));
        syncRow(view);
      },
      { signal },
    );
    mute.addEventListener(
      'click',
      () => {
        port.setMuted(id, !port.getChannel(id).muted);
        syncRow(view);
      },
      { signal },
    );
    solo.addEventListener(
      'click',
      () => {
        port.setSolo(id, !port.getChannel(id).solo);
        refresh();
      },
      { signal },
    );
    more.addEventListener(
      'click',
      () => {
        const open = more.getAttribute('aria-expanded') !== 'true';
        more.setAttribute('aria-expanded', String(open));
        detail.hidden = !open;
      },
      { signal },
    );
    octave.addEventListener(
      'change',
      () => {
        port.setOctave(id, Number(octave.value));
        syncRow(view);
      },
      { signal },
    );
    reverb.addEventListener(
      'input',
      () => {
        port.setReverb(id, levelFromPercent(reverb.valueAsNumber));
        syncRow(view);
      },
      { signal },
    );
    audition.addEventListener('click', () => port.audition(id), { signal });

    return view;
  }

  for (const channel of port.channels()) {
    const view = buildRow(channel);
    rows.push(view);
    rowsById.set(channel.id, view);
    list.append(view.row);
  }

  // Expand and collapse.
  function setExpanded(next: boolean): void {
    if (disposed || next === expanded) return;
    expanded = next;
    toggleButton.setAttribute('aria-expanded', String(next));
    if (next) {
      refresh();
      panel.hidden = false;
      (rows[0]?.instrument ?? closeButton).focus({ preventScroll: true });
      return;
    }
    // Move focus out before hiding, so it is never dropped on <body>.
    if (panel.contains(document.activeElement)) toggleButton.focus({ preventScroll: true });
    panel.hidden = true;
  }

  function onKeyDown(event: KeyboardEvent): void {
    if (!expanded || !isEscapeKey(event)) return;
    event.preventDefault();
    setExpanded(false);
  }

  toggleButton.addEventListener('click', () => setExpanded(!expanded), { signal });
  closeButton.addEventListener('click', () => setExpanded(false), { signal });
  panel.addEventListener('keydown', onKeyDown, { signal });
  toggleButton.addEventListener('keydown', onKeyDown, { signal });

  function pulse(id: MixerChannel['id']): void {
    if (disposed || !expanded) return;
    const view = rowsById.get(id);
    if (view === undefined || view.state === 'muted' || view.state === 'suppressed') return;
    if (view.pulseTimer !== 0) window.clearTimeout(view.pulseTimer);
    else view.glyph.setAttribute('data-pulse', '');
    view.pulseTimer = window.setTimeout(() => {
      view.pulseTimer = 0;
      view.glyph.removeAttribute('data-pulse');
    }, PULSE_MS);
  }

  function dispose(): void {
    if (disposed) return;
    disposed = true;
    for (const view of rows) {
      if (view.pulseTimer !== 0) window.clearTimeout(view.pulseTimer);
      view.pulseTimer = 0;
    }
    listeners.abort();
    panel.remove();
    toggleButton.remove();
  }

  refresh();

  return {
    toggleButton,
    element: panel,
    isExpanded: () => expanded,
    setExpanded,
    refresh,
    pulse,
    dispose,
  };
}
