import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const panel = readFileSync(new URL('./MediaPoolPanel.tsx', import.meta.url), 'utf8');
const grid = readFileSync(new URL('./MediaPoolGrid.tsx', import.meta.url), 'utf8');
const card = readFileSync(new URL('./MediaPoolCard.tsx', import.meta.url), 'utf8');

assert.match(panel, /setFavoritesOnly\(true\)/, 'The Favorites entry must open the favorites view');
assert.match(panel, /favoritesOnly \? ` \/ \$\{t\('Favorites'\)\}`/, 'The Favorites view must show a breadcrumb to go back');
assert.match(grid, /kind: 'favorites'/, 'The virtual asset grid must include the favorites entry type');
assert.match(grid, /cc-folder-card cc-favorites-folder/, 'Favorites must reuse the folder card visuals');
assert.match(card, /className="cc-asset-favorite"/, 'Every asset card must provide a favorite button');
assert.match(card, /aria-pressed=\{!!asset\.favorite\}/, 'The favorite button must expose its current state');
assert.match(card, /onSetFavorite\(asset\.id, !asset\.favorite\)/, 'The favorite button must toggle the asset\'s favorite field');
assert.doesNotMatch(card, /cc-asset-check/, 'The favorite star should replace the redundant selection checkbox');

console.log('media-favorites-folder.verify: folder and card favorite controls are wired');
