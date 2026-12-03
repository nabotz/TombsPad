/**
 * Audio binding for HUD_3D: reads the Audio_State, calls the AudioEngine setters and turns
 * settings notifications into one refresh per animation frame.
 *
 * - HUD_3D keeps no copy of channel settings. Every read goes through `getAllChannelSettings()`
 *   (Requirements 18.2, 18.8).
 * - Every change goes through the existing setters in `src/audio/AudioEngine.ts`, which this
 *   module imports and never edits (Requirements 18.1, 2.3). It does not touch the scheduler,
 *   playback timing or the step function (Requirement 18.9).
 * - Notifications are only enqueued. Many in one frame fold through `coalesce` into one refresh
 *   in the next animation frame (Requirements 18.14, 18.15). The listener calls no setter
 *   (Requirement 18.16).
 *
 * Import-safe in Node: AudioEngine creates its AudioContext lazily (tests/audio/presets.test.ts
 * imports it), and the frame scheduler looks up `requestAnimationFrame` only when it schedules.
 */

import {
  getAllChannelSettings,
  previewInstrument,
  setChannelMuted,
  setChannelOctave,
  setChannelPreset,
  setChannelReverbSend,
  setChannelSolo,
  setChannelVolume,
  type ChannelSettings,
} from '../../audio/AudioEngine.js';
import type { ColorIndex, CritterType, ScaleId } from '../../core/model/index.js';
import { coalesce, type Coalesced } from './settingsCoalesce.js';
import type { ChannelSettingsChange, Unsubscribe } from './settingsTypes.js';

// ---------------------------------------------------------------------------
// Settings source (the single switch point for task 13.1)
// ---------------------------------------------------------------------------

/** Read access to the Audio_State plus change notifications. */
export interface SettingsSource {
  /** The current Audio_State; always a fresh `getAllChannelSettings()` call. */
  snapshot(): Readonly<Record<CritterType, ChannelSettings>>;
  /** Register for change notifications. The returned function stops them. */
  subscribe(onChange: (change: ChannelSettingsChange) => void): Unsubscribe;
  /**
   * True when `subscribe` also reports HUD_3D's own setter calls. While false, the audio
   * actions request a re-read after each of their own setter calls (Requirement 18.12).
   */
  readonly notifiesOwnChanges: boolean;
}

const noopUnsubscribe: Unsubscribe = () => {};

/*
 * TEMPORARY until H2 (`onChannelSettingsChange` in `src/audio/`) lands. Task 13.1 edits only
 * this block: `subscribeToAudioState` returns `onChannelSettingsChange(onChange)` and
 * `SUBSCRIPTION_NOTIFIES_OWN_CHANGES` becomes true, which stops the own-setter re-read.
 * Until then external changes (DOM mixer, inspector, popover) are not seen, so Requirement 18.3
 * is not met for them.
 */
const SUBSCRIPTION_NOTIFIES_OWN_CHANGES = false;

function subscribeToAudioState(onChange: (change: ChannelSettingsChange) => void): Unsubscribe {
  void onChange;
  return noopUnsubscribe;
}

/** The settings source HUD_3D reads from. */
export function createSettingsSource(): SettingsSource {
  return {
    snapshot: () => getAllChannelSettings(),
    subscribe: subscribeToAudioState,
    notifiesOwnChanges: SUBSCRIPTION_NOTIFIES_OWN_CHANGES,
  };
}

// ---------------------------------------------------------------------------
// Refresh queue
// ---------------------------------------------------------------------------

/** Runs `callback` once, before the next frame is drawn. */
export type FrameScheduler = (callback: () => void) => void;

/** Next animation frame when available, else a 16 ms timeout. Looked up at schedule time. */
export const defaultFrameScheduler: FrameScheduler = (callback) => {
  if (typeof globalThis.requestAnimationFrame === 'function') {
    globalThis.requestAnimationFrame(() => callback());
  } else {
    setTimeout(callback, 16);
  }
};

