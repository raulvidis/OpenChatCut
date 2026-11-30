// Design-style presets ship with English names, roles and guides; the app is
// English-only, so these are identity helpers kept for their call sites.
import type { Locale } from '../../i18n/locale';

export function localizeDesignPresetName(name: string, _locale?: Locale): string {
  return name;
}
export function localizeDesignRole(role: string, _locale?: Locale): string {
  return role;
}

export function localizeDesignFontRole(role: string, _locale?: Locale): string {
  return role;
}

export function localizeDesignStyleGuide(guide: string, _locale?: Locale): string {
  return guide;
}
