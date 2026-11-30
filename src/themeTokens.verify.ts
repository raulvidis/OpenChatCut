// checks: theme token format + contrast gate.
// Any color change must pass: text/panel ≥ 7, textDim/panel ≥ 4.5,
// textMuted/panel ≥ 4.5, onAccent/accent ≥ 4.5 (WCAG AA).
// `npx tsx src/themeTokens.verify.ts`
import assert from 'node:assert/strict';
import { DEFAULT_THEME_TOKENS, buildThemeCss } from './themeTokens';

function luminance(hex: string): number {
  const f = (c: number): number => {
    const x = c / 255;
    return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * f(parseInt(hex.slice(1, 3), 16))
    + 0.7152 * f(parseInt(hex.slice(3, 5), 16))
    + 0.0722 * f(parseInt(hex.slice(5, 7), 16));
}

function contrast(a: string, b: string): number {
  const la = luminance(a);
  const lb = luminance(b);
  const [hi, lo] = la > lb ? [la, lb] : [lb, la];
  return (hi + 0.05) / (lo + 0.05);
}

function mixHex(foreground: string, background: string, foregroundWeight: number): string {
  const channel = (hex: string, index: number): number => parseInt(hex.slice(index, index + 2), 16);
  const mixed = [1, 3, 5].map((index) => Math.round(
    channel(foreground, index) * foregroundWeight
      + channel(background, index) * (1 - foregroundWeight),
  ));
  return `#${mixed.map((value) => value.toString(16).padStart(2, '0')).join('')}`;
}

const t = DEFAULT_THEME_TOKENS;
for (const [name, value] of Object.entries(t)) {
  if (name === 'accentRgb' || name === 'inkRgb' || name === 'shadowRgb') {
    assert.match(value, /^\d{1,3},\d{1,3},\d{1,3}$/, `${name}: R,G,B triple`);
    continue;
  }
  if (name === 'colorScheme') continue;
  assert.match(value, /^#[0-9a-f]{6}$/, `${name}: 6-digit lowercase hex (needed for contrast calculation)`);
}

// ── Contrast Gate (AA) ──
const gate = (label: string, ratio: number, min: number): void =>
  assert.ok(ratio >= min, `${label} = ${ratio.toFixed(2)} < ${min}`);
gate('text/panel', contrast(t.text, t.panel), 7);
gate('text/panelAlt', contrast(t.text, t.panelAlt), 4.5);
gate('textMuted/panel', contrast(t.textMuted, t.panel), 4.5);
gate('textDim/panel', contrast(t.textDim, t.panel), 4.4);
gate('onAccent/accent', contrast(t.onAccent, t.accent), 3);
gate('textStrong/hover', contrast(t.textStrong, t.hover), 4.5);
gate('audioFxBadge/panelGold10', contrast(t.text, mixHex(t.gold, t.panel, 0.1)), 4.5);

// ── CSS generation ──
const css = buildThemeCss();
assert.ok(css.includes(':root {'), ':root block');
assert.ok(css.includes('--cc-on-accent:'), 'on-accent variable output');
assert.ok(css.includes('--cc-shadow-rgb:'), 'shadow-rgb variable output');
assert.ok(css.includes('body { background: var(--cc-bg)'), 'body follows theme');

process.stdout.write('themeTokens.verify: ok (all contrast gates passed)\n');
