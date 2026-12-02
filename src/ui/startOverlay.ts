// Haunted Start Screen welcome card over the live 3D graveyard canvas.
// Satisfies MVP onboarding (3-step guide + sound activation CTA) and clean empty state.

export interface StartOverlayOptions {
  readonly onStartBlank: () => void;
  readonly onPlayDemo: () => void;
}

export interface StartOverlayHandle {
  readonly element: HTMLElement;
  dismiss(): void;
  isVisible(): boolean;
}

const STEPS: ReadonlyArray<{ readonly num: string; readonly text: string }> = [
  { num: '01 · PAINT', text: 'Color glowing rune tiles across the 16\u00d716 altar.' },
  { num: '02 · SUMMON', text: 'Place critters & set directions to walk the beat.' },
  { num: '03 · MIX', text: 'Swap 20 synth, sampled & 8-color kit voices.' },
];

export function createStartOverlay(options: StartOverlayOptions): StartOverlayHandle {
  const backdrop = document.createElement('div');
  backdrop.className = 'tp-start-backdrop';
  backdrop.setAttribute('role', 'dialog');
  backdrop.setAttribute('aria-modal', 'true');
  backdrop.setAttribute('aria-label', 'Welcome to TombsPad');

  const card = document.createElement('div');
  card.className = 'tp-glass tp-start-card';

  const heading = document.createElement('h1');
  heading.textContent = 'TombsPad';

  const sub = document.createElement('p');
  sub.className = 'tp-start-sub';
  sub.textContent =
    'A spooky 3D musical step-sequencer. Paint colored runes, summon critters to walk the altar, and lock every note to scale.';

  const steps = document.createElement('div');
  steps.className = 'tp-steps-strip';
  for (const s of STEPS) {
    const chip = document.createElement('div');
    chip.className = 'tp-step-chip';
    const num = document.createElement('span');
    num.className = 'tp-step-num';
    num.textContent = s.num;
    chip.append(num, document.createTextNode(s.text));
    steps.appendChild(chip);
  }

  const actions = document.createElement('div');
  actions.className = 'tp-start-actions';

  const demoBtn = document.createElement('button');
  demoBtn.type = 'button';
  demoBtn.className = 'tp-primary-cta';
  demoBtn.textContent = '\u25b6 Play 4-Channel Demo';
  demoBtn.addEventListener('click', () => {
    backdrop.hidden = true;
    options.onPlayDemo();
  });

  const blankBtn = document.createElement('button');
  blankBtn.type = 'button';
  blankBtn.textContent = 'Start Blank Altar';
  blankBtn.addEventListener('click', () => {
    backdrop.hidden = true;
    options.onStartBlank();
  });

  actions.append(demoBtn, blankBtn);
  card.append(heading, sub, steps, actions);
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
