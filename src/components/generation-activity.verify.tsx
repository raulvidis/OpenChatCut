import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const component = await readFile(new URL('./GenerationActivity.tsx', import.meta.url), 'utf8');
const topBarButton = await readFile(new URL('./TopBarIconButton.tsx', import.meta.url), 'utf8');

assert.match(
  component,
  /<TopBarIconButton[\s\S]*?icon="sparkles"[\s\S]*?label=\{t\('Generation Tasks'\)\}/,
  'Generation tasks button should reuse the top-bar icon button',
);
assert.doesNotMatch(
  component,
  /title=\{t\('Generation Tasks'\)\}/,
  'Generation tasks button should not use the unstylable native title',
);
assert.match(topBarButton, /className="cc-tip cc-tip-r"/, 'Shared button should use an instant tooltip');
assert.match(topBarButton, /data-tip=\{label\}/, 'Shared button should use the localized label for the tooltip');
assert.match(topBarButton, /onMouseEnter=/, 'Shared button should provide consistent hover feedback');
assert.match(topBarButton, /onMouseLeave=/, 'Shared button should restore its style after hover ends');
assert.equal(component.match(/retryClassLabel\(job\.retryClass, t\)/g)?.length, 1, 'Each task should compute its retry label only once');

assert.match(component, /t\('\{n\} min ago'/, 'Relative minutes should be formatted via i18n');
assert.match(component, /t\('\{n\} hr ago'/, 'Relative hours should be formatted via i18n');
assert.match(component, /t\('\{n\} d ago'/, 'Relative days should be formatted via i18n');

console.log('generation activity hover and localization verified');
