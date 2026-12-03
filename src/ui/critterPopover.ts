// World-anchored controls for one critter on the altar.

import type * as THREE from 'three';
import type { Critter, CritterId, CritterType, Direction, ScaleId } from '../core/model/index.js';
import {
  getChannelSettings,
  getInstrumentPreset,
  previewInstrument,
  setChannelMuted,
} from '../audio/AudioEngine.js';
import { computeAnchoredPopoverLayout, gridCellToAnchorWorldPos } from './worldAnchor.js';

const POPOVER_WIDTH = 244;
const POPOVER_HEIGHT = 112;

export interface CritterPopoverCallbacks {
  readonly getCritter: (id: CritterId) => Critter | undefined;
  readonly getScaleId: () => ScaleId;
  readonly onChangeDirection: (id: CritterId, direction: Direction) => void;
  readonly onRemove: (id: CritterId) => void;
  readonly onSyncMixer?: () => void;
}

export interface CritterPopoverHandle {
  readonly element: HTMLElement;
  focusCritter(id: CritterId | null): void;
  getFocusedId(): CritterId | null;
  updatePosition(
    camera: THREE.Camera,
    viewportWidth: number,
    viewportHeight: number,
    topSafeInset?: number,
    bottomSafeInset?: number,
  ): void;
  refresh(): void;
}

const DIRECTION_ITEMS: ReadonlyArray<{ readonly dir: Direction; readonly label: string }> = [
  { dir: 'up', label: '\u2191' },
  { dir: 'down', label: '\u2193' },
  { dir: 'left', label: '\u2190' },
  { dir: 'right', label: '\u2192' },
];

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function createCritterPopover(callbacks: CritterPopoverCallbacks): CritterPopoverHandle {
  const el = document.createElement('div');
  el.className = 'tp-popover';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-label', 'Selected critter inspector');
  el.hidden = true;

  let focusedId: CritterId | null = null;

  const head = document.createElement('div');
  head.className = 'tp-popover-head';
  const titleEl = document.createElement('span');
  titleEl.className = 'tp-popover-title';
  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.textContent = '\u00d7';
  closeBtn.title = 'Close inspector';
  closeBtn.setAttribute('aria-label', 'Close inspector');
  closeBtn.addEventListener('click', () => {
    focusedId = null;
    el.hidden = true;
  });
  head.append(titleEl, closeBtn);

  const subEl = document.createElement('div');
  subEl.className = 'tp-label';

  const row = document.createElement('div');
  row.className = 'tp-popover-row';

  const dirsWrap = document.createElement('div');
  dirsWrap.className = 'tp-popover-dirs';
  const dirButtons = new Map<Direction, HTMLButtonElement>();
  for (const item of DIRECTION_ITEMS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = item.label;
    btn.title = `Walk ${item.dir}`;
    btn.setAttribute('aria-label', `Walk ${item.dir}`);
    btn.setAttribute('aria-pressed', 'false');
    btn.addEventListener('click', () => {
      if (focusedId === null) return;
      callbacks.onChangeDirection(focusedId, item.dir);
      refresh();
    });
    dirsWrap.appendChild(btn);
    dirButtons.set(item.dir, btn);
  }

  const actionGroup = document.createElement('div');
  actionGroup.className = 'tp-ch-actions';

  const auditionBtn = document.createElement('button');
  auditionBtn.type = 'button';
  auditionBtn.textContent = '\u266a';
  auditionBtn.title = "Play a sample of this critter's sound";
  auditionBtn.setAttribute('aria-label', 'Play a sample');
  auditionBtn.addEventListener('click', () => {
    if (focusedId === null) return;
    const critter = callbacks.getCritter(focusedId);
    if (!critter) return;
    void previewInstrument(critter.type, callbacks.getScaleId(), 0);
  });

  const muteBtn = document.createElement('button');
  muteBtn.type = 'button';
  muteBtn.className = 'tp-ch-mute';
  muteBtn.textContent = 'M';
  muteBtn.title = 'Silence every critter of this kind';
  muteBtn.addEventListener('click', () => {
    if (focusedId === null) return;
    const critter = callbacks.getCritter(focusedId);
    if (!critter) return;
    const current = getChannelSettings(critter.type);
    setChannelMuted(critter.type, !current.muted);
    callbacks.onSyncMixer?.();
    refresh();
  });

  const removeBtn = document.createElement('button');
  removeBtn.type = 'button';
  removeBtn.textContent = 'Del';
  removeBtn.title = 'Remove this critter';
  removeBtn.setAttribute('aria-label', 'Remove this critter');
  removeBtn.addEventListener('click', () => {
    if (focusedId === null) return;
    const id = focusedId;
    focusedId = null;
    el.hidden = true;
    callbacks.onRemove(id);
  });

  actionGroup.append(auditionBtn, muteBtn, removeBtn);
  row.append(dirsWrap, actionGroup);
  el.append(head, subEl, row);

  const refresh = (): void => {
    if (focusedId === null) {
      el.hidden = true;
      return;
    }
    const critter = callbacks.getCritter(focusedId);
    if (!critter) {
      focusedId = null;
      el.hidden = true;
      return;
    }
    const ch = getChannelSettings(critter.type as CritterType);
    const preset = getInstrumentPreset(ch.presetId);
    titleEl.textContent = `${capitalize(critter.type)} #${critter.id}`;
    subEl.textContent = preset ? preset.name : ch.presetId;
    muteBtn.setAttribute('aria-pressed', String(ch.muted));
    muteBtn.setAttribute('aria-label', `Mute ${capitalize(critter.type)}`);
    muteBtn.title = `Silence every ${capitalize(critter.type)}`;
    for (const [dir, btn] of dirButtons) {
      btn.setAttribute('aria-pressed', String(critter.direction === dir));
    }
    el.hidden = false;
  };

  return {
    element: el,
    focusCritter(id) {
      focusedId = id;
      refresh();
    },
    getFocusedId() {
      return focusedId;
    },
    refresh,
    updatePosition(
      camera,
      viewportWidth,
      viewportHeight,
      topSafeInset = 68,
      bottomSafeInset = 180,
    ) {
      if (focusedId === null) return;
      const critter = callbacks.getCritter(focusedId);
      if (!critter) {
        focusedId = null;
        el.hidden = true;
        return;
      }
      const world = gridCellToAnchorWorldPos(critter.position.x, critter.position.y);
      const layout = computeAnchoredPopoverLayout(world, camera, {
        viewportWidth,
        viewportHeight,
        cardWidth: POPOVER_WIDTH,
        cardHeight: POPOVER_HEIGHT,
        topSafeInset,
        bottomSafeInset,
      });
      if (!layout.visible) {
        el.hidden = true;
        return;
      }
      el.hidden = false;
      el.dataset.placement = layout.placement;
      el.style.left = `${layout.left}px`;
      el.style.top = `${layout.top}px`;
    },
  };
}
