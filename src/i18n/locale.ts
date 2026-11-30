// The app is English-only. t() is kept as a tiny helper so call sites keep their
// {placeholder} interpolation; the string passed in is already the English text.
import DATA_NAMES from './dataNames';

export type Locale = 'en';

if (typeof document !== 'undefined') document.documentElement.lang = 'en';

export function getLocale(): Locale {
  return 'en';
}

export function localeLanguageName(_locale: Locale = 'en'): 'English' {
  return 'English';
}

/** Catalog entries carry an English name (and a legacy Chinese one, ignored). */
export function localizedCatalogText(english: string, _legacy?: string, _locale?: Locale): string {
  return english;
}

/** t('Selected {n}', { n: 3 }) — replaces {name} placeholders from params. */
export function t(text: string, params?: Record<string, string | number>): string {
  if (!params) return text;
  return text.replace(/\{(\w+)\}/g, (match, key: string) => (key in params ? String(params[key]) : match));
}

/** Display name for data (template/sound names). Legacy Chinese names saved in
 * older projects are mapped to English; everything else is returned as-is. */
export function tData(text: string): string {
  return (DATA_NAMES as Record<string, string>)[text] ?? text;
}

/** Kept for component call sites; there is no language switching anymore. */
export function useT(): typeof t {
  return t;
}
