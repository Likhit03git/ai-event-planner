function isTypingElement(el: Element | null): boolean {
  if (!el) {
    return false;
  }
  const tag = el.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
    return true;
  }
  return el instanceof HTMLElement && el.isContentEditable;
}

export function initKeyboardShortcuts(options: {
  dialog: HTMLDialogElement;
  openBtn: HTMLButtonElement;
  closeBtn: HTMLButtonElement;
  onNewPlan: () => void;
}): void {
  const { dialog, openBtn, closeBtn, onNewPlan } = options;
  let lastTrigger: HTMLElement | null = null;

  const openDialog = (): void => {
    if (dialog.open) {
      return;
    }
    lastTrigger = document.activeElement instanceof HTMLElement ? document.activeElement : openBtn;
    dialog.showModal();
  };

  openBtn.addEventListener('click', openDialog);
  closeBtn.addEventListener('click', () => {
    dialog.close();
  });

  dialog.addEventListener('click', (e) => {
    if (e.target === dialog) {
      dialog.close();
    }
  });

  dialog.addEventListener('close', () => {
    lastTrigger?.focus();
  });

  document.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) {
      return;
    }
    if (isTypingElement(document.activeElement)) {
      return;
    }
    if (e.key === '?') {
      e.preventDefault();
      openDialog();
      return;
    }
    if (e.key.toLowerCase() === 'n' && !dialog.open) {
      e.preventDefault();
      onNewPlan();
    }
  });
}
