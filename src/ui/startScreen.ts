// Start screen for TombsPad (Part B): a full-window overlay shown at load that explains the toy
// and starts sound when the user presses Start. Plain DOM, all text set with textContent.
//
// Styling: the overlay injects its own <style id="tp-start-style"> (once) and reuses the toolbar's
// colours and font from toolbar.ts, so the two files can change independently.
//
// One start() routine is reached three ways: a click anywhere on the overlay (the Start button's
// click bubbles up to it), and a window keydown for Enter or Escape. It calls options.onStart()
// synchronously inside that event handler, so the startAudio() call in onStart runs within the
// user gesture the browser autoplay policy needs. The background counts too because main.ts
// starts audio on any first pointerdown; without this, a click beside the panel started sound
// while the overlay stayed up. It listens for click, not pointerdown: a touch pointerdown is not
// a user activation, and removing the overlay before the tap's click would let that click land on
// the control underneath.
// Browsers do not count an Escape keydown as user activation, so after Escape the AudioContext
// may stay suspended until the next click (main.ts calls startAudio() on the first pointerdown).

export interface StartScreenOptions {
  /** Runs synchronously inside the Start click/keydown handler, so startAudio() is called inside the user gesture. startApp passes a handler that calls startAudio() and focuses the toolbar. */
  onStart(): void;
}

export interface StartScreenHandle {
  /** Remove the overlay and its listeners without calling onStart. Safe to call more than once. */
  dispose(): void;
}

const STYLE_ID = 'tp-start-style';
const TITLE_ID = 'tp-start-title';
const TAGLINE_ID = 'tp-start-tagline';

const TITLE = 'TombsPad';
const TAGLINE = 'A haunted music grid: critters crawl over your paint and play it as eerie notes.';
const STEPS: ReadonlyArray<string> = [
  'Paint a few cells. Each colour is a note.',
  'Place a critter with the Critter tool and pick its direction.',
  'Press Start to wake the dead and hear it play.',
];
const START_LABEL = 'Start';

// Colours and font mirror the CSS in toolbar.ts (background #0d0d1a, text #e8e0ff, panel #1a1530,
// border #3a3260, label #8a80b0, status #c0b8e0, accent #ff6b00, focus #00cfff).
const CSS = `
.tp-start {
  position: fixed;
  inset: 0;
  z-index: 1000;
  display: flex;
  padding: 24px;
  overflow-y: auto;
  background: rgba(13, 13, 26, 0.92);
  color: #e8e0ff;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, 'Liberation Mono', monospace;
  font-size: 13px;
}
.tp-start-panel {
  margin: auto;
  width: 100%;
  max-width: 30rem;
  padding: 24px 28px;
  background: #1a1530;
  border: 1px solid #3a3260;
  border-radius: 8px;
  box-shadow: 0 0 32px rgba(255, 107, 0, 0.15);
}
.tp-start-title { margin: 0 0 8px; font-size: 28px; letter-spacing: 0.06em; color: #ff6b00; }
.tp-start-tagline { margin: 0 0 16px; color: #c0b8e0; }
.tp-start-steps { margin: 0 0 20px; padding-left: 1.6em; line-height: 1.7; }
.tp-start-steps li::marker { color: #8a80b0; }
.tp-start-button {
  font: inherit;
  font-size: 15px;
  color: #0d0d1a;
  background: #ff6b00;
  border: 1px solid #ff6b00;
  border-radius: 4px;
  padding: 8px 24px;
  cursor: pointer;
}
.tp-start-button:hover { box-shadow: 0 0 12px rgba(255, 107, 0, 0.6); }
/* :focus, not only :focus-visible: focus lands here by script at load and must always show. */
.tp-start-button:focus { outline: 2px solid #00cfff; outline-offset: 3px; }
`;

function injectStyle(): void {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = CSS;
  document.head.appendChild(style);
}

/**
 * Show the start overlay inside `container` and focus its Start button. A click anywhere on the
 * overlay (Start button included), Enter, and Escape all run the same start routine once: call
 * `options.onStart()`, then remove the overlay and its listeners.
 */
export function mountStartScreen(
  container: HTMLElement,
  options: StartScreenOptions,
): StartScreenHandle {
  injectStyle();

  const overlay = document.createElement('div');
  overlay.className = 'tp-start';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-labelledby', TITLE_ID);
  overlay.setAttribute('aria-describedby', TAGLINE_ID);

  const panel = document.createElement('div');
  panel.className = 'tp-start-panel';

  const title = document.createElement('h1');
  title.id = TITLE_ID;
  title.className = 'tp-start-title';
  title.textContent = TITLE;

  const tagline = document.createElement('p');
  tagline.id = TAGLINE_ID;
  tagline.className = 'tp-start-tagline';
  tagline.textContent = TAGLINE;

  const steps = document.createElement('ol');
  steps.className = 'tp-start-steps';
  for (const text of STEPS) {
    const item = document.createElement('li');
    item.textContent = text;
    steps.appendChild(item);
  }

  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'tp-start-button';
  button.textContent = START_LABEL;

  panel.append(title, tagline, steps, button);
  overlay.appendChild(panel);
  container.appendChild(overlay);

  // True until start() or dispose() runs; the guard that keeps start() to a single run.
  let open = true;

  function teardown(): void {
    overlay.removeEventListener('click', onClick);
    window.removeEventListener('keydown', onKeyDown);
    overlay.remove();
  }

  function start(): void {
    if (!open) return;
    // Cleared before onStart so an event fired from inside onStart cannot start a second time.
    open = false;
    try {
      options.onStart();
    } finally {
      teardown();
    }
  }

  function onClick(): void {
    start();
  }

  function onKeyDown(event: KeyboardEvent): void {
    if (event.key === 'Enter' || event.key === 'Escape') {
      // Cancel the browser's own Enter activation, which would otherwise click whatever onStart
      // has just focused (the first toolbar control).
      event.preventDefault();
      start();
    } else if (event.key === 'Tab') {
      // Start is the only control in this modal dialog, so Tab keeps focus on it.
      event.preventDefault();
      button.focus();
    }
  }

  // Covers the Start button (its click, Space included, bubbles here), the panel and the background.
  overlay.addEventListener('click', onClick);
  window.addEventListener('keydown', onKeyDown);
  button.focus();

  return {
    dispose() {
      if (!open) return;
      open = false;
      teardown();
    },
  };
}
