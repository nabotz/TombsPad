/** The shared header and keyboard behavior for dialogs in the HUD. */
export function createHudDialog(id: string, title: string): HTMLDialogElement {
  const dialog = document.createElement('dialog');
  dialog.id = id;
  dialog.className = 'tp-dialog';

  const header = document.createElement('header');
  header.className = 'tp-dialog-header';
  const heading = document.createElement('h2');
  heading.id = `${id}-title`;
  heading.textContent = title;
  dialog.setAttribute('aria-labelledby', heading.id);

  const form = document.createElement('form');
  form.method = 'dialog';
  const close = document.createElement('button');
  close.textContent = 'Close';
  form.appendChild(close);
  header.append(heading, form);
  dialog.appendChild(header);

  // Keep Escape and movement keys inside the dialog while it is open.
  dialog.addEventListener('keydown', (event) => event.stopPropagation());
  return dialog;
}
