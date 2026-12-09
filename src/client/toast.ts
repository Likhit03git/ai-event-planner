import { createEl, createStatusSvg } from './dom.js';

export type ToastVariant = 'info' | 'success' | 'error';

export function showToast(message: string, variant: ToastVariant = 'info'): void {
  const region = document.getElementById('toast-region');
  if (!region) {
    return;
  }

  const toast = createEl('div', {
    className: `toast toast-${variant}`,
    attrs: { role: 'status' },
  });

  const iconKind = variant === 'success' ? 'done' : variant === 'error' ? 'warn' : 'working';
  const iconWrap = createEl('span', { className: 'toast-icon', attrs: { 'aria-hidden': 'true' } });
  iconWrap.appendChild(createStatusSvg(iconKind));

  const text = createEl('span', { className: 'toast-text', text: message });

  const closeBtn = createEl('button', {
    className: 'toast-close',
    text: 'Dismiss',
    attrs: {
      type: 'button',
      'aria-label': 'Dismiss notification',
    },
  });

  const removeToast = (): void => {
    if (toast.isConnected) {
      toast.remove();
    }
  };

  closeBtn.addEventListener('click', removeToast);
  toast.append(iconWrap, text, closeBtn);
  region.appendChild(toast);

  // Keep at most 3 visible toasts
  while (region.childElementCount > 3 && region.firstElementChild) {
    region.firstElementChild.remove();
  }

  window.setTimeout(removeToast, 4500);
}
