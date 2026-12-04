/**
 * Control_Overlay for HUD_3D: semantic `button`, `input[type="range"]` and `select` elements placed
 * over the Mesh_Controls of the UI_Scene (Requirements 17.1, 1.10).
 *
 * - Each control is built from a descriptor and keyed by `channelControlId(type, control)`, for
 *   example `pumpkin:volume`, the same id the Tombstone_View uses for its mesh anchor.
 * - `position()` runs every frame before the draw. It projects each anchor with `projectAnchor`
 *   and hides the control when `isAnchorInFrustum` is false, so moves, scrolls and resizes of the
 *   Mixer_Panel reach the controls before the next frame (Requirements 17.2, 17.3).
 * - `sync()` reads the Audio_State through `source.snapshot()`; the overlay keeps no copy of the
 *   settings. It writes values, `aria-pressed` and disabled state with its reason in `title`
 *   (Requirements 17.10, 17.12, 18.8).
 * - Focus, blur, press and disabled changes go into `transient`, which `buildVisualState` reads so
 *   the meshes show the same state (Requirements 17.6, 17.7).
 * - Handlers only call `AudioActions`. They never touch Freecam, the World_Camera or the UI_Camera
 *   (Requirement 16.4).
 *
 * Every DOM call happens inside functions, so the module imports cleanly in Node.
 */

import {
  INSTRUMENT_PRESETS,
  type ChannelSettings,
  type InstrumentCategory,
} from '../../audio/presets.js';
import type { CritterType } from '../../core/model/index.js';
import type { AudioActions, SettingsSource } from './audioBinding.js';
import { PRESS_MS } from './buttonPress.js';
import { statusText } from './channelStatus.js';
import {
  OVERLAY_CONTROL_CLASS,
  OVERLAY_HOST_CLASS,
  OVERLAY_LABEL_CLASS,
  OVERLAY_RECT_VARS,
} from './overlayStyles.js';
import {
  isAnchorInFrustum,
  projectAnchor,
  type Anchor3,
  type OrthoParams,
  type Rect,
} from './overlayProject.js';
import { CHANNEL_ORDER, channelControlId, type HudTransient } from './visualState.js';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/**
 * A mesh anchor as the UI_Scene reports it: the control centre in world units, plus the optional
 * mesh extent (`w`, `h`, world units) so the hit area can cover the whole mesh, for example the
 * full fader slot.
 */
export interface OverlayAnchor extends Anchor3 {
  readonly w?: number;
  readonly h?: number;
}

/** Anchors keyed by control id (`pumpkin:volume`), as a Map or a plain record. */
export type AnchorSource = () =>
  ReadonlyMap<string, OverlayAnchor> | Readonly<Record<string, OverlayAnchor | undefined>>;

/**
 * The UI_Camera fields the projection needs. A `THREE.OrthographicCamera` fits as is: `zoom`
 * scales the frustum and `position` moves it, as in Three.js. The camera must not be rotated.
 */
export interface OverlayCamera extends OrthoParams {
  readonly zoom?: number;
  readonly position?: { readonly x: number; readonly y: number };
}

/**
 * The Layout_Area the overlay host covers. The host fills this area (`inset: 0`), so only the
 * area's size is used and control positions are relative to the host.
 */
export interface OverlayArea {
  fullRect(): Rect;
  /** When present and false, every control is hidden. */
  isOpen?(): boolean;
}

/** Transient state written by the overlay. Structurally a `HudTransient`, plus disabled ids. */
export interface OverlayTransient extends HudTransient {
  /** Control ids that are disabled right now (value true); enabled ids are absent. */
  readonly disabled: Readonly<Record<string, boolean>>;
}

interface ControlBase {
  readonly channel: CritterType;
  /** Control name within the channel; the id is `channelControlId(channel, control)`. */
  readonly control: string;
  /** Extra class for this control, next to `OVERLAY_CONTROL_CLASS`. */
  readonly className: string;
  /** Accessible name from the channel title, for example `Pumpkin volume` (Requirement 17.9). */
  label(channelTitle: string): string;
  /** Tooltip while enabled. */
  title(channelTitle: string): string;
  /** Hit-area size in CSS px when the anchor carries no mesh extent. */
  readonly fallbackSize: { readonly w: number; readonly h: number };
  readonly caption?: string;
  /** Reason the control is disabled for these settings, or null when enabled (Requirement 17.12). */
  disabledReason?(settings: ChannelSettings): string | null;
}

