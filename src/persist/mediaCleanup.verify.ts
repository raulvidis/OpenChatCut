// Pure-logic checks for media cleanup: reference diffing and exclusivity semantics for cascade delete (runs the real flow via in-memory projectStore).
// Run: npx tsx src/persist/mediaCleanup.check.ts (hooked into verify:persist, runs with pretest).
import assert from 'node:assert/strict';
import { collectAllUploadRefs, orphanDocIdsToPurge, unreferencedOf } from './mediaCleanup';
import { createProject, listProjectDocIds, purgeProject } from './projectStore';
import { kvGet, kvSet } from './sharedKv';
import { listVersions, saveVersion } from './versionStore';
import type { ProjectDoc } from '../editor/types';

// ── unreferencedOf: on disk − referenced ──────────────────────────────────────────
{
  const files = [
    { name: 'a.mp4', bytes: 10, mtimeMs: 1 },
    { name: '李白_01_开篇.mp3', bytes: 20, mtimeMs: 2 },
    { name: 'kept.png', bytes: 30, mtimeMs: 3 },
  ];
  const refs = new Set(['/media/uploads/kept.png']);
  const orphans = unreferencedOf(files, refs);
  assert.deepEqual(orphans.map((f) => f.name), ['a.mp4', '李白_01_开篇.mp3'], 'Referenced files are not in the orphan list (Chinese names work as usual)');
  console.log('unreferencedOf: OK');
}

// ── orphanDocIdsToPurge: index health guard ────────────────────────────────────
{
  assert.deepEqual(orphanDocIdsToPurge(new Set(['a']), ['a', 'b']), ['b'], 'Documents not in the index are orphans');
  assert.deepEqual(orphanDocIdsToPurge(new Set(['a']), ['a']), [], 'No orphans when the index is complete');
  assert.deepEqual(orphanDocIdsToPurge(new Set(), []), [], 'Empty library: nothing happens');
  assert.deepEqual(orphanDocIdsToPurge(new Set(), ['a', 'b']), [],
    'Empty index but documents exist = index lost/unreadable; must not purge all projects as orphans');
  console.log('orphanDocIdsToPurge: OK');
}

// ── Reference union + exclusivity check (in-memory projectStore) ────────────────────────────
{
  const doc = (src: string): ProjectDoc => ({
    version: 3,
    assets: [{ id: 'a1', name: 'x', kind: 'video', src, durationInFrames: 30 }],
    mediaFolders: [],
    timelines: [{ id: 'tl1', name: 'Sequence 1', fps: 30, width: 1920, height: 1080, selectedId: null, items: [] } as never],
    activeTimelineId: 'tl1',
  } as never);
  const shared = '/media/uploads/shared.mp4';
  const solo = '/media/uploads/solo.mp4';
  const p1 = await createProject('A', doc(shared));
  const p2 = await createProject('B', doc(shared));
  const p3 = await createProject('C', doc(solo));

  let refs = await collectAllUploadRefs();
  assert.ok(refs.has(shared) && refs.has(solo), 'Union contains all references');

  // After excluding p3, solo is unreferenced → cascade delete should remove it; shared is kept because p2 still exists
  refs = await collectAllUploadRefs(p3.id);
  assert.ok(!refs.has(solo) && refs.has(shared), 'After excluding itself: exclusive ones are exposed, shared ones are still protected');

  // After deleting p1, shared is still referenced by p2
  await purgeProject(p1.id);
  refs = await collectAllUploadRefs();
  assert.ok(refs.has(shared), 'With the copy present, shared asset references are not lost');

  for (const m of [p2, p3]) await purgeProject(m.id);
  assert.equal((await listProjectDocIds()).length, 0, 'Documents cleared after purge');
  console.log('collectAllUploadRefs/cascade semantics: OK');
}

// Snapshots that this build cannot display still own their uploaded media.
{
  const doc: ProjectDoc = {
    version: 3, assets: [], mediaFolders: [],
    timelines: [{ id: 'tl1', name: 'sequence', fps: 30, width: 1920, height: 1080, selectedId: null, items: [] } as never],
    activeTimelineId: 'tl1',
  } as never;
  const project = await createProject('snapshot cleanup safety', doc);
  const futureSrc = '/media/uploads/future-snapshot-only.mp4';
  const snapshots = [{ id: 'future', name: 'newer build', createdAt: 1,
    doc: { ...doc, version: 99, assets: [{ src: futureSrc }] } }];
  await kvSet(`versions:${project.id}`, snapshots);
  assert.deepEqual(await listVersions(project.id), [], 'future versions stay hidden from the display list');
  const spacedSrc = '/media/uploads/readable snapshot only.mp4';
  await saveVersion(project.id, 'readable snapshot', { ...doc, assets: [{ id: 'space', name: 'spaced', kind: 'video', src: spacedSrc, durationInFrames: 30 }] });
  const storedBefore = await kvGet(`versions:${project.id}`);
  const refs = await collectAllUploadRefs();
  assert.ok(refs.has(spacedSrc), 'readable snapshots retain their complete media paths');
  assert.ok(refs.has(futureSrc), 'cleanup protects media owned only by an unreadable snapshot');
  assert.deepEqual(unreferencedOf([{ name: 'future-snapshot-only.mp4', bytes: 1, mtimeMs: 1 }], refs), []);
  assert.deepEqual(await kvGet(`versions:${project.id}`), storedBefore, 'reference collection preserves snapshot bytes');
  assert.ok(!(await collectAllUploadRefs(project.id)).has(futureSrc), 'excluded projects exclude their snapshots too');
  await purgeProject(project.id);
}
console.log('\nmediaCleanup.check: ALL PASSED');
