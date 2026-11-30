import assert from 'node:assert/strict';
import type { MediaAsset } from '../editor/types';
import { matchRelinkFile } from './mediaRelinkMatch';

const file = (name: string, type = ''): File => new File([new Uint8Array([1])], name, { type });

const asset = (name: string, extra: Partial<{ sourceFilename: string; kind: string }> = {}) => ({
  name,
  sourceFilename: extra.sourceFilename,
  kind: (extra.kind ?? 'image') as MediaAsset['kind'],
});

async function main(): Promise<void> {
  // 1. Exact filename match (case-insensitive) wins.
  assert.equal(matchRelinkFile(asset('Star map.png'), [file('Star map.png')])?.name, 'Star map.png');
  assert.equal(matchRelinkFile(asset('Star.png'), [file('star.PNG')])?.name, 'star.PNG');
  // sourceFilename (original file name) is preferred over display name.
  assert.equal(
    matchRelinkFile(asset('Display name', { sourceFilename: 'Original.mp4' }), [file('Original.mp4'), file('Display name.mp4')])?.name,
    'Original.mp4',
  );

  // 2. Stem match bridges extension changes (mp4 → mov) — the #48 report case.
  assert.equal(matchRelinkFile(asset('Dance.mp4', { kind: 'video' }), [file('Dance.mov')])?.name, 'Dance.mov');
  assert.equal(matchRelinkFile(asset('clip.mov', { kind: 'video' }), [file('CLIP.mp4')])?.name, 'CLIP.mp4');

  // 3. Multiple stem candidates: prefer the kind-matching file.
  assert.equal(
    matchRelinkFile(asset('Clip', { kind: 'audio' }), [file('Clip.mp4'), file('Clip.mp3')])?.name,
    'Clip.mp3',
  );
  assert.equal(
    matchRelinkFile(asset('Clip', { kind: 'video' }), [file('Clip.mp4'), file('Clip.mp3')])?.name,
    'Clip.mp4',
  );
  assert.equal(
    matchRelinkFile(asset('Script', { kind: 'document' }), [file('Script.psd'), file('Script.md')])?.name,
    'Script.md',
  );

  // 4. Ambiguous stems with no kind match → null (no silent wrong relink).
  assert.equal(matchRelinkFile(asset('Clip', { kind: 'image' }), [file('Clip.mp4'), file('Clip.mp3')]), null);

  // 5. No name / no match → null.
  assert.equal(matchRelinkFile(asset(''), [file('x.png')]), null);
  assert.equal(matchRelinkFile(asset('Missing.png'), [file('Other.png')]), null);

  // 6. Exact match beats stem match even when stems collide.
  assert.equal(
    matchRelinkFile(asset('a.png'), [file('a.png'), file('a.jpg')])?.name,
    'a.png',
  );

  console.log('mediaRelinkMatch.verify: all assertions passed');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
