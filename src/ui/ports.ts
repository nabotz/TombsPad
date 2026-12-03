// Dependency-injection ports for the ui-polish HUD components (Part B, Requirement 11).
//
// The settings popover and the mixer panel talk only to these plain getters and callbacks, so they
// compile on main without importing src/audio/, src/render/scene/ or the owner's HUD files. During
// 1B (task 6) startApp builds the ports from the owner's APIs on experiment/spooky-3d-ui:
//
// Port method                      Wired to (owner file, or main for tempo/scale)
// -------------------------------  ---------------------------------------------------------------
// SettingsPort.getTempo()          state.tempo (startApp mirror)
// SettingsPort.setTempo(raw)       normalizeTempo(raw) (ui/playbackSettings.ts), then setGameState
// SettingsPort.getScale()          state.scaleId (startApp mirror)
// SettingsPort.setScale(raw)       isScaleId(raw) (ui/playbackSettings.ts), then setGameState
// SettingsPort.getMaster()         getMasterVolume() (audio/AudioEngine.ts)
// SettingsPort.setMaster(v)        setMasterVolume(v) (audio/AudioEngine.ts, clamps to 0..1)
// SettingsPort.getTilt()           canvas.getCameraMode() === '3d' (render/scene/Canvas.ts)
// SettingsPort.setTilt(on)         canvas.setCameraMode(on ? '3d' : '2d') (render/scene/Canvas.ts)
// MixerPort.channels()             ghost, pumpkin, bat, spider, named from the Copy_Table
//                                  (replaces the CHANNELS table in ui/dawMixer.ts)
// MixerPort.instruments()          getInstrumentPresets() (audio/AudioEngine.ts), each preset mapped
//                                  to { id: p.id, label: p.name, group: p.category, kind: p.kind }
// MixerPort.getChannel(id)         getChannelSettings(id) (audio/AudioEngine.ts), passed through
// MixerPort.setInstrument(id, v)   setChannelPreset(id, v) (audio/AudioEngine.ts)
// MixerPort.setLevel(id, v)        setChannelVolume(id, v) (audio/AudioEngine.ts, clamps to 0..1)
// MixerPort.setMuted(id, m)        setChannelMuted(id, m) (audio/AudioEngine.ts)
// MixerPort.setSolo(id, s)         setChannelSolo(id, s) (audio/AudioEngine.ts)
// MixerPort.setOctave(id, o)       setChannelOctave(id, o) (audio/AudioEngine.ts, rounds, -2..2)
// MixerPort.setReverb(id, v)       setChannelReverbSend(id, v) (audio/AudioEngine.ts, clamps 0..1)
// MixerPort.audition(id)           previewInstrument(id, state.scaleId, 0) (audio/AudioEngine.ts)
//
// Kept out of the ports on purpose: setChannelPan (no control on either branch), getKitColorLabel
// (the rune swatch hints stay in toolbar.ts), and the card mixer's onInspectChannel title button
// (not part of the Channel_Row in Requirement 5.2).
//
// Re-reading values: pull, not subscribe. After calling any setter, a component re-reads through
// the getters, because the setter may clamp or reject the value (normalizeTempo, isScaleId, the
// engine's clamps) or change other fields (setChannelPreset resets octave and reverbSend to the
// preset's defaults; a solo silences the other channels). When something else changes a value
// (loading an example, the critter inspector), startApp calls SettingsPopoverHandle.syncFromPort()
// or MixerPanelHandle.refresh(). A subscribe() would add nothing: the owner's engine and Canvas
// emit no change events, so startApp would have to fire every listener by hand from the same
// places it already calls sync. Pull also matches main's toolbar (syncPlayback) and the owner's
// (syncDawControls, mixer.refresh), and leaves no listeners to remove.

import type { CritterType, ScaleId } from '../core/model/types.js';

/** What the Settings_Popover needs. Supplied by startApp during 1B. */
export interface SettingsPort {
  /** Current tempo in BPM. */
  getTempo(): number;
  /** Raw input; startApp keeps the tempo when normalizeTempo returns null. Re-read after. */
  setTempo(rawValue: number): void;
  getScale(): ScaleId;
  /** Raw select value; startApp ignores it unless isScaleId accepts it. Re-read after. */
  setScale(rawValue: string): void;
  /** Master volume in 0..1. */
  getMaster(): number;
  setMaster(value: number): void;
  /** True when the 3D tilted camera is on, false for the 2D top-down view. */
  getTilt(): boolean;
  setTilt(on: boolean): void;
}

/** One mixer channel, named by critter. */
export interface MixerChannel {
  readonly id: CritterType;
  /** Human name from the Copy_Table, e.g. "Ghost". */
  readonly name: string;
  /** Glyph tint; one of the eight Note_Colors. */
  readonly noteColor: string;
}

/**
 * Instrument group, the same values as InstrumentCategory in the owner's src/audio/presets.ts.
 * The port carries the category id; the Copy_Table supplies the human group heading.
 */
export type InstrumentGroup =
  'synth' | 'bass' | 'lead' | 'arpeggio' | 'harmony' | 'percussion' | 'effects';

/** How an instrument plays, the same values as InstrumentEngineKind in src/audio/presets.ts. */
export type InstrumentKind = 'synth' | 'sample' | 'kit';

/** One entry of the instrument select. The same list applies to every channel. */
export interface InstrumentOption {
  /** Preset id; the value passed to MixerPort.setInstrument. */
  readonly id: string;
  /** The preset's own name (already human-readable, e.g. "Whisper Choir"). */
  readonly label: string;
  readonly group: InstrumentGroup;
  /** A 'kit' plays one sample per rune and ignores the channel octave. */
  readonly kind: InstrumentKind;
}

/**
 * A snapshot of one channel. The field names match ChannelSettings in src/audio/presets.ts, so
 * startApp can pass getChannelSettings straight through and tsc checks the match in 1B.
 */
export interface MixerChannelSettings {
  /** An InstrumentOption id. */
  readonly presetId: string;
  /** Channel level in 0..1. */
  readonly volume: number;
  readonly muted: boolean;
  readonly solo: boolean;
  /** Octave offset, an integer in -2..2. */
  readonly octave: number;
  /** Reverb send in 0..1. */
  readonly reverbSend: number;
}

/** What the Mixer_Panel needs. Supplied by startApp during 1B. */
export interface MixerPort {
  /** The four channels, in display order. */
  channels(): ReadonlyArray<MixerChannel>;
  /** Every selectable instrument. Fixed for the app's lifetime. */
  instruments(): ReadonlyArray<InstrumentOption>;
  getChannel(id: CritterType): MixerChannelSettings;
  /** Also resets the channel's octave and reverbSend to the preset defaults. Re-read after. */
  setInstrument(id: CritterType, presetId: string): void;
  setLevel(id: CritterType, volume: number): void;
  setMuted(id: CritterType, muted: boolean): void;
  setSolo(id: CritterType, solo: boolean): void;
  setOctave(id: CritterType, octave: number): void;
  setReverb(id: CritterType, reverbSend: number): void;
  /** Plays the channel's instrument once in the current scale; fire and forget. */
  audition(id: CritterType): void;
}
