import { getChannelSettings } from '../audio/AudioEngine.js';
import { getPresetOrDefault, resolveTargetMidi } from '../audio/presets.js';
import type { InstrumentPreset } from '../audio/presets.js';
import type { CritterType, ScaleId } from '../core/model/index.js';
import { midiNoteName, midiPitchClass, SCALES } from '../core/scale.js';
import { RUNES } from '../render/scene/runePalette.js';
import { CHANNELS } from './dawMixer.js';
import { createHudDialog } from './hudDialog.js';

/** The eight sounds in the same slot order as the symbols on the altar. */
export function instrumentNotes(
  preset: InstrumentPreset,
  scaleId: ScaleId,
  octave: number,
): readonly string[] {
  if (preset.kind === 'kit' && preset.kit) return preset.kit.map((slot) => slot.name);
  return SCALES[scaleId].notes.map((midi) => midiNoteName(resolveTargetMidi(midi, octave)));
}

export function createInstrumentNotesDialog(
  getScaleId: () => ScaleId,
  symbolMasks: readonly string[],
) {
  const dialog = createHudDialog('tp-instrument-notes', 'Instrument notes');
  dialog.classList.add('tp-notes-dialog');

  const body = document.createElement('div');
  body.className = 'tp-notes-body';
  const field = document.createElement('div');
  field.className = 'tp-notes-channel';
  const label = document.createElement('label');
  label.htmlFor = 'tp-notes-channel';
  label.textContent = 'Channel';
  const channel = document.createElement('select');
  channel.id = label.htmlFor;
  channel.autofocus = true;
  for (const { type, title } of CHANNELS) {
    const option = document.createElement('option');
    option.value = type;
    option.textContent = title;
    channel.appendChild(option);
  }
  field.append(label, channel);

  const instrument = document.createElement('p');
  instrument.className = 'tp-notes-instrument';
  instrument.setAttribute('role', 'status');

  const list = document.createElement('ul');
  list.className = 'tp-notes-list';
  list.setAttribute('aria-label', 'Sounds by note symbol');
  const sounds = RUNES.map(({ symbol, color }, index) => {
    const item = document.createElement('li');
    const icon = document.createElement('span');
    icon.className = 'tp-notes-symbol';
    icon.setAttribute('aria-hidden', 'true');
    icon.style.setProperty('--tp-note-color', color);
    icon.style.setProperty('--tp-note-mask', symbolMasks[index]);
    const name = document.createElement('span');
    name.textContent = symbol;
    const sound = document.createElement('strong');
    item.append(icon, name, sound);
    list.appendChild(item);
    return sound;
  });

  const update = (): void => {
    const type = channel.value as CritterType;
    const { presetId, octave } = getChannelSettings(type);
    const preset = getPresetOrDefault(presetId, type);
    const scaleId = getScaleId();
    const scale = SCALES[scaleId];
    const octaveLabel = octave > 0 ? `+${octave}` : String(octave);
    instrument.textContent =
      preset.kind === 'kit'
        ? preset.name
        : `${preset.name} · ${midiPitchClass(scale.notes[0])} ${scale.name} · Octave ${octaveLabel}`;
    const notes = instrumentNotes(preset, scaleId, octave);
    sounds.forEach((sound, index) => {
      sound.textContent = notes[index];
    });
  };
  channel.addEventListener('change', update);
  body.append(field, instrument, list);
  dialog.appendChild(body);

  return {
    element: dialog,
    show(type: CritterType) {
      channel.value = type;
      update();
      dialog.showModal();
    },
  };
}
