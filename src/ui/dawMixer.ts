// 4-channel critter-based DAW Mixer & Instrument Rack for TombsPad.
// Maps each of the 4 critters (ghost, pumpkin, bat, spider) to a configurable channel
// with preset selector, audition trigger, Mute/Solo, octave offset, volume, and reverb send.

import type { CritterType, ScaleId } from '../core/model/index.js';
import {
  getAllChannelSettings,
  getInstrumentPreset,
  getInstrumentPresets,
  previewInstrument,
  setChannelMuted,
  setChannelOctave,
  setChannelPreset,
  setChannelReverbSend,
  setChannelSolo,
  setChannelVolume,
  type ChannelSettings,
  type InstrumentPreset,
} from '../audio/AudioEngine.js';

interface ChannelMeta {
  readonly type: CritterType;
  readonly title: string;
  readonly accent: string;
}

const CHANNELS: ReadonlyArray<ChannelMeta> = [
  { type: 'ghost', title: 'Ghost', accent: '#c0b8e0' },
  { type: 'pumpkin', title: 'Pumpkin', accent: '#ff6b00' },
  { type: 'bat', title: 'Bat', accent: '#00cfff' },
  { type: 'spider', title: 'Spider', accent: '#ff69b4' },
];

const CATEGORY_GROUPS: ReadonlyArray<{
  readonly label: string;
  readonly categories: ReadonlyArray<InstrumentPreset['category']>;
}> = [
  { label: 'Synth (Pure Web Audio)', categories: ['synth'] },
  { label: 'Bass (Sampled)', categories: ['bass'] },
  { label: 'Lead (Sampled)', categories: ['lead'] },
  { label: 'Arpeggio (Sampled)', categories: ['arpeggio'] },
  { label: 'Harmony (Sampled)', categories: ['harmony'] },
  { label: 'Drum & Foley Kits (8 Colors)', categories: ['percussion', 'effects'] },
];

const ENGINE_BADGES: Readonly<Record<InstrumentPreset['kind'], string>> = {
  synth: 'SYNTH',
  sample: 'SAMPLE',
  kit: '8-KIT',
};

export interface DawMixerOptions {
  readonly getScaleId: () => ScaleId;
  readonly onAudition?: () => void;
  readonly onChannelChange?: (type: CritterType) => void;
  readonly onInspectChannel?: (type: CritterType) => void;
}

export interface DawMixerHandle {
  readonly element: HTMLElement;
  setVisible(visible: boolean): void;
  isVisible(): boolean;
  refresh(): void;
}

interface ChannelRowRefs {
  readonly badge: HTMLElement;
  readonly select: HTMLSelectElement;
  readonly muteBtn: HTMLButtonElement;
  readonly soloBtn: HTMLButtonElement;
  readonly octaveSelect: HTMLSelectElement;
  readonly kitTag: HTMLElement;
  readonly volInput: HTMLInputElement;
  readonly revInput: HTMLInputElement;
}

function populatePresetOptions(select: HTMLSelectElement): void {
  const presets = getInstrumentPresets();
  for (const group of CATEGORY_GROUPS) {
    const items = presets.filter((p) => group.categories.includes(p.category));
    if (items.length === 0) continue;
    const optgroup = document.createElement('optgroup');
    optgroup.label = group.label;
    for (const preset of items) {
      const option = document.createElement('option');
      option.value = preset.id;
      option.textContent = preset.name;
      optgroup.appendChild(option);
    }
    select.appendChild(optgroup);
  }
}

function makeRangeControl(
  labelText: string,
  ariaLabel: string,
  initialValue: number,
  onInput: (normalized: number) => void,
): { readonly wrap: HTMLElement; readonly input: HTMLInputElement } {
  const wrap = document.createElement('label');
  wrap.className = 'tp-ch-slider';
  const span = document.createElement('span');
  span.textContent = labelText;
  const input = document.createElement('input');
  input.type = 'range';
  input.min = '0';
  input.max = '100';
  input.value = String(Math.round(initialValue * 100));
  input.setAttribute('aria-label', ariaLabel);
  input.addEventListener('input', () => onInput(Number(input.value) / 100));
  wrap.append(span, input);
  return { wrap, input };
}

