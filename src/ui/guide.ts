import { createHudDialog } from './hudDialog.js';

/** The same in-game guide is available with either mixer. */
export function createGuide(): HTMLDialogElement {
  const guide = createHudDialog('tp-guide', 'TombsPad Guide');
  guide.insertAdjacentHTML(
    'beforeend',
    `
    <div class="tp-guide-body">
      <section>
        <h3>Make a loop</h3>
        <ol>
          <li>Choose <strong>Play demo</strong> to hear a loop or <strong>Start blank</strong> for an empty altar.</li>
          <li>Choose <strong>Paint</strong> and a note symbol, then paint tiles. Each symbol shows its note. Use <strong>Erase</strong> or <strong>Undo</strong> to revise the pattern.</li>
          <li>Choose <strong>Critter</strong>, pick a type and direction, then place it on the altar.</li>
          <li>Press <strong>Play</strong>. Critters move one tile per beat and play the notes they cross. Use BPM to change the speed.</li>
        </ol>
      </section>
      <section>
        <h3>Controls</h3>
        <dl>
          <dt>Mixer</dt>
          <dd>Pick an instrument and adjust level, octave, and reverb. <strong>Preview</strong> plays a sample. Open <strong>Notes</strong> to see what each symbol plays. <strong>Mute</strong> silences a channel. <strong>Solo</strong> lets you hear only the soloed channels.</dd>
          <dt>Camera</dt>
          <dd>Switch between <strong>3D Tilt</strong> and <strong>2D Top</strong>. In <strong>Freecam</strong>, use WASD to move and Q/E to rise or descend. Hold the middle mouse button and drag to look in place. Press Esc to return.</dd>
          <dt>Templates and projects</dt>
          <dd>Load an editable loop from <strong>Templates</strong>. Use <strong>Share</strong> to copy a link, or <strong>Import</strong> and <strong>Export</strong> to open and save grid patterns and mixer presets.</dd>
        </dl>
      </section>
    </div>
  `,
  );
  return guide;
}
