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

export const CHANNELS: ReadonlyArray<ChannelMeta> = [
  { type: 'ghost', title: 'Ghost', accent: '#b4c9e4' },
  { type: 'pumpkin', title: 'Pumpkin', accent: '#e8aa70' },
  { type: 'bat', title: 'Bat', accent: '#8bc7bb' },
  { type: 'spider', title: 'Spider', accent: '#d49bac' },
];

const CATEGORY_GROUPS: ReadonlyArray<{
  readonly label: string;
  readonly categories: ReadonlyArray<InstrumentPreset['category']>;
}> = [
  { label: 'Synths', categories: ['synth'] },
  { label: 'Bass (Sampled)', categories: ['bass'] },
  { label: 'Lead (Sampled)', categories: ['lead'] },
  { label: 'Arpeggio (Sampled)', categories: ['arpeggio'] },
  { label: 'Harmony (Sampled)', categories: ['harmony'] },
  { label: 'Drum & effect kits', categories: ['percussion', 'effects'] },
];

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
  selectedChannel(): CritterType;
  refresh(): void;
  pulseChannel(type: CritterType): void;
}

interface ChannelControls {
  readonly stone: HTMLElement;
  readonly signal: HTMLElement;
  readonly status: HTMLElement;
  readonly select: HTMLSelectElement;
  readonly muteBtn: HTMLButtonElement;
  readonly soloBtn: HTMLButtonElement;
  readonly octaveSelect: HTMLSelectElement;
  readonly volume: RangeControl;
  readonly reverb: RangeControl;
}

interface RangeControl {
  readonly element: HTMLLabelElement;
  setValue(value: number): void;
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
  titleText: string,
  onInput: (normalized: number) => void,
  vertical = false,
): RangeControl {
  const element = document.createElement('label');
  element.className = 'tp-ch-slider';
  const label = document.createElement('span');
  label.textContent = labelText;
  const value = document.createElement('span');
  value.className = 'tp-ch-value';
  value.setAttribute('aria-hidden', 'true');
  const input = document.createElement('input');
  input.type = 'range';
  input.min = '0';
  input.max = '100';
  input.setAttribute('aria-label', ariaLabel);
  input.title = titleText;
  if (vertical) {
    element.classList.add('tp-ch-fader');
    input.setAttribute('aria-orientation', 'vertical');
    // Older Firefox only draws a vertical range with the non-standard `orient` attribute.
    input.setAttribute('orient', 'vertical');
  }
  const updateReadout = (): void => {
    value.textContent = `${input.value}%`;
    input.setAttribute('aria-valuetext', value.textContent);
  };
  input.addEventListener('input', () => {
    onInput(Number(input.value) / 100);
    updateReadout();
  });
  element.append(label, input, value);
  return {
    element,
    setValue(normalized) {
      input.value = String(Math.round(normalized * 100));
      updateReadout();
    },
  };
}

function channelTitle(type: CritterType): string {
  return CHANNELS.find((c) => c.type === type)?.title ?? type;
}

function octaveTitle(type: CritterType): string {
  return `Play the ${channelTitle(type)} higher or lower`;
}

