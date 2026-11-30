// Audio transcript window guard check: npx tsx src/editor/audio-transcript-guard.verify.ts
// ASR run on non-speech audio (sound effects) invents words: a 3s sting yields "Music" at 24.4s.
// AudioClip plays these words as source windows, so the sound effect gets trimmed to a range with no sound at all;
// everything looks fine on the timeline, yet nothing is audible. The guard has two rules:
//   1) Source window start beyond the media length → drop it
//   2) User deleted no words, yet less than half the clip remains → play the whole clip flat
// When neither applies, behavior is unchanged (real word-by-word deletions still take effect).
import assert from 'node:assert/strict';
import { keptSegments } from '../transcript/edit';
import type { TranscriptWord } from '../transcript/types';
import { audibleTranscriptSegments } from './audioTranscriptGuard';

const fps = 30;
const segmentsOf = (words: TranscriptWord[], deleted: number[] = []) => keptSegments(words, new Set(deleted), fps, 0, {});

// SFX hallucination 1: a 3s (90-frame) sting, ASR gives "Music" 24.42–24.44s → window start is outside the file
{
  const segs = segmentsOf([{ text: 'Music', start: 24420, end: 24440 }]);
  assert.ok(segs[0]!.srcStartFrame >= 90, 'keptSegments does produce an out-of-bounds window (precondition)');
  assert.equal(audibleTranscriptSegments(segs, { durationInFrames: 90, deletedWordCount: 0, sourceDurationInFrames: 90 }), null,
    'Out-of-bounds window → play flat');
}

// SFX hallucination 2: a 1.8s (55-frame) sting with a single fake word inside the file → 15 frames left, less than half
{
  const segs = segmentsOf([{ text: 'Uh', start: 500, end: 1000 }]);
  assert.equal(audibleTranscriptSegments(segs, { durationInFrames: 55, deletedWordCount: 0, sourceDurationInFrames: 55 }), null,
    'Unedited yet most of it swallowed → play flat');
}

const speech: TranscriptWord[] = [
  { text: 'one', start: 0, end: 900 },
  { text: 'two', start: 1000, end: 1900 },
  { text: 'three', start: 2000, end: 2900 },
  { text: 'four', start: 3000, end: 3900 },
];

// Normal speech: transcript covers the whole clip → use the transcript as-is
{
  const segs = segmentsOf(speech);
  assert.deepEqual(audibleTranscriptSegments(segs, { durationInFrames: 118, deletedWordCount: 0, sourceDurationInFrames: 120 }), segs,
    'Full coverage → respect transcript');
}

// Real word deletion: user deleted three words, leaving only a small segment intentionally → use the transcript as usual
{
  const segs = segmentsOf(speech, [1, 2, 3]);
  assert.deepEqual(audibleTranscriptSegments(segs, { durationInFrames: 118, deletedWordCount: 3, sourceDurationInFrames: 120 }), segs,
    'Has deletions → respect transcript');
}

// When media length is unknown, skip the out-of-bounds check (only apply the swallow rule)
{
  const segs = segmentsOf(speech);
  assert.deepEqual(audibleTranscriptSegments(segs, { durationInFrames: 118, deletedWordCount: 0 }), segs, 'Unknown length → no false positive');
}

// Partially out of bounds: keep windows inside the file, drop those outside
{
  const segs = [
    { srcStartFrame: 0, srcEndFrame: 60, fromFrame: 0, durFrames: 60 },
    { srcStartFrame: 733, srcEndFrame: 734, fromFrame: 60, durFrames: 1 },
  ];
  assert.deepEqual(audibleTranscriptSegments(segs, { durationInFrames: 61, deletedWordCount: 0, sourceDurationInFrames: 90 }), [segs[0]],
    'Only drop out-of-bounds windows');
}

console.log('audio-transcript-guard.verify: ok (out-of-bounds drop/swallow plays flat/deleted words as usual/unknown length no false positive/partial out-of-bounds)');