/** `input[type="range"]`, 0..100 integer percent. */
export interface RangeDescriptor extends ControlBase {
  readonly kind: 'range';
  readonly vertical: boolean;
  /** Current value in [0, 1] from the Audio_State. */
  read(settings: ChannelSettings): number;
  write(actions: AudioActions, type: CritterType, value: number): void;
}

/** Latching `button` with `aria-pressed` (Mute, Solo). */
export interface ToggleDescriptor extends ControlBase {
  readonly kind: 'toggle';
  /** Button text drawn over the mesh. */
  readonly text: string;
  read(settings: ChannelSettings): boolean;
  write(actions: AudioActions, type: CritterType, next: boolean): void;
}

/** Native `select` (Instrument, Octave). */
export interface SelectDescriptor extends ControlBase {
  readonly kind: 'select';
  options(): readonly {
    readonly value: string;
    readonly label: string;
    readonly group?: string;
    readonly disabled?: boolean;
  }[];
  read(settings: ChannelSettings): string;
  write(actions: AudioActions, type: CritterType, value: string): void;
}

interface ActionDescriptor extends ControlBase {
  readonly kind: 'action';
  readonly text: string;
  run(actions: AudioActions, type: CritterType): void;
}

export type ControlDescriptor =
  RangeDescriptor | ToggleDescriptor | SelectDescriptor | ActionDescriptor;

export interface ControlOverlayOptions {
  /** Overlay host element inside the Mixer_Area reserve; gets `OVERLAY_HOST_CLASS`. */
  readonly host: HTMLElement;
  readonly area: OverlayArea;
  readonly camera: OverlayCamera;
  readonly actions: AudioActions;
  readonly source: Pick<SettingsSource, 'snapshot'>;
  /** Mesh anchors keyed by control id, read on every `position()`. */
  readonly anchors: AnchorSource;
  readonly controls: readonly ControlDescriptor[];
  /** Clock in ms for press times; must match the `nowMs` given to `buildVisualState`. */
  readonly now?: () => number;
}

export interface ControlOverlay {
  /** Read by `buildVisualState`; written only by the overlay. */
  readonly transient: OverlayTransient;
  /** Ids of every control, in build order. */
  readonly ids: readonly string[];
  /** The element for a control id. */
  element(id: string): HTMLElement | undefined;
  /** Project and show/hide every control. Call each frame before the draw. */
  position(): void;
  /** Re-read the Audio_State into every control. Call each frame (or after a refresh). */
  sync(): void;
  /** Remove every element and listener. Safe to call twice. */
  dispose(): void;
}

// ---------------------------------------------------------------------------
// Descriptors
// ---------------------------------------------------------------------------

/** Channel names, matching `CHANNELS` titles in `dawMixer.ts`. */
export const CHANNEL_TITLES: Readonly<Record<CritterType, string>> = {
  ghost: 'Ghost',
  pumpkin: 'Pumpkin',
  bat: 'Bat',
  spider: 'Spider',
};

function toPercent(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(100, Math.max(0, Math.round(value * 100)));
}

/** Vertical Level fader for one channel (labels as in `dawMixer.ts`). */
export function volumeControl(channel: CritterType): RangeDescriptor {
  return {
    kind: 'range',
    channel,
    control: 'volume',
    className: 'tp-h3-volume',
    caption: 'Level',
    vertical: true,
    label: (t) => `${t} volume`,
    title: (t) => `How loud the ${t} plays`,
    fallbackSize: { w: 44, h: 120 },
    read: (s) => s.volume,
    write: (actions, type, v) => actions.setVolume(type, v),
  };
}

/** Mute button for one channel (labels as in `dawMixer.ts`). */
export function muteControl(channel: CritterType): ToggleDescriptor {
  return {
    kind: 'toggle',
    channel,
    control: 'mute',
    className: 'tp-h3-mute',
    text: 'Mute',
    label: (t) => `Mute ${t}`,
    title: (t) => `Silence the ${t}`,
    fallbackSize: { w: 44, h: 44 },
    read: (s) => s.muted,
    write: (actions, type, next) => actions.setMuted(type, next),
  };
}