export function createDawMixer(options: DawMixerOptions): DawMixerHandle {
  const container = document.createElement('section');
  container.id = 'tp-mixer';
  container.className = 'tp-mixer';
  container.setAttribute('aria-label', 'Instrument mixer');

  // Phones: one tombstone per view in a horizontal rail, with a picker above it to jump between
  // channels. The picker only scrolls the rail; it never reads or writes channel settings.
  const picker = document.createElement('div');
  picker.className = 'tp-ch-picker';
  picker.setAttribute('role', 'group');
  picker.setAttribute('aria-label', 'Channels');

  const rail = document.createElement('div');
  rail.id = 'tp-ch-rail';
  rail.className = 'tp-ch-rail';

  container.append(picker, rail);

  const refs = new Map<CritterType, ChannelControls>();
  const reducedMotion =
    typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-reduced-motion: reduce)')
      : null;

  const syncChannelUI = (type: CritterType, ch: ChannelSettings, anySolo: boolean): void => {
    const r = refs.get(type);
    if (!r) return;
    const preset = getInstrumentPreset(ch.presetId);
    const isKit = preset?.kind === 'kit';
    r.select.value = ch.presetId;
    r.muteBtn.setAttribute('aria-pressed', String(ch.muted));
    r.soloBtn.setAttribute('aria-pressed', String(ch.solo));
    const state = ch.muted ? 'muted' : ch.solo ? 'solo' : anySolo ? 'suppressed' : 'ready';
    r.stone.dataset.state = state;
    const status = {
      muted: 'Muted',
      solo: 'Solo',
      suppressed: 'Other channel soloed',
      ready: '',
    }[state];
    if (r.status.textContent !== status) r.status.textContent = status;
    r.octaveSelect.disabled = isKit;
    r.octaveSelect.value = isKit ? '' : String(ch.octave);
    r.octaveSelect.title = isKit
      ? 'Drum and effect kits play one sound per note symbol, so octave does not apply'
      : octaveTitle(type);
    r.volume.setValue(ch.volume);
    r.reverb.setValue(ch.reverbSend);
  };

  const refresh = (): void => {
    const all = getAllChannelSettings();
    const anySolo = CHANNELS.some(({ type }) => all[type].solo);
    for (const { type } of CHANNELS) {
      syncChannelUI(type, all[type], anySolo);
    }
  };

  for (const meta of CHANNELS) {
    const strip = document.createElement('article');
    strip.className = 'tp-ch-strip tomb';
    strip.dataset.type = meta.type;
    strip.style.setProperty('--tp-ch-accent', meta.accent);
    strip.setAttribute('aria-labelledby', `tp-ch-${meta.type}`);

    const head = document.createElement('div');
    head.className = 'tp-ch-head';

    const title = document.createElement('button');
    title.type = 'button';
    title.className = 'tp-ch-title tomb-title';
    title.id = `tp-ch-${meta.type}`;
    title.textContent = meta.title;
    title.title = `Show a ${meta.title} on the altar`;
    title.addEventListener('click', () => options.onInspectChannel?.(meta.type));

    const titleHeading = document.createElement('h2');
    titleHeading.append(title);

    const signal = document.createElement('span');
    signal.className = 'tp-ch-signal';
    signal.setAttribute('aria-hidden', 'true');

    const status = document.createElement('span');
    status.className = 'tp-ch-status';
    status.setAttribute('aria-live', 'polite');

    const actions = document.createElement('div');
    actions.className = 'tp-ch-actions';

    const previewBtn = document.createElement('button');
    previewBtn.type = 'button';
    previewBtn.className = 'tp-ch-btn tp-ch-audition chip';
    previewBtn.textContent = 'Preview';
    previewBtn.title = `Play a sample of the ${meta.title} sound`;
    previewBtn.setAttribute('aria-label', `Preview ${meta.title} instrument`);
    previewBtn.addEventListener('click', () => {
      options.onAudition?.();
      void previewInstrument(meta.type, options.getScaleId(), 0);
    });

    const muteBtn = document.createElement('button');
    muteBtn.type = 'button';
    muteBtn.className = 'tp-ch-btn tp-ch-mute chip';
    muteBtn.textContent = 'Mute';
    muteBtn.title = `Silence the ${meta.title}`;
    muteBtn.setAttribute('aria-label', `Mute ${meta.title}`);
    muteBtn.addEventListener('click', () => {
      const current = getAllChannelSettings()[meta.type];
      setChannelMuted(meta.type, !current.muted);
      refresh();
    });

    const soloBtn = document.createElement('button');
    soloBtn.type = 'button';
    soloBtn.className = 'tp-ch-btn tp-ch-solo chip';
    soloBtn.textContent = 'Solo';
    soloBtn.title = `Hear only the ${meta.title}`;
    soloBtn.setAttribute('aria-label', `Solo ${meta.title}`);
    soloBtn.addEventListener('click', () => {
      const current = getAllChannelSettings()[meta.type];
      setChannelSolo(meta.type, !current.solo);
      refresh();
    });

    actions.append(muteBtn, soloBtn, previewBtn);
    head.append(signal, titleHeading, status);

    const body = document.createElement('div');
    body.className = 'tp-ch-body';
    const settings = document.createElement('div');
    settings.className = 'tp-ch-settings';

    const select = document.createElement('select');
    select.className = 'tp-ch-select well';
    select.setAttribute('aria-label', `${meta.title} instrument`);
    select.title = `Choose the sound the ${meta.title} plays`;
    populatePresetOptions(select);
    select.addEventListener('change', () => {
      setChannelPreset(meta.type, select.value);
      refresh();
      options.onChannelChange?.(meta.type);
    });
    const instrumentControl = document.createElement('label');
    instrumentControl.className = 'tp-ch-instrument';
    instrumentControl.append('Instrument', select);

    const octaveSelect = document.createElement('select');
    octaveSelect.className = 'tp-ch-oct';
    octaveSelect.setAttribute('aria-label', `${meta.title} octave`);
    octaveSelect.title = octaveTitle(meta.type);
    const kitOctave = document.createElement('option');
    kitOctave.value = '';
    kitOctave.textContent = '\u2014';
    kitOctave.disabled = true;
    kitOctave.hidden = true;
    octaveSelect.append(kitOctave);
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

    const octaveControl = document.createElement('label');
    octaveControl.className = 'tp-ch-octave';
    octaveControl.append('Octave', octaveSelect);

    const volume = makeRangeControl(
      'Level',
      `${meta.title} volume`,
      `How loud the ${meta.title} plays`,
      (v) => setChannelVolume(meta.type, v),
      true,
    );
    const reverb = makeRangeControl(
      'Reverb',
      `${meta.title} reverb`,
      `How much echo the ${meta.title} gets`,
      (v) => setChannelReverbSend(meta.type, v),
    );

    // Instrument well on top; one controls well holds level, octave and reverb.
    const controls = document.createElement('div');
    controls.className = 'tp-ch-controls well';
    settings.append(octaveControl, reverb.element);
    controls.append(volume.element, settings);
    body.append(instrumentControl, controls);
    strip.append(head, body, actions);
    rail.appendChild(strip);
    refs.set(meta.type, {
      stone: strip,
      signal,
      status,
      select,
      muteBtn,
      soloBtn,
      octaveSelect,
      volume,
      reverb,
    });
  }

  refresh();

  // Channel picker: built from the channel refs, in strip order (ghost, pumpkin, bat, spider).
  const strips: HTMLElement[] = [];
  const pickButtons: HTMLButtonElement[] = [];
  let currentIndex = -1;

  const setCurrent = (index: number): void => {
    if (index === currentIndex || index < 0 || index >= pickButtons.length) return;
    currentIndex = index;
    pickButtons.forEach((btn, i) => btn.setAttribute('aria-current', String(i === index)));
  };

  const scrollToStrip = (index: number): void => {
    const strip = strips[index];
    const first = strips[0];
    if (!strip || !first) return;
    try {
      // Scroll the rail itself, so the page and the HUD never jump; scroll-snap aligns the stone.
      rail.scrollTo({
        left: strip.offsetLeft - first.offsetLeft,
        behavior: reducedMotion?.matches ? 'auto' : 'smooth',
      });
    } catch {
      // A failed scroll leaves the rail where it is.
    }
  };

  for (const { type, title, accent } of CHANNELS) {
    const ref = refs.get(type);
    if (!ref) continue;
    const index = strips.length;
    strips.push(ref.stone);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'tp-ch-pick';
    btn.dataset.channel = type;
    btn.style.setProperty('--tp-ch-accent', accent);
    btn.textContent = title;
    btn.title = `Show the ${title} channel`;
    btn.setAttribute('aria-label', `Show the ${title} channel`);
    btn.setAttribute('aria-controls', rail.id);
    btn.addEventListener('click', () => {
      setCurrent(index);
      scrollToStrip(index);
    });
    pickButtons.push(btn);
    picker.appendChild(btn);
  }
  setCurrent(0);

  // Most visible tombstone: IntersectionObserver on the rail, with a scrollLeft / column-width
  // fallback for browsers without the observer or that report it coarsely.
  const indexFromScroll = (): number => {
    const first = strips[0];
    const second = strips[1];
    if (!first || !second) return 0;
    const column = second.offsetLeft - first.offsetLeft;
    if (column <= 0) return 0;
    return Math.min(strips.length - 1, Math.max(0, Math.round(rail.scrollLeft / column)));
  };

  let scrollFrame = 0;
  const onRailScroll = (): void => {
    if (scrollFrame) return;
    scrollFrame = requestAnimationFrame(() => {
      scrollFrame = 0;
      setCurrent(indexFromScroll());
    });
  };

  if (typeof IntersectionObserver === 'function') {
    const ratios = new Map<Element, number>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) ratios.set(entry.target, entry.intersectionRatio);
        let best = -1;
        let bestRatio = 0;
        strips.forEach((strip, i) => {
          const ratio = ratios.get(strip) ?? 0;
          if (ratio > bestRatio) {
            best = i;
            bestRatio = ratio;
          }
        });
        // All stones out of view (mixer hidden): keep the last current channel.
        if (best >= 0 && bestRatio >= 0.6) setCurrent(best);
      },
      { root: rail, threshold: [0, 0.6, 1] },
    );
    for (const strip of strips) observer.observe(strip);
    // Settle on the final position after a scroll, in case the observer fired coarsely.
    rail.addEventListener('scrollend', () => setCurrent(indexFromScroll()), { passive: true });
  } else {
    rail.addEventListener('scroll', onRailScroll, { passive: true });
  }

  return {
    element: container,
    setVisible(visible) {
      container.hidden = !visible;
    },
    isVisible() {
      return !container.hidden;
    },
    selectedChannel: () => CHANNELS[currentIndex].type,
    refresh,
    pulseChannel(type) {
      const channel = refs.get(type);
      if (!channel || container.hidden || reducedMotion?.matches) return;
      if (channel.stone.dataset.state === 'muted' || channel.stone.dataset.state === 'suppressed')
        return;
      for (const animation of channel.signal.getAnimations()) animation.cancel();
      const flash = channel.signal.animate([{ opacity: 1, scale: '1.4' }, { scale: '1' }], {
        duration: 280,
        easing: 'ease-out',
      });
      // The card glows (CSS) for as long as the flash runs; a cancelled flash hands over to the next one.
      channel.stone.classList.add('playing');
      flash.onfinish = () => channel.stone.classList.remove('playing');
    },
  };
}
