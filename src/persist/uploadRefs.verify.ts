// Runnable check: `npx tsx src/persist/uploadRefs.verify.ts`.
// Asset reference inventory is the basis for deleting files. Missing one means deleting assets that the user is still using. Here are two things to verify:
// ① denoisedSrc (the product of isolate_voice, directly linked to the path without creating the asset) must be counted as a reference;
// ② When the project document cannot be read, it degenerates into scanning the original bytes instead of treating it as a "zero reference".
import assert from 'node:assert/strict';
import { collectUploadSrcs, rawUploadSrcs } from './projectTransfer';
import type { ProjectDoc } from '../editor/types';

const docOf = (items: unknown[], assets: unknown[] = []): ProjectDoc => ({
  version: 3, assets, mediaFolders: [], activeTimelineId: 'tl1',
  timelines: [{
    id: 'tl1', name: 'main', order: 0, fps: 30, width: 1920, height: 1080, selectedId: null,
    tracks: { A1: { kind: 'audio' } }, trackOrder: ['A1'], items,
  }],
} as unknown as ProjectDoc);

// ── denoisedSrc must be counted as a reference ──
{
  const doc = docOf(
    [{ id: 'a', track: 'A1', startFrame: 0, durationInFrames: 30, kind: 'audio', name: 'a', src: '/media/uploads/raw.wav', denoisedSrc: '/media/uploads/clean.wav' }],
    [{ id: 'as1', name: 'raw', kind: 'audio', src: '/media/uploads/raw.wav', durationInFrames: 30 }],
  );
  const refs = collectUploadSrcs(doc);
  assert.ok(refs.includes('/media/uploads/raw.wav'), 'Source asset');
  assert.ok(
    refs.includes('/media/uploads/clean.wav'),
    'isolate_voice output exists only as denoisedSrc; missing it would make cleanup delete the audio track being played',
  );
  assert.equal(new Set(refs).size, refs.length, 'No duplicates');
}

// ── Original bytes that cannot be read: still need to fish out the reference ──
{
  // The version is newer than the local machine → migrateProjectDoc returns null, but the project is not broken at all
  const future = {
    version: 999, assets: [{ src: '/media/uploads/a.mp4' }], mediaFolders: [],
    activeTimelineId: 'tl1',
    timelines: [{ id: 'tl1', items: [{ src: '/media/uploads/b.wav', denoisedSrc: '/media/uploads/c.wav' }] }],
  };
  const refs = rawUploadSrcs(future).sort();
  assert.deepEqual(refs, ['/media/uploads/a.mp4', '/media/uploads/b.wav', '/media/uploads/c.wav']);
}

// ── Boundaries: null value, illegal name, query string, repetition ──
{
  assert.deepEqual(rawUploadSrcs(null), []);
  assert.deepEqual(rawUploadSrcs(undefined), []);
  assert.deepEqual(rawUploadSrcs({}), []);
  assert.deepEqual(rawUploadSrcs('/media/uploads/x.mp4"'), ['/media/uploads/x.mp4'], 'Plain strings can be scanned too');
  assert.deepEqual(
    rawUploadSrcs({ a: '/media/uploads/dup.mp4', b: '/media/uploads/dup.mp4' }),
    ['/media/uploads/dup.mp4'],
    'The same file is counted once',
  );
  assert.deepEqual(
    rawUploadSrcs({ a: '/media/uploads/.hidden', b: '/media/uploads/ok.mp4' }),
    ['/media/uploads/ok.mp4'],
    'Names starting with a dot are invalid and not treated as references',
  );
  assert.deepEqual(
    rawUploadSrcs({ a: '/media/uploads/f.mp4?v=2' }),
    ['/media/uploads/f.mp4'],
    'Query strings are excluded from the filename',
  );
  // Circular reference: If it cannot be scanned, it will return empty, and the caller will handle it as unknown (instead of throwing an exception and causing the entire cleanup to hang up)
  const cyclic: Record<string, unknown> = { src: '/media/uploads/z.mp4' };
  cyclic.self = cyclic;
  assert.deepEqual(rawUploadSrcs(cyclic), []);
}

// ── It is better to keep more than delete by mistake: the original scan is a superset of collectUploadSrcs ──
{
  const doc = docOf(
    [{ id: 'a', track: 'A1', startFrame: 0, durationInFrames: 30, kind: 'audio', name: 'a', src: '/media/uploads/raw.wav', denoisedSrc: '/media/uploads/clean.wav' }],
    [{ id: 'as1', name: 'raw', kind: 'audio', src: '/media/uploads/raw.wav', durationInFrames: 30 }],
  );
  const raw = new Set(rawUploadSrcs(doc));
  for (const src of collectUploadSrcs(doc)) {
    assert.ok(raw.has(src), `Raw scan missed ${src}; the degraded path would be more dangerous than the normal path`);
  }
}

console.log('uploadRefs.verify: ok (denoisedSrc counted/raw bytes scanned when unreadable/boundaries/superset relation)');
