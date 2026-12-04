import { createHudDialog } from './hudDialog.js';

export function createShareDialog() {
  const dialog = createHudDialog('tp-share-dialog', 'Share altar');
  dialog.classList.add('tp-share-dialog');

  const body = document.createElement('div');
  body.className = 'tp-share-body';
  const label = document.createElement('label');
  label.htmlFor = 'tp-share-link';
  label.textContent = 'Share link';

  const row = document.createElement('div');
  row.className = 'tp-share-row';
  const link = document.createElement('input');
  link.id = label.htmlFor;
  link.type = 'url';
  link.readOnly = true;
  link.addEventListener('focus', () => link.select());
  link.addEventListener('click', () => link.select());

  const copy = document.createElement('button');
  copy.type = 'button';
  copy.autofocus = true;
  copy.className = 'tp-primary-cta';
  copy.textContent = 'Copy link';

  const status = document.createElement('p');
  status.className = 'tp-share-status';
  status.setAttribute('role', 'status');

  // Ignore clipboard results from a previous opening or a superseded click.
  let copyAttempt = 0;
  copy.addEventListener('click', async () => {
    const attempt = ++copyAttempt;
    let copied = false;
    try {
      if (navigator.clipboard) {
        await navigator.clipboard.writeText(link.value);
        copied = true;
      }
    } catch {
      // The link remains available when clipboard access is denied.
    }
    if (!dialog.open || attempt !== copyAttempt) return;
    status.textContent = copied ? 'Link copied' : 'Copy the selected link manually.';
    if (!copied) {
      link.focus();
      link.select();
    }
  });

  row.append(link, copy);
  body.append(label, row, status);
  dialog.appendChild(body);

  return {
    element: dialog,
    show(url: string) {
      copyAttempt += 1;
      link.value = url;
      status.textContent = '';
      dialog.showModal();
    },
  };
}
