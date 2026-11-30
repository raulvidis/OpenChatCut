import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const toolbar = await readFile(new URL('./MediaPoolToolbar.tsx', import.meta.url), 'utf8');
const semantic = await readFile(new URL('./semantic-search/SemanticSearchControls.tsx', import.meta.url), 'utf8');

for (const label of ['Upload media', 'Sort', 'Filter', 'More actions']) {
  assert.match(toolbar, new RegExp(`data-tip=\\{t\\('${label}'\\)\\}`), `Media toolbar should show an instant tooltip "${label}”`);
}
assert.match(toolbar, /data-tip=\{t\(mediaViewToggleLabel\(props\.view\)\)\}/, 'Grid/list toggle should show an instant tooltip for the current action');
assert.match(semantic, /data-tip=\{t\('Local semantic search'\)\}/, 'Local semantic search should use an instant tooltip');
assert.doesNotMatch(toolbar, /className=\{?`?[^\n]*cc-media-icon[^\n]*\stitle=/, 'Media toolbar icons should not rely on the delayed native title');
assert.doesNotMatch(semantic, /className=\{?`?[^\n]*cc-media-icon[^\n]*\stitle=/, 'The semantic search icon should not rely on the delayed native title');

console.log('media toolbar immediate tooltips verified');
