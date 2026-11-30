// Content-aware segmentation assertions: (1) prefer breaking at Chinese punctuation (2) modal particles never start a line (3) never split off the particle "de"
// (4) orphan-word penalty (5) prefer breaking at English sentence ends (6) without opts, paginate is byte-identical to the old version (regression).
// Expected values are all derived by hand from segmenter.ts rules; run: npx tsx src/captions/segmenter.check.ts
import assert from 'node:assert/strict';
import { scoreLatinBreaks, segmentWords } from './segmenter';
import type { CaptionPage } from './types';
import { paginate } from './types';
import type { TranscriptWord } from '../transcript/types';

const S = (texts: string[]) => texts.map((text) => ({ text }));
const W = (texts: string[], gapMs = 10, durMs = 90): TranscriptWord[] =>
  texts.map((text, i) => ({ text, start: i * (durMs + gapMs), end: i * (durMs + gapMs) + durMs }));
const pageTexts = (pages: CaptionPage[]) => pages.map((p) => p.words.map((w) => w.text).join(''));

// ── (1) Prefer breaking at Chinese period/comma (oHe: 。->100 / ，->80 beat the budget-limit position) ──────────────
{
  const words = S(['今天', '天气', '真好。', '我们', '一起', '去', '公园']);
  // Character budget hits the limit at "yiqi", falls back to the period break -> breaks after "zhen hao."
  assert.deepEqual(segmentWords(words, { wordsPerPage: 50, maxCharsPerLine: 20 }), [0, 3]);

  const comma = S(['我说，', '大家', '都', '要', '来', '我家', '吃饭']);
  assert.deepEqual(segmentWords(comma, { wordsPerPage: 50, maxCharsPerLine: 20 }), [0, 1]);
}

// ── (2) Modal particles (ne/ma/a) never start a line ─────────────────────────────────────────────
{
  // ne: the aHe modal-particle break (60) makes the page break after "ne", not at the budget limit
  const ne = S(['你', '在', '想', '什么', '呢', '明天', '我们', '出发']);
  const starts = segmentWords(ne, { wordsPerPage: 50, maxCharsPerLine: 20 });
  assert.deepEqual(starts, [0, 5]); // Page 2 starts at "mingtian"; "ne" stays at the end of page 1
  // ma: mA orphan-word down-weighting (ma/le in Q9) rejects all adjacent breaks
  const ma = S(['你', '吃', '了', '吗', '我们', '走']);
  const maStarts = segmentWords(ma, { wordsPerPage: 50, maxCharsPerLine: 8 });
  assert.ok(!maStarts.includes(2) && !maStarts.includes(3), 'particles "le"/"ma" must not start a page');
  for (const st of maStarts) assert.ok(!['了', '吗', '呢', '啊'].includes(Array.from(ma[st].text)[0]), 'modal particle at page start');
  for (const st of starts) assert.ok(!['了', '吗', '呢', '啊'].includes(Array.from(ne[st].text)[0]), 'modal particle at page start');
  // FHe line-start particle pullback: page 2 first word "liaojie" starts with G9e char "le" -> pull the previous page last word fine into this page
  const pull = S(['OK', 'fine', '了解', '一下', '吧']);
  assert.deepEqual(segmentWords(pull, { wordsPerPage: 50, maxCharsPerLine: 15 }), [0, 1]);
}

// ── (3) Structural particle "de" stays with the preceding word (mA: de in Q9 -> breaks on both sides down-weighted by 30) ──────────
{
  const words = S(['我', '买', '的', '苹果', '很', '好吃', '非常', '新鲜']);
  const starts = segmentWords(words, { wordsPerPage: 50, maxCharsPerLine: 10 });
  assert.deepEqual(starts, [0, 4, 7]);
  assert.ok(!starts.includes(2), 'particle "de" must not start a page (mai|de not split)');
  assert.ok(!starts.includes(3), 'particle "de" must not dangle at page end (de|pingguo not split)');
}

// ── (4) Orphan-word penalty: don't leave 1-2 function words alone at the end (U9e quantifier-of/trailing + cP down-weighting) ──
{
  const words = S(['We', 'learned', 'quite', 'a', 'lot', 'of', 'things', 'today']);
  const starts = segmentWords(words, { wordsPerPage: 50, maxCharsPerLine: 30 });
  // Limit hit at things; breaks around a/lot/of all risk orphans -> fall back to breaking after quite
  assert.deepEqual(starts, [0, 3]);
  const pages = [words.slice(0, 3), words.slice(3)].map((ws) => ws.map((w) => w.text));
  assert.equal(pages[0].join(' '), 'We learned quite');
  assert.equal(pages[1].join(' '), 'a lot of things today');
  for (let i = 0; i < starts.length; i++) {
    const end = (starts[i + 1] ?? words.length) - 1;
    assert.notEqual(words[end].text, 'of', 'page must not end with a dangling of');
  }
}

