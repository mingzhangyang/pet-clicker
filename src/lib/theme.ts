import {useSyncExternalStore} from 'react';
import {
  LIGHT_QUERY,
  applyTheme,
  storePreference,
  storedPreference,
  type Theme,
} from './theme-dom';

export type {Theme};

const listeners = new Set<() => void>();

/** `null` means "follow the operating system", which is the default. */
let preference: Theme | null = null;

function systemTheme(): Theme {
  return typeof window !== 'undefined' &&
    window.matchMedia(LIGHT_QUERY).matches
    ? 'light'
    : 'dark';
}

function resolve(): Theme {
  return preference ?? systemTheme();
}

function emit(): void {
  for (const listener of listeners) {
    listener();
  }
}

export function setTheme(theme: Theme): void {
  preference = theme;
  storePreference(theme);
  applyTheme(preference);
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
  applyTheme(preference);
  // Visitors who never picked a theme keep tracking their system setting; only
  // the toggle's own icon needs telling, since CSS handles the rest.
  window.matchMedia(LIGHT_QUERY).addEventListener('change', () => {
    if (!preference) {
      emit();
    }
  });
}
