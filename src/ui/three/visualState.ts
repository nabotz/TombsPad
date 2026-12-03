/**
 * Per-frame visual state for the HUD_3D (pure: no DOM, no Three.js, no module-level state).
 *
 * `buildVisualState` turns one Audio_State snapshot (the value of `getAllChannelSettings()`)
 * plus the overlay's transient focus/press/pin record into a plain view model that
 * `UiSceneHandle.applyVisualState` draws. Every value is copied out as a primitive, so the
 * result never holds the snapshot or its channel objects and the meshes never become a source
 * of truth for settings (Requirements 18.2, 18.8). `visualStateEqual` compares two results by
 * structure so the scene can skip frames where nothing changed (Requirement 21.4).
 *
 * Channel rules mirror `syncChannelUI` in `src/ui/dawMixer.ts`:
 * - status comes from `statusText(muted, solo, anySolo)`, with `anySolo` true when any channel in
 *   the snapshot is solo (Requirements 18.4, 12.6-12.9);
 * - a kit preset disables Octave and shows no octave value (Requirement 18.6);
 * - the Pin stays at rest while the channel is muted or suppressed by another channel's Solo
 *   (Requirements 12.3, 12.4); otherwise it follows `pinLevel`.
 *
 * Control ids: a channel control is `${channel}:${control}` (see `channelControlId`), for
 * example `pumpkin:volume`. Any other id (for example `play`) is a global control.
 */

import type { ChannelSettings } from '../../audio/presets.js';
import type { CritterType } from '../../core/model/index.js';
import { statusText, type ChannelStatus } from './channelStatus.js';
import { pinLevel } from './pinPulse.js';
import { PRESS_MS, pressOffset, seatOffset } from './buttonPress.js';

/** Channel order of the mixer, matching `CHANNELS` in `dawMixer.ts`. */
export const CHANNEL_ORDER: readonly CritterType[] = ['ghost', 'pumpkin', 'bat', 'spider'];

/** Transient UI state the overlay writes and `buildVisualState` reads. */
export interface HudTransient {
  /** Focused control id, or null when no HUD control has focus. */
  readonly focused: string | null;
  /** Momentary presses: control id -> press start time in ms (same clock as `nowMs`). */
  readonly pressed: Readonly<Record<string, number>>;
  /** Last note trigger time per channel in ms (same clock as `nowMs`). */
  readonly pinAt: Readonly<Partial<Record<CritterType, number>>>;
}

/** One momentary press still in motion. */
export interface PressVisual {
  /** Control name within its channel, or the full id for a global control. */
  readonly control: string;
  /** Offset along z from `pressOffset`; 0 is rest. */
  readonly offset: number;
}

/** Everything one Tombstone_View draws for one frame. */
export interface ChannelVisual {
  readonly type: CritterType;
  readonly presetId: string;
  /** Fader Level in [0, 1] (the channel volume). */
  readonly level: number;
  readonly reverbSend: number;
  readonly muted: boolean;
  readonly solo: boolean;
  readonly status: ChannelStatus;
  /** Seat offsets from `seatOffset`: pressed in while active, 0 at rest. */
  readonly muteSeat: number;
  readonly soloSeat: number;
  /** Octave value, or null when the preset is a kit. */
  readonly octave: number | null;
  readonly octaveDisabled: boolean;
  /** Focused control name in this channel, or null. */
  readonly focused: string | null;
  /** Presses in motion on this channel, sorted by control name. */
  readonly presses: readonly PressVisual[];
  /** Pin lit level in [0, 1]; 0 is rest. */
  readonly pin: number;
}

/** Per-frame view model for the whole HUD_3D. */
export interface HudVisualState {
  readonly anySolo: boolean;
  /** One entry per channel, in `CHANNEL_ORDER`. */
  readonly channels: readonly ChannelVisual[];
  /** Focused global control id (not owned by a channel), or null. */
  readonly focused: string | null;
  /** Presses in motion on global controls, sorted by id. */
  readonly presses: readonly PressVisual[];
}

/** Id of a control that belongs to a channel, for example `pumpkin:volume`. */
export function channelControlId(type: CritterType, control: string): string {
  return `${type}:${control}`;
}

/** Split an id into its channel and control name; channel is null for a global control. */
function splitId(id: string): { channel: CritterType | null; control: string } {
  const sep = id.indexOf(':');
  if (sep > 0) {
    const head = id.slice(0, sep);
    const channel = CHANNEL_ORDER.find((t) => t === head);
    if (channel) return { channel, control: id.slice(sep + 1) };
  }
  return { channel: null, control: id };
}