// ── (5) Pure English: prefer breaking at sentence-ending . (z9e 100 + sentence end +30 = 130) ─────────────────────────
{
  const words = S(['I', 'like', 'it.', 'Because', 'it', 'works', 'well', 'today']);
  assert.deepEqual(segmentWords(words, { wordsPerPage: 50, maxCharsPerLine: 30 }), [0, 3]);
  // Hitting the word-count budget also uses scored fallback (task spec, see deviation 2 in segmenter.ts header comment)
  assert.deepEqual(segmentWords(S(['I', 'like', 'it.', 'Because', 'it', 'works']), { wordsPerPage: 4 }), [0, 3]);
  // H9e scorer itself: sentence-final word scores 100+30
  const top = scoreLatinBreaks('We had fun. So it goes')[0];
  assert.equal(top.score, 130);
  assert.equal(top.position, 'We had fun.'.length);
}

// ── Misc semantics: punctuation words don't start a page / M1e CJK ignores word budget / edge cases ───────────────────────
{
  const starts = segmentWords(S(['Hello', 'world', '!', 'again', 'now', 'yes', 'more']), { wordsPerPage: 2 });
  assert.deepEqual(starts, [0, 3, 5]); // 「!」 follows world onto page 1, doesn't start a page
  // M1e semantics: CJK-dominant + character budget given -> wordsPerPage cleared
  assert.deepEqual(segmentWords(S(['onetwo', '三四', '五六', '七八']), { wordsPerPage: 2, maxCharsPerLine: 100 }), [0]);
  assert.deepEqual(segmentWords(S(['aa', 'bb', 'cc', 'dd']), { wordsPerPage: 2, maxCharsPerLine: 100 }), [0, 2]);
  assert.deepEqual(segmentWords([], { wordsPerPage: 6 }), []);
  assert.deepEqual(segmentWords(S(['hi']), { wordsPerPage: 1, maxCharsPerLine: 1 }), [0]);
}

// ── paginate integration: maxCharsPerLine goes through segmenter (budget x visible lines); forceBreak still highest priority ──
{
  const cn = W(['今天', '天气', '真好。', '我们', '一起', '去', '公园']);
  // 20 chars/line × CAPTION_MAX_VISUAL_LINES(2) = 40 chars — the 12-char sentence fits one page.
  assert.deepEqual(pageTexts(paginate(cn, 'phrase', 50, undefined, 20)), ['今天天气真好。我们一起去公园']);
  const forced = paginate(cn, 'phrase', 50, new Set([5]), 20);
  assert.deepEqual(pageTexts(forced), ['今天天气真好。我们一起', '去公园']);
  assert.equal(forced[1].words[0].text, '去'); // A forced break always starts a new page
  // word pacing is unaffected by maxCharsPerLine
  assert.equal(paginate(cn, 'word', 6, undefined, 20).length, cn.length);
}

// ── (6) Regression: without maxCharsPerLine, paginate behaves like the old version ────────────────────
{
  // flush on a full 6-word page
  const plain = W(['aa', 'bb', 'cc', 'dd', 'ee', 'ff', 'gg', 'hh']);
  assert.deepEqual(paginate(plain, 'phrase').map((p) => p.words.length), [6, 2]);
  // When the page isn't full, content-aware segmentation no longer hard-splits at sentence-ending punctuation (fits on one page)
  assert.deepEqual(paginate(W(['Hi', 'there.', 'Big', 'day']), 'phrase').map((p) => p.words.length), [4]);
  // Long pauses are high-priority breaks but only used when splitting at the budget limit (a 4-word clause doesn't hit it -> single page)
  const gap: TranscriptWord[] = [
    { text: 'a', start: 0, end: 100 }, { text: 'b', start: 110, end: 200 },
    { text: 'c', start: 1000, end: 1100 }, { text: 'd', start: 1110, end: 1200 },
  ];
  assert.deepEqual(paginate(gap, 'phrase').map((p) => p.words.length), [4]);
  // forceBreak
  assert.deepEqual(paginate(W(['aa', 'bb', 'cc', 'dd']), 'phrase', 6, new Set([2])).map((p) => p.words.length), [2, 2]);
  // Page timestamp fields
  const pages = paginate(plain, 'phrase');
  assert.equal(pages[0].start, plain[0].start);
  assert.equal(pages[0].end, plain[5].end);
  assert.equal(pages[1].start, plain[6].start);
}

console.log('segmenter.check: ok');
