// Word edit engine window (trim window) check: npx tsx src/transcript/edit.check.ts
// fps=10, words laid out per second, frames = seconds x 10, easy to verify by eye.
import assert from 'node:assert';
import { editedFrames, itemWindow, keptSegments, keptWordIndices, mediaWindowKeptIndices, mediaWindowWords, retimeWords } from './edit';
import type { TranscriptWord } from './types';

const FPS = 10;
const W: TranscriptWord[] = [
  { text: 'a', start: 0, end: 1000 },     // f0-10
  { text: 'b', start: 1000, end: 2000 },  // f10-20
  { text: 'c', start: 3000, end: 4000 },  // f30-40 (preceded by a 1s pause)
  { text: 'd', start: 4000, end: 5000 },  // f40-50
];
const none = new Set<number>();

// ── Regression red line: behavior without window unchanged ──────────────────────────────────────────────
{
  const segs = keptSegments(W, none, FPS, 0);
  assert.deepEqual(segs, [{ srcStartFrame: 0, srcEndFrame: 50, fromFrame: 0, durFrames: 50 }]);
  assert.equal(editedFrames(W, none, FPS), 50);
  assert.deepEqual(keptWordIndices(W, none, FPS), [0, 1, 2, 3]);
  assert.equal(retimeWords(W, none, FPS, 0).length, 4);
}

// ── Window identity: [0, full length) matches no window ─────────────────────────────────────
{
  const segs = keptSegments(W, none, FPS, 0, { window: { startFrame: 0, durFrames: 50 } });
  assert.deepEqual(segs, [{ srcStartFrame: 0, srcEndFrame: 50, fromFrame: 0, durFrames: 50 }]);
}

// ── Left trim 15 frames: head segment cut, word a disappears, b clamped to window start ─────────────────────
{
  const opts = { window: { startFrame: 15, durFrames: 35 } };
  const segs = keptSegments(W, none, FPS, 100, opts); // offset 100 verifies the re-packing base
  assert.deepEqual(segs, [{ srcStartFrame: 15, srcEndFrame: 50, fromFrame: 100, durFrames: 35 }]);
  assert.deepEqual(keptWordIndices(W, none, FPS, opts), [1, 2, 3], 'Word a outside the window does not survive');
  const words = retimeWords(W, none, FPS, 100, opts);
  assert.equal(words.length, 3);
  assert.equal(words[0].text, 'b');
  assert.equal(Math.round(words[0].start), 100 / FPS * 1000, 'b clamped to clip start');
}

// ── Right trim: tail segment cut, d disappears, c shortened ────────────────────────────────────────
{
  const opts = { window: { startFrame: 0, durFrames: 35 } };
  const segs = keptSegments(W, none, FPS, 0, opts);
  assert.deepEqual(segs, [{ srcStartFrame: 0, srcEndFrame: 35, fromFrame: 0, durFrames: 35 }]);
  assert.deepEqual(keptWordIndices(W, none, FPS, opts), [0, 1, 2]);
}

// ── Middle window: both ends cut ────────────────────────────────────────────────────
{
  const opts = { window: { startFrame: 15, durFrames: 20 } }; // [15,35)
  assert.deepEqual(keptWordIndices(W, none, FPS, opts), [1, 2]);
}

// ── Deleted word + window spanning segments: each segment cut separately and re-packed ─────────────────────────────────
{
  const del = new Set([1]); // Delete b → seg1 [0,10) + seg2 [30,50), stream length 30
  const base = keptSegments(W, del, FPS, 0);
  assert.deepEqual(base, [
    { srcStartFrame: 0, srcEndFrame: 10, fromFrame: 0, durFrames: 10 },
    { srcStartFrame: 30, srcEndFrame: 50, fromFrame: 10, durFrames: 20 },
  ]);
  const segs = keptSegments(W, del, FPS, 0, { window: { startFrame: 5, durFrames: 20 } }); // [5,25)
  assert.deepEqual(segs, [
    { srcStartFrame: 5, srcEndFrame: 10, fromFrame: 0, durFrames: 5 },   // Seg1 head cut
    { srcStartFrame: 30, srcEndFrame: 45, fromFrame: 5, durFrames: 15 }, // Seg2 tail cut, packed right after
  ]);
}