export function createDawMixer(options: DawMixerOptions): DawMixerHandle {
  const container = document.createElement('div');
  container.className = 'tp-mixer';
  container.setAttribute('role', 'region');
  container.setAttribute('aria-label', 'DAW Instrument Mixer');

  const refs = new Map<CritterType, ChannelRowRefs>();

  const syncChannelUI = (type: CritterType, ch: ChannelSettings): void => {
    const r = refs.get(type);
    if (!r) return;
    const preset = getInstrumentPreset(ch.presetId);
    const isKit = preset?.kind === 'kit';
    r.select.value = ch.presetId;
    r.badge.textContent = preset ? ENGINE_BADGES[preset.kind] : 'SYNTH';
    r.badge.dataset.kind = preset?.kind ?? 'synth';
    r.muteBtn.setAttribute('aria-pressed', String(ch.muted));
    r.soloBtn.setAttribute('aria-pressed', String(ch.solo));
    r.octaveSelect.value = String(ch.octave);
    r.octaveSelect.hidden = isKit;
    r.kitTag.hidden = !isKit;
    r.volInput.value = String(Math.round(ch.volume * 100));
    r.revInput.value = String(Math.round(ch.reverbSend * 100));
  };

  const refresh = (): void => {
    const all = getAllChannelSettings();
    for (const { type } of CHANNELS) {
      syncChannelUI(type, all[type]);
    }
  };

  for (const meta of CHANNELS) {
    const card = document.createElement('div');
    card.className = 'tp-ch-card';
    card.style.setProperty('--tp-ch-accent', meta.accent);

    const head = document.createElement('div');
    head.className = 'tp-ch-head';

    const titleWrap = document.createElement('div');
    titleWrap.className = 'tp-ch-title-wrap';
    titleWrap.style.cursor = 'pointer';
    titleWrap.title = `Inspect ${meta.title} on the 3D altar`;
    titleWrap.addEventListener('click', () => options.onInspectChannel?.(meta.type));
    const dot = document.createElement('span');
    dot.className = 'tp-ch-dot';
    const title = document.createElement('span');
    title.className = 'tp-ch-title';
    title.textContent = meta.title;
    const badge = document.createElement('span');
    badge.className = 'tp-ch-badge';
    titleWrap.append(dot, title, badge);

    const actions = document.createElement('div');
    actions.className = 'tp-ch-actions';

    const previewBtn = document.createElement('button');
    previewBtn.type = 'button';
    previewBtn.className = 'tp-ch-btn';
    previewBtn.textContent = '\u266a';
    previewBtn.title = `Audition ${meta.title} instrument`;
    previewBtn.setAttribute('aria-label', `Audition ${meta.title} instrument`);
    previewBtn.addEventListener('click', () => {
      options.onAudition?.();
      void previewInstrument(meta.type, options.getScaleId(), 0);
    });

    const muteBtn = document.createElement('button');
    muteBtn.type = 'button';
    muteBtn.className = 'tp-ch-btn tp-ch-mute';
    muteBtn.textContent = 'M';
    muteBtn.title = `Mute ${meta.title}`;
    muteBtn.setAttribute('aria-label', `Mute ${meta.title}`);
    muteBtn.addEventListener('click', () => {
      const current = getAllChannelSettings()[meta.type];
      setChannelMuted(meta.type, !current.muted);
      refresh();
    });

    const soloBtn = document.createElement('button');
    soloBtn.type = 'button';
    soloBtn.className = 'tp-ch-btn tp-ch-solo';
    soloBtn.textContent = 'S';
    soloBtn.title = `Solo ${meta.title}`;
    soloBtn.setAttribute('aria-label', `Solo ${meta.title}`);
    soloBtn.addEventListener('click', () => {
      const current = getAllChannelSettings()[meta.type];
      setChannelSolo(meta.type, !current.solo);
      refresh();
    });

    actions.append(previewBtn, muteBtn, soloBtn);
    head.append(titleWrap, actions);

    const selectRow = document.createElement('div');
    selectRow.className = 'tp-ch-select-row';

    const select = document.createElement('select');
    select.className = 'tp-ch-select';
    select.setAttribute('aria-label', `${meta.title} instrument`);
    populatePresetOptions(select);
    select.addEventListener('change', () => {
      setChannelPreset(meta.type, select.value);
      refresh();
      options.onChannelChange?.(meta.type);
    });

    const octaveSelect = document.createElement('select');
    octaveSelect.className = 'tp-ch-oct';
    octaveSelect.title = `${meta.title} octave shift`;
    octaveSelect.setAttribute('aria-label', `${meta.title} octave`);
    for (const oct of [-2, -1, 0, 1, 2]) {
      const opt = document.createElement('option');
      opt.value = String(oct);
      opt.textContent = oct > 0 ? `+${oct}` : String(oct);
      octaveSelect.appendChild(opt);
    }
    octaveSelect.addEventListener('change', () => {
      setChannelOctave(meta.type, Number(octaveSelect.value));
      refresh();
    });

    const kitTag = document.createElement('span');
    kitTag.className = 'tp-ch-kittag';
    kitTag.textContent = '8-Color';
    kitTag.title = 'Each paint color triggers a different drum or foley sound';

    selectRow.append(select, octaveSelect, kitTag);

    const sliders = document.createElement('div');
    sliders.className = 'tp-ch-sliders';
    const init = getAllChannelSettings()[meta.type];
    const vol = makeRangeControl('Vol', `${meta.title} volume`, init.volume, (v) => {
      setChannelVolume(meta.type, v);
    });
    const rev = makeRangeControl('Rev', `${meta.title} reverb send`, init.reverbSend, (v) => {
      setChannelReverbSend(meta.type, v);
    });
    sliders.append(vol.wrap, rev.wrap);

    card.append(head, selectRow, sliders);
    container.appendChild(card);
    refs.set(meta.type, {
      badge,
      select,
      muteBtn,
      soloBtn,
      octaveSelect,
      kitTag,
      volInput: vol.input,
      revInput: rev.input,
    });
  }

  refresh();

  return {
    element: container,
    setVisible(visible) {
      container.hidden = !visible;
    },
    isVisible() {
      return !container.hidden;
    },
    refresh,
  };
}