/** Presses still in motion, grouped by channel (null = global), each group sorted by control. */
function collectPresses(
  pressed: Readonly<Record<string, number>>,
  nowMs: number,
  reducedMotion: boolean,
): Map<CritterType | null, PressVisual[]> {
  const groups = new Map<CritterType | null, PressVisual[]>();
  // Reduced motion: a momentary press jumps straight to its end state, which is rest.
  if (reducedMotion) return groups;
  for (const id of Object.keys(pressed).sort()) {
    const elapsed = nowMs - (pressed[id] ?? Number.NaN);
    if (!Number.isFinite(elapsed) || elapsed < 0 || elapsed >= PRESS_MS) continue;
    const { channel, control } = splitId(id);
    const list = groups.get(channel) ?? [];
    list.push({ control, offset: pressOffset(elapsed, false) });
    groups.set(channel, list);
  }
  // Ids are visited in sorted order and share their channel prefix, so each group is sorted.
  return groups;
}

/**
 * Build the visual state for one frame. `snapshot` is read only during this call.
 * Equal inputs always give structurally equal results.
 */
export function buildVisualState(
  snapshot: Readonly<Record<CritterType, ChannelSettings>>,
  transient: HudTransient,
  nowMs: number,
  reducedMotion: boolean,
  isKit: (presetId: string) => boolean,
): HudVisualState {
  const anySolo = CHANNEL_ORDER.some((t) => snapshot[t].solo);
  const focus = transient.focused === null ? null : splitId(transient.focused);
  const presses = collectPresses(transient.pressed, nowMs, reducedMotion);

  const channels = CHANNEL_ORDER.map((type): ChannelVisual => {
    const ch = snapshot[type];
    const presetId = ch.presetId;
    const muted = ch.muted;
    const solo = ch.solo;
    const status = statusText(muted, solo, anySolo);
    const kit = isKit(presetId);
    const silenced = status === 'Muted' || status === 'Other channel soloed';
    const pinAt = transient.pinAt[type];
    const pin = silenced || pinAt === undefined ? 0 : pinLevel(nowMs - pinAt, reducedMotion);
    return {
      type,
      presetId,
      level: ch.volume,
      reverbSend: ch.reverbSend,
      muted,
      solo,
      status,
      muteSeat: seatOffset(muted),
      soloSeat: seatOffset(solo),
      octave: kit ? null : ch.octave,
      octaveDisabled: kit,
      focused: focus !== null && focus.channel === type ? focus.control : null,
      presses: presses.get(type) ?? [],
      pin,
    };
  });

  return {
    anySolo,
    channels,
    focused: focus !== null && focus.channel === null ? focus.control : null,
    presses: presses.get(null) ?? [],
  };
}

/** Number equality that treats NaN as equal to NaN, so a bad value cannot force redraws. */
function sameNum(a: number | null, b: number | null): boolean {
  return a === b || (a !== a && b !== b);
}

function samePresses(a: readonly PressVisual[], b: readonly PressVisual[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const pa = a[i];
    const pb = b[i];
    if (!pa || !pb || pa.control !== pb.control || !sameNum(pa.offset, pb.offset)) return false;
  }
  return true;
}

function sameChannel(a: ChannelVisual, b: ChannelVisual): boolean {
  return (
    a.type === b.type &&
    a.presetId === b.presetId &&
    sameNum(a.level, b.level) &&
    sameNum(a.reverbSend, b.reverbSend) &&
    a.muted === b.muted &&
    a.solo === b.solo &&
    a.status === b.status &&
    sameNum(a.muteSeat, b.muteSeat) &&
    sameNum(a.soloSeat, b.soloSeat) &&
    sameNum(a.octave, b.octave) &&
    a.octaveDisabled === b.octaveDisabled &&
    a.focused === b.focused &&
    samePresses(a.presses, b.presses) &&
    sameNum(a.pin, b.pin)
  );
}

/** Structural equality of two visual states; never relies on object identity. */
export function visualStateEqual(a: HudVisualState, b: HudVisualState): boolean {
  if (a.anySolo !== b.anySolo || a.focused !== b.focused) return false;
  if (!samePresses(a.presses, b.presses)) return false;
  if (a.channels.length !== b.channels.length) return false;
  for (let i = 0; i < a.channels.length; i++) {
    const ca = a.channels[i];
    const cb = b.channels[i];
    if (!ca || !cb || !sameChannel(ca, cb)) return false;
  }
  return true;
}
