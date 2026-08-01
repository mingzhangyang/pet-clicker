/**
 * The part of the theme that touches the document, with no React in it.
 *
 * Journal pages are generated HTML that ship about a kilobyte of JavaScript, so
 * they cannot import `theme.ts` -- its `useSyncExternalStore` hook would pull
 * the whole runtime onto a page whose job is to serve text. They still have to
 * honour a stored override, or someone who forced light mode on the game would
 * land on a dark article. Splitting these few functions out keeps the storage
 * key and the colours in one place instead of two.
 */

export type Theme = 'light' | 'dark';

export const THEME_STORAGE_KEY = 'pet-clicker-theme';
export const LIGHT_QUERY = '(prefers-color-scheme: light)';

const THEME_COLOR: Record<Theme, string> = {
  light: '#f8fafc',
  dark: '#020617',
};

/** `null` means "follow the operating system", which is the default. */
export function storedPreference(): Theme | null {
  try {
    const value = localStorage.getItem(THEME_STORAGE_KEY);
    return value === 'light' || value === 'dark' ? value : null;
  } catch {
    return null;
  }
}

export function storePreference(theme: Theme): void {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // The choice still applies for this page load.
  }
}

/**
 * The stylesheet and the media-scoped `theme-color` tags already follow the
 * system scheme on their own, so the document is only touched once the visitor
 * has overridden it.
 */
export function applyTheme(preference: Theme | null): void {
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
