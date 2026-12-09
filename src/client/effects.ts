import { clearNode, createEl } from './dom.js';

export function prefersReducedMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function renderAnimatedMetric(
  container: HTMLElement,
  targetNumber: number,
  formatValue: (val: number) => string
): void {
  clearNode(container);
  const finalText = formatValue(targetNumber);
  const srSpan = createEl('span', { className: 'visually-hidden', text: finalText });
  const visualSpan = createEl('span', {
    text: prefersReducedMotion() ? finalText : formatValue(0),
    attrs: { 'aria-hidden': 'true' },
  });
  container.append(srSpan, visualSpan);

  if (prefersReducedMotion() || targetNumber === 0) {
    visualSpan.textContent = finalText;
    return;
  }

  const durationMs = 550;
  const start = performance.now();

  const step = (now: number): void => {
    const elapsed = now - start;
    const progress = Math.min(1, elapsed / durationMs);
    const eased = 1 - Math.pow(1 - progress, 3);
    const current = Math.round(targetNumber * eased * 100) / 100;
    visualSpan.textContent = progress >= 1 ? finalText : formatValue(current);
    if (progress < 1) {
      window.requestAnimationFrame(step);
    }
  };

  window.requestAnimationFrame(step);
}

export function initSpotlightHover(): void {
  const canHoverFine = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  if (!canHoverFine || prefersReducedMotion()) {
    return;
  }

  document.addEventListener(
    'pointermove',
    (e: PointerEvent) => {
      if (e.pointerType === 'touch') {
        return;
      }
      const target = e.target;
      if (!(target instanceof Element)) {
        return;
      }
      const card = target.closest<HTMLElement>('.card, .stress-card');
      if (!card) {
        return;
      }
      const rect = card.getBoundingClientRect();
      const x = Math.round(e.clientX - rect.left);
      const y = Math.round(e.clientY - rect.top);
      card.style.setProperty('--spot-x', `${String(x)}px`);
      card.style.setProperty('--spot-y', `${String(y)}px`);
    },
    { passive: true }
  );
}

export function initStickyMiniHeader(options: {
  resultSection: HTMLElement;
  miniHeader: HTMLElement;
  progressEl: HTMLProgressElement;
  backToTopBtn: HTMLButtonElement;
}): void {
  const { resultSection, miniHeader, progressEl, backToTopBtn } = options;

  const update = (): void => {
    if (resultSection.hidden) {
      miniHeader.hidden = true;
      return;
    }
    const rect = resultSection.getBoundingClientRect();
    const shouldShow = rect.top < 40 && rect.bottom > 120;
    miniHeader.hidden = !shouldShow;

    if (shouldShow) {
      const scrollable = Math.max(1, resultSection.offsetHeight - window.innerHeight * 0.5);
      const scrolled = Math.max(0, -rect.top);
      const pct = Math.min(100, Math.round((scrolled / scrollable) * 100));
      progressEl.value = pct;
    }
  };

  window.addEventListener('scroll', update, { passive: true });
  window.addEventListener('resize', update, { passive: true });

  backToTopBtn.addEventListener('click', () => {
    window.scrollTo({
      top: 0,
      behavior: prefersReducedMotion() ? 'auto' : 'smooth',
    });
    const heading = document.getElementById('main-heading');
    heading?.focus({ preventScroll: true });
  });
}
