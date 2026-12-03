// Haunted Start Screen welcome card over the live 3D graveyard canvas.
// Offers a playable demo and a short guide for users starting from an empty altar.

export interface StartOverlayOptions {
  readonly onStartBlank: () => void;
  readonly onPlayDemo: () => void;
}

export interface StartOverlayHandle {
  readonly element: HTMLElement;
  dismiss(): void;
  isVisible(): boolean;
}

export function createStartOverlay(options: StartOverlayOptions): StartOverlayHandle {
  const backdrop = document.createElement('div');
  backdrop.className = 'tp-start-backdrop';
  backdrop.setAttribute('role', 'dialog');
  backdrop.setAttribute('aria-modal', 'true');
  backdrop.setAttribute('aria-label', 'Welcome to TombsPad');

  const card = document.createElement('div');
  card.className = 'tp-start-card';

  const heading = document.createElement('h2');
  heading.textContent = 'TombsPad';

  const sub = document.createElement('p');
  sub.className = 'tp-start-sub';
  sub.textContent = 'Paint runes on a 16\u00d716 altar. Critters play the runes they cross.';

  const actions = document.createElement('div');
  actions.className = 'tp-start-actions';

  const demoBtn = document.createElement('button');
  demoBtn.type = 'button';
  demoBtn.className = 'tp-primary-cta';
  demoBtn.textContent = 'Play demo';
  demoBtn.addEventListener('click', () => {
    backdrop.hidden = true;
    options.onPlayDemo();
  });

  const blankBtn = document.createElement('button');
  blankBtn.type = 'button';
  blankBtn.textContent = 'Start blank';
  blankBtn.addEventListener('click', () => {
    backdrop.hidden = true;
    options.onStartBlank();
  });

  actions.append(demoBtn, blankBtn);
  card.append(heading, sub, actions);
  backdrop.appendChild(card);

  return {
    element: backdrop,
    dismiss() {
      backdrop.hidden = true;
    },
    isVisible() {
      return !backdrop.hidden;
    },
  };
}
