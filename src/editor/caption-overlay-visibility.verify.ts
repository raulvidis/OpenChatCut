// Caption overlay visibility check: npx tsx src/editor/caption-overlay-visibility.verify.ts
// The toolbar (CC button) and render layer must use the same rule for the default when captionsHidden is unset.
// They used to decide separately: the render layer only checked "has an enabled caption track", while the toolbar also checked "text/MG clips exist".
// So after turning off the caption track, MGs with text or color props were silently hidden on screen, while the CC button still showed
// "on" — users only saw the MG disappear, with no hint pointing to captions.
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { captionOverlayVisible } from './timelineTypes';
import type { TimelineState } from './timelineTypes';

const base = (over: Partial<TimelineState> = {}): TimelineState => ({
  id: 'tl', name: 't', fps: 30, width: 1920, height: 1080, items: [], tracks: {}, ...over,
} as TimelineState);

const mg = { id: 'i1', track: 'V2', kind: 'motion-graphic', startFrame: 0, durationInFrames: 30, name: 'badge' } as TimelineState['items'][number];
const captionTrack = (enabled: boolean) => ({
  C1: {
    kind: 'caption',
    captions: { enabled, template: 'bubble-pop', pacing: 'phrase', sources: [], sourceMode: 'item', bilingual: false },
  },
} as unknown as TimelineState['tracks']);

// ── Explicit toggle always wins ─────────────────────────────────────────────
assert.equal(captionOverlayVisible(base({ captionsHidden: true, items: [mg] })), false, 'Explicitly hidden');
assert.equal(captionOverlayVisible(base({ captionsHidden: false, tracks: captionTrack(false) })), true, 'Explicitly shown');

// ── Regression red line: caption track off + MG present → still visible ──────
assert.equal(
  captionOverlayVisible(base({ tracks: captionTrack(false), items: [mg] })),
  true,
  'Turning off the caption track must not also hide MGs (the production bug described at the top of this file)',
);

// ── Other default branches ──────────────────────────────────────────────────
assert.equal(captionOverlayVisible(base({ tracks: captionTrack(true) })), true, 'Has an enabled caption track');
assert.equal(captionOverlayVisible(base({ tracks: captionTrack(false) })), false, 'Neither captions nor text/MG clips');

// ── Both call sites must use this helper, no more inlining their own ─────────
for (const file of ['./TimelineComposition.tsx', '../components/timeline/useTimelineController.ts']) {
  const source = readFileSync(new URL(file, import.meta.url), 'utf8');
  assert.match(source, /captionOverlayVisible\(state\)/, `${file} must call the shared helper`);
  assert.doesNotMatch(
    source,
    /captionsHidden === undefined &&/,
    `${file} must not inline its own captionsHidden fallback rule`,
  );
}

console.log('caption-overlay-visibility.verify: ok (explicit toggle/track off does not hide MG/default branches/both sides share helper)');