const PRESET_GROUPS: Record<InstrumentCategory, string> = {
  synth: 'Synths',
  bass: 'Bass (Sampled)',
  lead: 'Lead (Sampled)',
  arpeggio: 'Arpeggio (Sampled)',
  harmony: 'Harmony (Sampled)',
  percussion: 'Drum & effect kits',
  effects: 'Drum & effect kits',
};

const PRESET_OPTIONS = INSTRUMENT_PRESETS.map((preset) => ({
  label: preset.name,
  value: preset.id,
  group: PRESET_GROUPS[preset.category],
}));

const OCTAVE_OPTIONS = [
  { label: '—', value: '', disabled: true },
  ...[-2, -1, 0, 1, 2].map((n) => ({ label: n > 0 ? `+${n}` : String(n), value: String(n) })),
];

export function mixerControls(callbacks: {
  readonly isKit: (presetId: string) => boolean;
  readonly inspect: (type: CritterType) => void;
  readonly audition: ActionDescriptor['run'];
}): readonly ControlDescriptor[] {
  const fallbackSize = { w: 44, h: 44 };
  return CHANNEL_ORDER.flatMap((channel): ControlDescriptor[] => [
    {
      kind: 'action',
      channel,
      control: 'title',
      className: 'tp-h3-title',
      text: '',
      label: (t) => `Show a ${t} on the altar`,
      title: (t) => `Show a ${t} on the altar`,
      fallbackSize,
      run: (_, type) => callbacks.inspect(type),
    },
    volumeControl(channel),
    {
      kind: 'select',
      channel,
      control: 'instrument',
      className: 'tp-h3-instrument',
      caption: 'Instrument',
      label: (t) => `${t} instrument`,
      title: (t) => `Choose the sound the ${t} plays`,
      fallbackSize,
      options: () => PRESET_OPTIONS,
      read: (s) => s.presetId,
      write: (actions, type, v) => actions.setPreset(type, v),
    },
    {
      kind: 'select',
      channel,
      control: 'octave',
      className: 'tp-h3-octave',
      caption: 'Octave',
      label: (t) => `${t} octave`,
      title: (t) => `Play the ${t} higher or lower`,
      fallbackSize,
      disabledReason: (s) => (callbacks.isKit(s.presetId) ? 'Octave does not apply to kits' : null),
      options: () => OCTAVE_OPTIONS,
      read: (s) => (callbacks.isKit(s.presetId) ? '' : String(s.octave)),
      write: (actions, type, v) => actions.setOctave(type, Number(v)),
    },
    {
      kind: 'range',
      channel,
      control: 'reverb',
      className: 'tp-h3-reverb',
      vertical: false,
      caption: 'Reverb',
      label: (t) => `${t} reverb`,
      title: (t) => `How much reverb the ${t} gets`,
      fallbackSize,
      read: (s) => s.reverbSend,
      write: (actions, type, v) => actions.setReverbSend(type, v),
    },
    muteControl(channel),
    {
      kind: 'toggle',
      channel,
      control: 'solo',
      className: 'tp-h3-solo',
      text: 'Solo',
      label: (t) => `Solo ${t}`,
      title: (t) => `Hear only the ${t}`,
      fallbackSize,
      read: (s) => s.solo,
      write: (actions, type, next) => actions.setSolo(type, next),
    },
    {
      kind: 'action',
      channel,
      control: 'audition',
      className: 'tp-h3-audition',
      text: 'Audition',
      label: (t) => `Audition ${t} instrument`,
      title: (t) => `Play a sample of the ${t} sound`,
      fallbackSize,
      run: callbacks.audition,
    },
  ]);
}

// ---------------------------------------------------------------------------
// Projection helpers (pure)
// ---------------------------------------------------------------------------

