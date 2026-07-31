import {useSyncExternalStore} from 'react';

export type Theme = 'light' | 'dark';

const THEME_STORAGE_KEY = 'pet-clicker-theme';
const LIGHT_QUERY = '(prefers-color-scheme: light)';

const THEME_COLOR: Record<Theme, string> = {
  light: '#f8fafc',
  dark: '#020617',
};

const listeners = new Set<() => void>();

/** `null` means "follow the operating system", which is the default. */
let preference: Theme | null = null;

function storedPreference(): Theme | null {
  try {
    const value = localStorage.getItem(THEME_STORAGE_KEY);
    return value === 'light' || value === 'dark' ? value : null;
  } catch {
    return null;
  }
}

function systemTheme(): Theme {
  return typeof window !== 'undefined' &&
    window.matchMedia(LIGHT_QUERY).matches
    ? 'light'
    : 'dark';
}

function resolve(): Theme {
  return preference ?? systemTheme();
}

/**
 * The stylesheet and the media-scoped `theme-color` tags already follow the
 * system scheme on their own, so the document is only touched once the visitor
 * has overridden it.
 */
function apply(): void {
  if (!preference) {
    return;
  }
  document.documentElement.dataset.theme = preference;
  for (const meta of document.querySelectorAll<HTMLMetaElement>(
    'meta[name="theme-color"]',
  )) {
    meta.removeAttribute('media');
    meta.content = THEME_COLOR[preference];
  }
}

function emit(): void {
  for (const listener of listeners) {
    listener();
  }
}

export function setTheme(theme: Theme): void {
  preference = theme;
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // The choice still applies for this page load.
  }
  apply();
  emit();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useTheme(): Theme {
  return useSyncExternalStore(subscribe, resolve, () => 'dark');
}

if (typeof document !== 'undefined') {
  preference = storedPreference();
  apply();
  // Visitors who never picked a theme keep tracking their system setting; only
  // the toggle's own icon needs telling, since CSS handles the rest.
  window.matchMedia(LIGHT_QUERY).addEventListener('change', () => {
    if (!preference) {
      emit();
    }
  });
}
