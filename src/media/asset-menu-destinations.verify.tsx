import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

const testLocaleId = '\0asset-menu-destinations-test-locale';
const vite = await createServer({
  appType: 'custom',
  plugins: [{
    name: 'asset-menu-destinations-test-locale',
    enforce: 'pre',
    resolveId(id) {
      return id.endsWith('/i18n/locale') || id.endsWith('/i18n/locale.ts') ? testLocaleId : null;
    },
    load(id) {
      if (id !== testLocaleId) return null;
      return `
        export const t = (text, params) => params
          ? text.replace(/\\{(\\w+)\\}/g, (match, key) => key in params ? String(params[key]) : match)
          : text;
        export const useT = () => t;
      `;
    },
  }],
  server: { middlewareMode: true },
});

try {
  const { AssetMenuDestinations } = await vite.ssrLoadModule(
    '/src/media/AssetMenuDestinations.tsx',
  ) as typeof import('./AssetMenuDestinations');
  const { BlankMediaMenuActions } = await vite.ssrLoadModule(
    '/src/media/MediaPoolOverlays.tsx',
  ) as typeof import('./MediaPoolOverlays');
  const { runAssetDestinationAction } = await vite.ssrLoadModule(
    '/src/media/assetDestination.ts',
  ) as typeof import('./assetDestination');
  const { assetMenuSelectionIds, assetMenuFavoriteValue, batchAssetRename, duplicateAssetName } = await vite.ssrLoadModule(
    '/src/media/assetMenuSelection.ts',
  ) as typeof import('./assetMenuSelection');

  const calls: string[] = [];
  const actions = {
    timeline: () => calls.push('timeline'),
    chat: () => calls.push('chat'),
  };

  runAssetDestinationAction('timeline', actions);
  runAssetDestinationAction('chat', actions);
  assert.deepEqual(calls, ['timeline', 'chat']);
  assert.deepEqual(
    assetMenuSelectionIds('asset-b', new Set(['asset-a', 'asset-b']), ['asset-a', 'asset-b', 'asset-c']),
    ['asset-a', 'asset-b'],
    'Right-clicking a selected asset must keep the entire multi-selection',
  );
  assert.equal(duplicateAssetName('Project asset.mp4', 'copy'), 'Project asset copy.mp4');
  assert.equal(duplicateAssetName('No extension', 'copy'), 'No extension copy');
  assert.deepEqual(
    assetMenuSelectionIds('asset-c', new Set(['asset-a', 'asset-b']), ['asset-a', 'asset-b', 'asset-c']),
    ['asset-c'],
    'Right-clicking an unselected asset must only act on that asset',
  );
  assert.equal(
    assetMenuFavoriteValue([{ favorite: true }, { favorite: false }]),
    true,
    'Batch favorite should favorite all if any one is not favorited',
  );
  assert.equal(
    assetMenuFavoriteValue([{ favorite: true }, { favorite: true }]),
    false,
    'Batch unfavorite only happens when all are favorited',
  );
  assert.deepEqual(
    batchAssetRename([
      { id: 'asset-a', name: 'Original.mp4' },
      { id: 'asset-b', name: 'Cover.png' },
    ], 'Project asset'),
    [
      { id: 'asset-a', name: 'Project asset.mp4' },
      { id: 'asset-b', name: 'Project asset 2.png' },
    ],
    'Batch rename must keep each asset\'s extension and add stable sequence numbers to subsequent assets',
  );

  const markup = renderToStaticMarkup(createElement(AssetMenuDestinations, {
    assetName: 'July 7.mp4',
    onAddTimeline: () => undefined,
    onAddChat: () => undefined,
  }));

  assert.match(markup, /Add to:/);
  assert.match(markup, />Timeline</);
  assert.match(markup, />AI chat</);
  assert.ok(markup.indexOf('>AI chat<') < markup.indexOf('>Timeline<'), 'AI Chat should be on the left and Timeline on the right');
  assert.match(markup, /aria-label="Add July 7.mp4 to timeline"/);
  assert.match(markup, /aria-label="Add July 7.mp4 to AI chat"/);

  const documentMarkup = renderToStaticMarkup(createElement(AssetMenuDestinations, {
    assetName: 'script.md',
    onAddChat: () => undefined,
  }));
  assert.match(documentMarkup, />AI chat</);
  assert.doesNotMatch(documentMarkup, />Timeline</);

  const blankMenuMarkup = renderToStaticMarkup(createElement(BlankMediaMenuActions, {
    clipboardCount: 2,
    visibleCount: 3,
    allVisibleSelected: false,
    view: 'grid',
    sort: 'newest',
    type: 'all',
    onPaste: () => undefined,
    onSelectAll: () => undefined,
    onUpload: () => undefined,
    onSemanticSearch: () => undefined,
    onMobileUpload: () => undefined,
    onCreateFolder: () => undefined,
    onViewToggle: () => undefined,
    onSort: () => undefined,
    onType: () => undefined,
  }));
  assert.match(blankMenuMarkup, /Paste copies \(2\)/);
  assert.match(blankMenuMarkup, />Select all</);
  assert.match(blankMenuMarkup, />Upload media</);
  assert.match(blankMenuMarkup, />Local semantic search</);
  assert.match(blankMenuMarkup, />Upload from phone</);
  assert.match(blankMenuMarkup, />New folder</);
  assert.match(blankMenuMarkup, /aria-label="Sort media"/);
  assert.match(blankMenuMarkup, /aria-label="Filter media"/);

  const overlaySource = await readFile(new URL('./MediaPoolOverlays.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(overlaySource, /className="cc-asset-menu-backdrop"/, 'The asset menu should not use a full-screen overlay that blocks right-clicking another asset directly');
  assert.match(overlaySource, /document\.addEventListener\('pointerdown', closeOutside, true\)/, 'The asset menu should close on outside click');
} finally {
  await vite.close();
}

console.log('asset menu destinations verified');