/** Frustum after `zoom`, around the frustum centre (Three.js `updateProjectionMatrix`). */
function effectiveFrustum(camera: OverlayCamera): OrthoParams {
  const zoom =
    camera.zoom !== undefined && Number.isFinite(camera.zoom) && camera.zoom > 0 ? camera.zoom : 1;
  const cx = (camera.left + camera.right) / 2;
  const cy = (camera.top + camera.bottom) / 2;
  const hw = (camera.right - camera.left) / (2 * zoom);
  const hh = (camera.top - camera.bottom) / (2 * zoom);
  return { left: cx - hw, right: cx + hw, top: cy + hh, bottom: cy - hh };
}

function lookup(anchors: ReturnType<AnchorSource>, id: string): OverlayAnchor | undefined {
  if (anchors instanceof Map) return anchors.get(id);
  return (anchors as Readonly<Record<string, OverlayAnchor | undefined>>)[id];
}

function px(n: number): string {
  return `${Math.round(n * 100) / 100}px`;
}

// ---------------------------------------------------------------------------
// Overlay
// ---------------------------------------------------------------------------

interface Built {
  readonly id: string;
  readonly desc: ControlDescriptor;
  readonly el: HTMLButtonElement | HTMLInputElement | HTMLSelectElement;
  readonly readout: HTMLSpanElement | null;
  readonly value: HTMLSpanElement | null;
  /** Last written CSS vars and visibility, to skip redundant DOM writes. */
  vars: string;
  shown: boolean;
}

type Mutable<T> = { -readonly [K in keyof T]: T[K] };

