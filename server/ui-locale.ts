// The app is English-only; server-authored messages always use the English variant.
export type UiLocale = 'en';

export function uiLocale(): UiLocale {
  return 'en';
}

export function localized<T>(variants: { en: T; zh?: T; ru?: T; it?: T; ko?: T; th?: T }, _locale: UiLocale = 'en'): T {
  return variants.en;
}
