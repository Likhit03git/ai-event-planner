const STORAGE_KEY = 'ai-event-planner-color-scheme';

function getStoredScheme(): 'light' | 'dark' | null {
  try {
    const val = window.localStorage.getItem(STORAGE_KEY);
    if (val === 'light' || val === 'dark') {
      return val;
    }
  } catch {
    // Ignore storage access errors
  }
  return null;
}

function setStoredScheme(scheme: 'light' | 'dark' | null): void {
  try {
    if (scheme === null) {
      window.localStorage.removeItem(STORAGE_KEY);
    } else {
      window.localStorage.setItem(STORAGE_KEY, scheme);
    }
  } catch {
    // Ignore storage access errors
  }
}

export function initThemeToggle(button: HTMLButtonElement, labelEl: HTMLElement): void {
  const meta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
  const media = window.matchMedia('(prefers-color-scheme: dark)');

  const getEffectiveScheme = (): 'light' | 'dark' => {
    const stored = getStoredScheme();
    if (stored) {
      return stored;
    }
    return media.matches ? 'dark' : 'light';
  };

  const applyScheme = (): void => {
    const stored = getStoredScheme();
    if (meta) {
      meta.content = stored ?? 'light dark';
    }
    const effective = getEffectiveScheme();
    const isDark = effective === 'dark';
    button.setAttribute('aria-pressed', String(isDark));
    labelEl.textContent = isDark ? 'Light mode' : 'Dark mode';
  };

  applyScheme();

  button.addEventListener('click', () => {
    const currentEffective = getEffectiveScheme();
    const target: 'light' | 'dark' = currentEffective === 'dark' ? 'light' : 'dark';
    const systemScheme: 'light' | 'dark' = media.matches ? 'dark' : 'light';

    if (target === systemScheme) {
      setStoredScheme(null);
    } else {
      setStoredScheme(target);
    }
    applyScheme();
  });

  media.addEventListener('change', () => {
    applyScheme();
  });

  window.addEventListener('storage', (e) => {
    if (e.key === STORAGE_KEY) {
      applyScheme();
    }
  });
}
