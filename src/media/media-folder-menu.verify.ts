// Runnable: `npx tsx src/media/media-folder-menu.verify.ts`
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const card = readFileSync(new URL('./MediaPoolCard.tsx', import.meta.url), 'utf8');
const overlays = readFileSync(new URL('./MediaPoolOverlays.tsx', import.meta.url), 'utf8');
const panel = readFileSync(new URL('./MediaPoolPanel.tsx', import.meta.url), 'utf8');
const menus = readFileSync(new URL('./MediaPoolMenus.tsx', import.meta.url), 'utf8');
const grid = readFileSync(new URL('./MediaPoolGrid.tsx', import.meta.url), 'utf8');

assert.match(card, /onContextMenu/, 'Folder cards must respond to right-click');
assert.match(card, /onOpenMenu/, 'Folder cards must expose a menu entry');
assert.match(card, /cc-folder-more/, 'Folder cards should have a ⋯ button');
assert.match(overlays, /export function FolderMenuPortal/, 'There must be a folder menu portal');
assert.match(overlays, /Only empty folders can be deleted/, 'Deleting a non-empty folder should be disabled with a hint');
assert.match(menus, /FolderMenuPortal/, 'domain-local media menus must mount the folder portal');
assert.match(panel, /MediaPoolMenus/, 'The media pool panel must mount the extracted folder menu');
assert.match(panel, /onOpenFolderMenu/, 'The grid must receive folder menu callbacks');
assert.match(grid, /onOpenFolderMenu/, 'The grid must pass the folder menu to cards');
assert.match(panel, /currentFolderId === state\.id/, 'Deleting a folder other than the current one must not navigate');

console.log('media-folder-menu.verify: ok (right-click/⋯/portal/empty-folder delete/navigation)');
