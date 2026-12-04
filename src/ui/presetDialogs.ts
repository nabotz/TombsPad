import { getPresetOrDefault } from '../audio/presets.js';
import { midiPitchClass, SCALES } from '../core/scale.js';
import { CHANNELS } from './dawMixer.js';
import { createHudDialog } from './hudDialog.js';
import {
  MAX_PRESET_FILE_BYTES,
  parseImportedShareLink,
  parsePresetFile,
  serializePreset,
} from './presetFiles.js';
import type { PresetKind, ProjectPreset } from './presetFiles.js';

function previewPreset(preset: ProjectPreset, preview: HTMLElement): void {
  const title = document.createElement('h3');
  if (preset.kind === 'grid-pattern') {
    title.textContent = 'Grid Pattern';
    const { grid, tempo, scaleId, critters } = preset.state;
    const scale = SCALES[scaleId];
    const details = document.createElement('p');
    details.textContent = `${grid.width} × ${grid.height} · ${tempo} BPM · ${midiPitchClass(scale.notes[0])} ${scale.name} · ${critters.length} ${critters.length === 1 ? 'critter' : 'critters'}`;
    preview.replaceChildren(title, details);
    return;
  }

  title.textContent = 'Mixer Preset';
  const channels = document.createElement('dl');
  for (const { type, title: name } of CHANNELS) {
    const label = document.createElement('dt');
    const instrument = document.createElement('dd');
    label.textContent = name;
    instrument.textContent = getPresetOrDefault(preset.channels[type].presetId, type).name;
    channels.append(label, instrument);
  }
  const master = document.createElement('p');
  master.textContent = `Master volume ${Math.round(preset.masterVolume * 100)}%`;
  preview.replaceChildren(title, channels, master);
}

export function createPresetImportDialog(
  hasAltarWork: () => boolean,
  applyPreset: (preset: ProjectPreset) => void,
) {
  const dialog = createHudDialog('tp-import-dialog', 'Import');
  dialog.classList.add('tp-preset-dialog');
  const body = document.createElement('div');
  body.className = 'tp-preset-body';

  const linkLabel = document.createElement('label');
  linkLabel.htmlFor = 'tp-import-link';
  linkLabel.textContent = 'Share link';
  const link = document.createElement('input');
  link.id = linkLabel.htmlFor;
  link.type = 'text';
  link.inputMode = 'url';
  link.autofocus = true;
  link.placeholder = 'Paste a TombsPad link';

  const fileLabel = document.createElement('label');
  fileLabel.htmlFor = 'tp-import-file';
  fileLabel.textContent = 'Preset file';
  const file = document.createElement('input');
  file.id = fileLabel.htmlFor;
  file.type = 'file';
  file.accept = '.json,application/json';

  const preview = document.createElement('section');
  preview.className = 'tp-preset-preview';
  preview.setAttribute('aria-label', 'Import preview');
  preview.hidden = true;
  const status = document.createElement('p');
  status.className = 'tp-preset-status';
  status.setAttribute('role', 'status');
  const apply = document.createElement('button');
  apply.type = 'button';
  apply.className = 'tp-primary-cta';

  let pending: ProjectPreset | null = null;
  let replacementWarning = false;
  let request = 0;
  const showPreview = (preset: ProjectPreset | null, message = ''): void => {
    pending = preset;
    replacementWarning = preset?.kind === 'grid-pattern' && hasAltarWork();
    preview.hidden = !preset;
    apply.disabled = !preset;
    if (preset) previewPreset(preset, preview);
    apply.textContent =
      preset?.kind === 'mixer-preset'
        ? 'Apply mixer preset'
        : replacementWarning
          ? 'Replace altar'
          : 'Load grid pattern';
    status.textContent = replacementWarning
      ? 'Loading this pattern replaces the current altar and clears Undo.'
      : message;
  };

  link.addEventListener('input', () => {
    request += 1;
    file.value = '';
    if (!link.value.trim()) {
      showPreview(null);
      return;
    }
    const result = parseImportedShareLink(link.value);
    if (result.ok) showPreview(result.preset);
    else showPreview(null, result.message);
  });

  file.addEventListener('change', async () => {
    const attempt = ++request;
    const selected = file.files?.[0];
    if (!selected) {
      showPreview(null);
      return;
    }
    link.value = '';
    if (selected.size > MAX_PRESET_FILE_BYTES) {
      showPreview(null, 'This preset file is too large.');
      return;
    }
    showPreview(null, 'Reading preset file…');
    try {
      const result = parsePresetFile(await selected.text());
      if (!dialog.open || request !== attempt) return;
      if (result.ok) showPreview(result.preset);
      else showPreview(null, result.message);
    } catch {
      if (dialog.open && request === attempt) showPreview(null, 'Could not read this preset file.');
    }
  });

  apply.addEventListener('click', () => {
    if (!pending) return;
    // Playback can change the altar after a preview appeared.
    if (pending.kind === 'grid-pattern' && !replacementWarning && hasAltarWork()) {
      showPreview(pending);
      return;
    }
    applyPreset(pending);
    dialog.close();
  });

  body.append(linkLabel, link, fileLabel, file, preview, status, apply);
  dialog.appendChild(body);
  return {
    element: dialog,
    show() {
      request += 1;
      link.value = '';
      file.value = '';
      showPreview(null);
      dialog.showModal();
    },
  };
}

export function createPresetExportDialog(getPreset: (kind: PresetKind) => ProjectPreset) {
  const dialog = createHudDialog('tp-export-dialog', 'Export');
  dialog.classList.add('tp-preset-dialog');
  const body = document.createElement('div');
  body.className = 'tp-preset-body';
  const status = document.createElement('p');
  status.className = 'tp-preset-status';
  status.setAttribute('role', 'status');
  const formats = [
    {
      kind: 'grid-pattern',
      label: 'Grid Pattern',
      details: 'Grid, note symbols, critters, tempo, and scale.',
    },
    {
      kind: 'mixer-preset',
      label: 'Mixer Preset',
      details: 'Instruments and settings for all four channels, plus master volume.',
    },
  ] as const;

  for (const { kind, label, details } of formats) {
    const section = document.createElement('section');
    section.className = 'tp-preset-export-option';
    const description = document.createElement('p');
    description.textContent = details;
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = `Download ${label}`;
    button.addEventListener('click', () => {
      try {
        const filename = `tombspad-${kind}.json`;
        const json = serializePreset(getPreset(kind));
        const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
        const link = document.createElement('a');
        link.href = url;
        link.download = filename;
        body.appendChild(link);
        link.click();
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
        status.textContent = `Download started for ${filename}.`;
      } catch {
        status.textContent = 'Could not export this preset.';
      }
    });
    section.append(button, description);
    body.appendChild(section);
  }

  body.appendChild(status);
  dialog.appendChild(body);
  return {
    element: dialog,
    show() {
      status.textContent = '';
      dialog.showModal();
    },
  };
}