// ── Out-of-range window self-heals: beyond stream length → empty; editedFrames floor of 1 ─────────────────────
{
  const segs = keptSegments(W, none, FPS, 0, { window: { startFrame: 60, durFrames: 10 } });
  assert.equal(segs.length, 0);
  assert.equal(editedFrames(W, none, FPS, { window: { startFrame: 60, durFrames: 10 } }), 1);
}

// ── itemWindow: only audio produces a window (video's srcInFrame has media-frame semantics) ────
{
  assert.deepEqual(itemWindow({ kind: 'audio', srcInFrame: 15, durationInFrames: 35 }), { startFrame: 15, durFrames: 35 });
  assert.equal(itemWindow({ kind: 'video', srcInFrame: 15, durationInFrames: 35 }), undefined);
  assert.deepEqual(itemWindow({ kind: 'audio', durationInFrames: 50 }), { startFrame: 0, durFrames: 50 });
}

// ── video media window projection (fix for A/V desync caught by long-to-short e2e) ────────────────────
// video plays continuously over [srcIn, srcIn+dur×rate), captions project directly by media frame; audible means shown:
// transcript word deletions are neither re-packed nor hidden (otherwise the window start would show "someone speaking with no captions").
{
  const s = (sec: number): number => sec * 1000; // ms; frame = sec×FPS
  const W: TranscriptWord[] = [
    { text: 'a', start: s(0), end: s(1) },   // frames 0×FPS-1×FPS (outside window)
    { text: 'b', start: s(7), end: s(8) },   // 7×FPS-8×FPS
    { text: 'c', start: s(12), end: s(13) }, // 12×FPS-13×FPS
    { text: 'd', start: s(20), end: s(21) }, // outside window (when rate=1)
  ];
  const item = { startFrame: 10, durationInFrames: 12 * FPS, srcInFrame: 6 * FPS }; // window [6s,18s)
  const out = mediaWindowWords(W, FPS, item);
  assert.deepEqual(out.map((w) => w.text), ['b', 'c'], 'b/c inside window, a/d outside');
  assert.equal(Math.round(out[0].start), Math.round(((10 + 1 * FPS) / FPS) * 1000), 'b lands at startFrame+1s');
  assert.equal(Math.round(out[1].start), Math.round(((10 + 6 * FPS) / FPS) * 1000), 'c offset 6s');
  // indices map one-to-one to words (wordOverrides keys)
  assert.deepEqual(mediaWindowKeptIndices(W, FPS, item), [1, 2]);
  // 2x speed: window [6s, 6s+12s×2)=[6s,30s) → d is included too, timeline positions halved
  const fast = { startFrame: 0, durationInFrames: 12 * FPS, srcInFrame: 6 * FPS, playbackRate: 2 };
  const outFast = mediaWindowWords(W, FPS, fast);
  assert.deepEqual(outFast.map((w) => w.text), ['b', 'c', 'd']);
  assert.equal(Math.round(outFast[2].start), Math.round(((20 - 6) / 2) * 1000), 'With speed change, media frame delta is divided by rate');
}

// ── Zero-length words: srcEndFrame must be strictly greater than srcStartFrame ────────────────────────
// ASR can produce words with start === end (or two timestamps rounding to the same frame). If srcEndFrame
// equals srcStartFrame, the segment renders with trimBefore === trimAfter, and Remotion's
// <Audio> throws outright ("trimAfter prop must be greater than trimBefore prop"),
// unmounting the whole preview composition: black screen, no sound, while transport controls still show "playing".
{
  const zero: TranscriptWord[] = [
    { text: 'Music', start: 24420, end: 24440 }, // at fps=30 both ends are f733
  ];
  for (const fps of [30, FPS]) {
    const segs = keptSegments(zero, none, fps, 0);
    assert.equal(segs.length, 1);
    assert.ok(segs[0]!.srcEndFrame > segs[0]!.srcStartFrame, `Zero-length word must keep at least one frame (fps=${fps})`);
    assert.equal(segs[0]!.durFrames, segs[0]!.srcEndFrame - segs[0]!.srcStartFrame);
  }
  // Also applies to the edge case start === end
  const exact = keptSegments([{ text: 'x', start: 500, end: 500 }], none, FPS, 0);
  assert.ok(exact[0]!.srcEndFrame > exact[0]!.srcStartFrame, 'start === end must also keep one frame');
}

console.log('edit.check: ok (no-window regression/identity/left trim/right trim/middle/deleted words across segments/out-of-range self-heal/itemWindow kind gate/video media window projection/zero-length words)');
