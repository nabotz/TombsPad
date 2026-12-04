export interface StartOverlayOptions {
  readonly onStartBlank: () => void;
  readonly onPlayDemo: () => void;
}

export interface StartOverlayHandle {
  readonly element: HTMLElement;
  dismiss(): void;
}

export function createStartOverlay(options: StartOverlayOptions): StartOverlayHandle {
  const welcome = document.createElement('aside');
  welcome.className = 'tp-welcome';
  welcome.setAttribute('aria-label', 'Get started');

  const sub = document.createElement('p');
  sub.textContent = 'Paint note symbols on the altar. Critters play the notes they cross.';

  const actions = document.createElement('div');
  actions.className = 'tp-start-actions';

  const demoBtn = document.createElement('button');
  demoBtn.type = 'button';
  demoBtn.className = 'tp-primary-cta';
  demoBtn.textContent = 'Play demo';
  demoBtn.addEventListener('click', options.onPlayDemo);

  const blankBtn = document.createElement('button');
  blankBtn.type = 'button';
  blankBtn.textContent = 'Start blank';
  blankBtn.addEventListener('click', options.onStartBlank);

  actions.append(demoBtn, blankBtn);
  welcome.append(sub, actions);

  return {
    element: welcome,
    dismiss() {
      welcome.hidden = true;
    },
  };
}
