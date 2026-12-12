// Utilidades de diálogos nativos.

/**
 * Abre un diálogo modal y avisa a la aplicación con el evento `dialog:open`.
 * @param {HTMLDialogElement | null} dialog
 */
export function openDialog(dialog) {
  if (!dialog) return;
  if (dialog.open) return;
  if (typeof dialog.showModal === 'function') {
    dialog.showModal();
  } else {
    dialog.setAttribute('open', '');
  }
  dialog.dispatchEvent(new CustomEvent('dialog:open'));
}

/**
 * @param {Document | HTMLElement} [root]
 */
export function bindDialogBehavior(root = document) {
  for (const button of root.querySelectorAll('[data-close-dialog]')) {
    button.addEventListener('click', () => {
      const id = button.getAttribute('data-close-dialog');
      const dialog = id ? document.getElementById(id) : null;
      if (dialog instanceof HTMLDialogElement) dialog.close();
      else dialog?.removeAttribute('open');
    });
  }

  for (const button of root.querySelectorAll('[data-open-dialog]')) {
    button.addEventListener('click', () => {
      const id = button.getAttribute('data-open-dialog');
      const target = id ? document.getElementById(id) : null;
      const current = button.closest('dialog');
      if (current instanceof HTMLDialogElement) current.close();
      openDialog(target instanceof HTMLDialogElement ? target : null);
    });
  }

  for (const dialog of root.querySelectorAll('dialog')) {
    if (!(dialog instanceof HTMLDialogElement)) continue;
    dialog.addEventListener('click', (event) => {
      if (event.target === dialog) dialog.close();
    });
  }
}