export interface RefreshQueue {
  /**
   * The listener to hand to `SettingsSource.subscribe`. It only stores the change and schedules
   * one refresh for the next frame; it calls no setter (Requirement 18.16).
   */
  readonly enqueue: (change: ChannelSettingsChange) => void;
  /**
   * Fold every pending change into the work for one refresh and clear the queue, without calling
   * `onRefresh`. Returns null when nothing is pending. Lets the frame loop drain the queue itself
   * right before it draws; the scheduled callback then finds nothing and does no second refresh.
   */
  flush(): Coalesced | null;
  /** Drop pending changes and ignore any scheduled callback. */
  dispose(): void;
}

/**
 * Collect notifications and call `onRefresh` once per frame with the folded work.
 *
 * `onRefresh` must re-read the Audio_State through `SettingsSource.snapshot()`; when
 * `work.fullReread` is true it re-renders every channel from that snapshot (Requirement 18.15).
 */
export function createRefreshQueue(
  onRefresh: (work: Coalesced) => void,
  schedule: FrameScheduler = defaultFrameScheduler,
): RefreshQueue {
  let pending: ChannelSettingsChange[] = [];
  let scheduled = false;
  let disposed = false;

  const flush = (): Coalesced | null => {
    if (pending.length === 0) return null;
    const batch = pending;
    pending = [];
    return coalesce(batch);
  };

  const runFrame = (): void => {
    scheduled = false;
    if (disposed) return;
    const work = flush();
    if (work !== null) onRefresh(work);
  };

  const enqueue = (change: ChannelSettingsChange): void => {
    if (disposed) return;
    pending.push(change);
    if (scheduled) return;
    scheduled = true;
    schedule(runFrame);
  };

  return {
    enqueue,
    flush,
    dispose: () => {
      disposed = true;
      pending = [];
    },
  };
}

// ---------------------------------------------------------------------------
// Audio actions
// ---------------------------------------------------------------------------

/** What the Control_Overlay calls. Each method calls the matching AudioEngine function once. */
export interface AudioActions {
  setPreset(type: CritterType, presetId: string): void;
  setVolume(type: CritterType, volume: number): void;
  setMuted(type: CritterType, muted: boolean): void;
  setSolo(type: CritterType, solo: boolean): void;
  setOctave(type: CritterType, octave: number): void;
  setReverbSend(type: CritterType, reverbSend: number): void;
  /**
   * Audition the channel's preset. Calls `previewInstrument` only, so a muted channel stays
   * muted (Requirement 18.5). The caller plays the press motion.
   */
  audition(type: CritterType, scaleId: ScaleId, colorIndex?: ColorIndex): Promise<void>;
}

/**
 * Wrap the AudioEngine setters for HUD_3D.
 *
 * While `source.notifiesOwnChanges` is false, each setter call is followed by a re-read: a change
 * built from a fresh `source.snapshot()` goes into `queue`, the same path external notifications
 * use (Requirement 18.12). Solo also changes the `Other channel soloed` status of the other
 * channels, so it requests a re-read of every channel.
 *
 * `onChannelChange` runs after an Instrument change so the sample-loading status and the popover
 * update, as in `dawMixer.ts` (Requirement 18.7).
 */
export function createAudioActions(
  source: SettingsSource,
  onChannelChange: ((type: CritterType) => void) | undefined,
  queue: Pick<RefreshQueue, 'enqueue'>,
): AudioActions {
  const rereadChannel = (type: CritterType): void => {
    if (source.notifiesOwnChanges) return;
    queue.enqueue({ kind: 'channel', type, settings: source.snapshot()[type] });
  };
  const rereadAll = (): void => {
    if (source.notifiesOwnChanges) return;
    queue.enqueue({ kind: 'all' });
  };

  return {
    setPreset: (type, presetId) => {
      setChannelPreset(type, presetId);
      rereadChannel(type);
      onChannelChange?.(type);
    },
    setVolume: (type, volume) => {
      setChannelVolume(type, volume);
      rereadChannel(type);
    },
    setMuted: (type, muted) => {
      setChannelMuted(type, muted);
      rereadChannel(type);
    },
    setSolo: (type, solo) => {
      setChannelSolo(type, solo);
      rereadAll();
    },
    setOctave: (type, octave) => {
      setChannelOctave(type, octave);
      rereadChannel(type);
    },
    setReverbSend: (type, reverbSend) => {
      setChannelReverbSend(type, reverbSend);
      rereadChannel(type);
    },
    audition: (type, scaleId, colorIndex = 0) => previewInstrument(type, scaleId, colorIndex),
  };
}
