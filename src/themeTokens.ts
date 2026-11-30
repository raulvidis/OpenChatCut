// Design tokens: theme.ts references every token as var(--cc-*); the values live
// here. At boot initThemeTokens() injects them as a single :root style block.
// The theme token is not consumed in synthesis/GL/canvas, so export and burn-in
// are unaffected by it. Translucent "ink" (--cc-ink-rgb) and accent glow
// (--cc-accent-rgb) are bare R,G,B triples used by rgba(var(--cc-ink-rgb), α) in index.css.

export interface ThemeTokens {
  bg: string;          // Editor void/timeline bottom
  inset: string;       // Inner groove (input well, bottom one level deeper)
  panel: string;       // Bottom of panel
  panelAlt: string;    // Card/Elastic Layer/Suspended Bottom
  hover: string;       // Row hover / activate fill
  border: string;
  borderLight: string;
  text: string;
  textMuted: string;   // Secondary text (lighter than text, brighter than dim)
  textDim: string;
  textStrong: string;  // Hover to highlight text (dark skin #fff, light skin almost black)
  accent: string;
  accentDeep: string;  // accent press / bottom of main button (#c45c26 file)
  accentRgb: string;   // "R,G,B" for glow rgba()
  /** Text color on accent filling: white text on dark skin; pastel accent (mocha peach/arctic ice blue)
   * The contrast of white characters is only ~2:1, and dark characters must be used (≥4.5:1, which has been asserted skin by skin). */
  onAccent: string;
  inkRgb: string;      // "R,G,B" translucent ink base color (dark skin 255,255,255)
  shadowRgb: string;   // "R,G,B" floating layer shadow/mask base color
  colorScheme: 'dark' | 'light';
  gold: string;
  select: string;
  success: string;
  danger: string;
  tlTrack: string;
  tlSidePanel: string;
  trackVideo: string;
  trackAudioA1: string;
  trackAudioA2: string;
  trackCaption: string;
  clipVideo: string;
  clipAudio: string;
  clipMg: string;
  clipText: string;
}

// Graphite: the single built-in dark theme.
export const DEFAULT_THEME_TOKENS: ThemeTokens = {
  bg: '#101010', inset: '#141414', panel: '#181818', panelAlt: '#212121', hover: '#2c2c2c',
  border: '#363636', borderLight: '#4a4a4a',
  text: '#e2e2e2', textMuted: '#b0b0b0', textDim: '#808080', textStrong: '#ffffff',
  accent: '#dc7036', accentDeep: '#c45c26', accentRgb: '220,112,54', onAccent: '#ffffff',
  inkRgb: '255,255,255', shadowRgb: '0,0,0', colorScheme: 'dark',
  gold: '#e6ac42', select: '#3b82f6', success: '#3fae6a', danger: '#e06c60',
  tlTrack: '#25262b', tlSidePanel: '#202126',
  trackVideo: '#3b4bd8', trackAudioA1: '#e8993f', trackAudioA2: '#3fae6a', trackCaption: '#b05bd3',
  clipVideo: '#2d7fb5', clipAudio: '#2f9e5a', clipMg: '#c14d86', clipText: '#c8912f',
};

const kebab = (name: string): string => name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);

/** CSS text for the theme tokens (:root) plus the body background / native control scheme. */
export function buildThemeCss(tokens: ThemeTokens = DEFAULT_THEME_TOKENS): string {
  const block = (Object.entries(tokens) as [string, string][])
    .map(([name, value]) => `  --cc-${kebab(name)}: ${value};`)
    .join('\n');
  return `:root {\n${block}\n}\n` +
    'body { background: var(--cc-bg); color-scheme: var(--cc-color-scheme); }\n';
}

/** Boot injection (before the first render, to avoid a flash of unstyled colors). */
export function initThemeTokens(): void {
  if (document.getElementById('cc-theme-tokens')) return;
  const style = document.createElement('style');
  style.id = 'cc-theme-tokens';
  style.textContent = buildThemeCss();
  document.head.appendChild(style);
}