/** Build the Control_Overlay inside `host`. */
export function createControlOverlay(options: ControlOverlayOptions): ControlOverlay {
  const { host, area, camera, actions, source, anchors, controls } = options;
  const now = options.now ?? (() => performance.now());

  const pressed: Record<string, number> = {};
  const disabled: Record<string, boolean> = {};
  const transient: Mutable<OverlayTransient> = {
    focused: null,
    pressed,
    pinAt: {},
    disabled,
  };

  const cleanups: (() => void)[] = [];
  const listen = <K extends keyof HTMLElementEventMap>(
    target: HTMLElement,
    type: K,
    fn: (event: HTMLElementEventMap[K]) => void,
  ): void => {
    target.addEventListener(type, fn);
    cleanups.push(() => target.removeEventListener(type, fn));
  };

  const addedHostClass = !host.classList.contains(OVERLAY_HOST_CLASS);
  if (addedHostClass) host.classList.add(OVERLAY_HOST_CLASS);

  const built: Built[] = [];
  const byId = new Map<string, Built>();
  /** Id of the range being dragged with a pointer, or null. */
  let dragging: string | null = null;
  let disposed = false;

  const settingsOf = (desc: ControlDescriptor): ChannelSettings => source.snapshot()[desc.channel];

  const setValueText = (input: HTMLInputElement): void => {
    input.setAttribute('aria-valuetext', `${input.value}%`);
  };

  /** Write one control from the Audio_State. `force` also writes the value of a busy control. */
  const syncOne = (b: Built, settings: ChannelSettings, anySolo: boolean, force = false): void => {
    const { desc, el } = b;
    const channelTitle = CHANNEL_TITLES[desc.channel];

    const reason = desc.disabledReason?.(settings) ?? null;
    const off = reason !== null;
    if (el.disabled !== off) el.disabled = off;
    let title = off ? reason : desc.title(channelTitle);
    if (off) disabled[b.id] = true;
    else delete disabled[b.id];

    const write = force || dragging !== b.id;
    switch (desc.kind) {
      case 'range': {
        const input = el as HTMLInputElement;
        const value = String(toPercent(desc.read(settings)));
        if (write && input.value !== value) {
          input.value = value;
          setValueText(input);
        }
        if (b.value && b.value.textContent !== `${input.value}%`) {
          b.value.textContent = `${input.value}%`;
        }
        break;
      }
      case 'toggle': {
        const active = desc.read(settings);
        const value = String(active);
        if (el.getAttribute('aria-pressed') !== value) el.setAttribute('aria-pressed', value);
        break;
      }
      case 'action': {
        const status = statusText(settings.muted, settings.solo, anySolo);
        if (b.value && b.value.textContent !== status) b.value.textContent = status;
        break;
      }
      case 'select': {
        const select = el as HTMLSelectElement;
        const value = desc.read(settings);
        if (write && select.value !== value) select.value = value;
        if (desc.control === 'instrument' && !off) {
          const preset = select.selectedOptions.item(0)?.label;
          if (preset) title = `${preset} · ${title}`;
        }
        break;
      }
    }
    if (el.title !== title) el.title = title;
  };

  const build = (desc: ControlDescriptor): Built => {
    const id = channelControlId(desc.channel, desc.control);
    const channelTitle = CHANNEL_TITLES[desc.channel];
    let el: Built['el'];
    let readout: HTMLSpanElement | null = null;
    let value: HTMLSpanElement | null = null;
    if (desc.caption || desc.control === 'title') {
      readout = document.createElement('span');
      readout.className = `${OVERLAY_LABEL_CLASS} ${desc.className}-label`;
      readout.hidden = true;
      if (desc.caption) {
        const caption = document.createElement('span');
        caption.textContent = desc.caption;
        readout.append(caption);
        readout.setAttribute('aria-hidden', 'true');
      }
      if (desc.kind === 'range' || desc.control === 'title') {
        value = document.createElement('span');
        readout.append(value);
      }
    }

    switch (desc.kind) {
      case 'range': {
        const input = document.createElement('input');
        input.type = 'range';
        input.min = '0';
        input.max = '100';
        input.step = '1';
        setValueText(input);
        if (desc.vertical) {
          input.setAttribute('aria-orientation', 'vertical');
          // Older Firefox only draws a vertical range with the non-standard `orient` attribute.
          input.setAttribute('orient', 'vertical');
        }
        listen(input, 'input', () => {
          desc.write(actions, desc.channel, Number(input.value) / 100);
          setValueText(input);
        });
        listen(input, 'pointerdown', () => {
          dragging = id;
        });
        el = input;
        break;
      }
      case 'toggle': {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = desc.text;
        listen(button, 'click', () => {
          pressed[id] = now();
          const next = !desc.read(settingsOf(desc));
          desc.write(actions, desc.channel, next);
          syncOne(b, settingsOf(desc), next, true);
        });
        el = button;
        break;
      }
      case 'select': {
        const select = document.createElement('select');
        const groups = new Map<string, HTMLOptGroupElement>();
        for (const opt of desc.options()) {
          const option = document.createElement('option');
          option.value = opt.value;
          option.textContent = opt.label;
          option.disabled = opt.disabled ?? false;
          option.hidden = option.disabled;
          if (!opt.group) {
            select.append(option);
            continue;
          }
          let group = groups.get(opt.group);
          if (!group) {
            group = document.createElement('optgroup');
            group.label = opt.group;
            groups.set(opt.group, group);
            select.append(group);
          }
          group.append(option);
        }
        listen(select, 'change', () => {
          desc.write(actions, desc.channel, select.value);
          syncOne(b, settingsOf(desc), false, true);
        });
        el = select;
        break;
      }
      case 'action': {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = desc.text;
        listen(button, 'click', () => {
          pressed[id] = now();
          desc.run(actions, desc.channel);
        });
        el = button;
        break;
      }
    }

    el.className = `${OVERLAY_CONTROL_CLASS} ${desc.className}`;
    el.dataset.controlId = id;
    el.setAttribute('aria-label', desc.label(channelTitle));
    el.title = desc.title(channelTitle);
    // Hidden until the first `position()` finds its anchor inside the frustum.
    el.hidden = true;
    el.tabIndex = -1;

    listen(el, 'focus', () => {
      transient.focused = id;
    });
    listen(el, 'blur', () => {
      if (transient.focused === id) transient.focused = null;
      if (dragging === id) dragging = null;
      if (desc.kind === 'range' || desc.kind === 'select') {
        syncOne(b, settingsOf(desc), false, true);
      }
    });

    const b: Built = { id, desc, el, readout, value, vars: '', shown: false };
    return b;
  };

  for (const desc of controls) {
    const b = build(desc);
    built.push(b);
    byId.set(b.id, b);
    host.append(b.el);
    if (b.readout) host.append(b.readout);
  }

  // A drag can end outside the input, so listen on the document.
  const doc = host.ownerDocument;
  const endDrag = (): void => {
    if (dragging === null) return;
    const b = byId.get(dragging);
    dragging = null;
    if (b) syncOne(b, settingsOf(b.desc), false);
  };
  doc.addEventListener('pointerup', endDrag);
  doc.addEventListener('pointercancel', endDrag);
  cleanups.push(() => {
    doc.removeEventListener('pointerup', endDrag);
    doc.removeEventListener('pointercancel', endDrag);
  });

  const show = (b: Built, visible: boolean): void => {
    if (b.shown === visible) return;
    b.shown = visible;
    b.el.hidden = !visible;
    if (b.readout) b.readout.hidden = !visible;
    // Hidden controls leave the tab order (Requirement 17.1: only controls on screen are reachable).
    if (visible) b.el.removeAttribute('tabindex');
    else b.el.tabIndex = -1;
  };

  const position = (): void => {
    if (disposed) return;
    const full = area.fullRect();
    const open = area.isOpen ? area.isOpen() : true;
    const local: Rect = { x: 0, y: 0, w: full.w, h: full.h };
    const frustum = effectiveFrustum(camera);
    const spanX = Math.abs(frustum.right - frustum.left);
    const spanY = Math.abs(frustum.top - frustum.bottom);
    const scaleX = spanX > 0 ? Math.max(0, local.w) / spanX : 0;
    const scaleY = spanY > 0 ? Math.max(0, local.h) / spanY : 0;
    const camX = camera.position?.x ?? 0;
    const camY = camera.position?.y ?? 0;
    const current = anchors();
    const areaOk =
      open && Number.isFinite(local.w) && Number.isFinite(local.h) && local.w > 0 && local.h > 0;

    for (const b of built) {
      const anchor = areaOk ? lookup(current, b.id) : undefined;
      const rel: Anchor3 | null = anchor
        ? { x: anchor.x - camX, y: anchor.y - camY, z: anchor.z }
        : null;
      if (rel === null || !isAnchorInFrustum(rel, frustum)) {
        show(b, false);
        continue;
      }
      const size = {
        w:
          anchor?.w !== undefined && Number.isFinite(anchor.w)
            ? anchor.w * scaleX
            : b.desc.fallbackSize.w,
        h:
          anchor?.h !== undefined && Number.isFinite(anchor.h)
            ? anchor.h * scaleY
            : b.desc.fallbackSize.h,
      };
      const r = projectAnchor(rel, local, frustum, size);
      const vars = `${px(r.x)}|${px(r.y)}|${px(r.w)}|${px(r.h)}`;
      if (vars !== b.vars) {
        b.vars = vars;
        for (const el of [b.el, b.readout]) {
          if (!el) continue;
          el.style.setProperty(OVERLAY_RECT_VARS.x, px(r.x));
          el.style.setProperty(OVERLAY_RECT_VARS.y, px(r.y));
          el.style.setProperty(OVERLAY_RECT_VARS.w, px(r.w));
          el.style.setProperty(OVERLAY_RECT_VARS.h, px(r.h));
        }
      }
      show(b, true);
    }
  };

  const sync = (): void => {
    if (disposed) return;
    // Drop presses whose motion is over so the record does not grow.
    const t = now();
    for (const id of Object.keys(pressed)) {
      const elapsed = t - (pressed[id] ?? Number.NaN);
      if (!Number.isFinite(elapsed) || elapsed >= PRESS_MS) delete pressed[id];
    }
    const settings = source.snapshot();
    const anySolo = CHANNEL_ORDER.some((channel) => settings[channel].solo);
    for (const b of built) syncOne(b, settings[b.desc.channel], anySolo);
  };

  sync();

  return {
    transient,
    ids: built.map((b) => b.id),
    element: (id) => byId.get(id)?.el,
    position,
    sync,
    dispose(): void {
      if (disposed) return;
      disposed = true;
      for (const cleanup of cleanups) cleanup();
      cleanups.length = 0;
      for (const b of built) {
        b.el.remove();
        b.readout?.remove();
      }
      built.length = 0;
      byId.clear();
      if (addedHostClass) host.classList.remove(OVERLAY_HOST_CLASS);
      transient.focused = null;
      dragging = null;
      for (const id of Object.keys(pressed)) delete pressed[id];
      for (const id of Object.keys(disabled)) delete disabled[id];
    },
  };
}
