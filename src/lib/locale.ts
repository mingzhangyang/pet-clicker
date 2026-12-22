export type Locale = 'en' | 'zh';

/**
 * Picks Chinese automatically when the browser's primary language is Chinese
 * and no explicit preference has been stored yet.
 */
export function detectBrowserLocale(
  languages?: readonly string[],
  language?: string,
): Locale {
  const primary = languages?.[0] ?? language ?? '';
  return primary.toLowerCase().startsWith('zh') ? 'zh' : 'en';
}
