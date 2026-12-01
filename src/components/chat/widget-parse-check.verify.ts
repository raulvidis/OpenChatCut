// Runnable self-check: `npx tsx src/components/chat/widget-parse.check.ts`
// Covers widget samples + formatWidgetAnswer answer assembly + tolerance of malformed widgets.
import assert from 'node:assert';
import {
  parseWidgets, formatWidgetAnswer,
  type FormMulti, type FormRichChoice, type FormSingle,
} from './widget-parse';

const REAL_EXAMPLE = `好的！在开始制作之前，我需要了解几个关键信息：

<widget>
  <form-single id="duration" label="视频时长大概多少？" options="60s|约1分钟,180s|约3分钟,300s|约5分钟" allow_other="false"/>
  <form-single id="ratio" label="视频画幅比例" options="16:9|横屏 16:9,9:16|竖屏 9:16,1:1|方形"/>
  <form-multi id="content" label="想重点涵盖哪些内容？（多选）" options="生平经历,代表诗作赏析,历史背景与时代"/>
  <form-visual id="voiceId" label="选择一个配音音色：" required="true">
    <visual-option value="ruyayichen" name="儒雅逸辰" media="/voice-samples/doubao-ruyayichen.mp3" aspect-ratio="16:5" summary="男 / 年轻 / 儒雅飘逸"/>
    <visual-option value="morgan" name="Morgan" media="/voice-samples/x.mp3" summary="..."/>
  </form-visual>
</widget>`;

// ---- Section order + field parsing ----
const segs = parseWidgets(REAL_EXAMPLE);
assert.strictEqual(segs.length, 2, 'segment count should be 2 (text + widget)');
assert.strictEqual(segs[0].type, 'text');
assert.ok(segs[0].type === 'text' && segs[0].text.includes('好的！在开始制作之前'));
assert.strictEqual(segs[1].type, 'widget');
assert.ok(segs[1].type === 'widget');
const fields = segs[1].type === 'widget' ? segs[1].fields : [];
assert.strictEqual(fields.length, 4, 'should parse 4 fields');

const [duration, ratio, content, voiceId] = fields as [
  FormSingle,
  FormSingle,
  FormMulti,
  FormRichChoice,
];

assert.strictEqual(duration.kind, 'single');
assert.strictEqual(duration.id, 'duration');
assert.strictEqual(duration.label, '视频时长大概多少？');
assert.strictEqual(duration.allowOther, false);
assert.deepStrictEqual(duration.options, [
  { value: '60s', display: '约1分钟' },
  { value: '180s', display: '约3分钟' },
  { value: '300s', display: '约5分钟' },
]);

assert.strictEqual(ratio.kind, 'single');
assert.strictEqual(ratio.allowOther, false, 'allow_other should default to false');
assert.deepStrictEqual(ratio.options, [
  { value: '16:9', display: '横屏 16:9' },
  { value: '9:16', display: '竖屏 9:16' },
  { value: '1:1', display: '方形' },
]);

assert.strictEqual(content.kind, 'multi');
assert.deepStrictEqual(content.options, [
  { value: '生平经历', display: '生平经历' },
  { value: '代表诗作赏析', display: '代表诗作赏析' },
  { value: '历史背景与时代', display: '历史背景与时代' },
]);

assert.strictEqual(voiceId.kind, 'visual');
assert.strictEqual(voiceId.required, true);
assert.strictEqual(voiceId.options.length, 2);
assert.deepStrictEqual(voiceId.options[0], {
  value: 'ruyayichen',
  name: '儒雅逸辰',
  media: '/voice-samples/doubao-ruyayichen.mp3',
  description: '男 / 年轻 / 儒雅飘逸',
  aspectRatio: '16:5',
  submitPrompt: undefined,
});
assert.deepStrictEqual(voiceId.options[1], {
  value: 'morgan',
  name: 'Morgan',
  media: '/voice-samples/x.mp3',
  description: '...',
  aspectRatio: undefined,
  submitPrompt: undefined,
});

// ---- formatWidgetAnswer ----
const answer = formatWidgetAnswer(fields, {
  duration: '180s',
  ratio: '16:9',
  content: ['生平经历', '代表诗作赏析'],
  voiceId: 'ruyayichen',
});
assert.strictEqual(
  answer,
  ['- 视频时长大概多少？: 约3分钟', '- 视频画幅比例: 横屏 16:9', '- 想重点涵盖哪些内容？（多选）: 生平经历, 代表诗作赏析', '- 选择一个配音音色：: 儒雅逸辰'].join('\n'),
);

// Unanswered fields should be skipped; allow_other free text should be displayed verbatim
const partial = formatWidgetAnswer(fields, { duration: '自定义两分钟' });
assert.strictEqual(partial, '- 视频时长大概多少？: 自定义两分钟');

// ---- Plain text without a widget: returned whole, unchanged ----
const plain = parseWidgets('这是一句普通回复，没有表单。');
assert.strictEqual(plain.length, 1);
assert.deepStrictEqual(plain[0], { type: 'text', text: '这是一句普通回复，没有表单。' });

// ---- Malformed widget: when no fields parse, strip the markup without throwing (no markup left from untrusted model output) ----
const malformed = '前面的话<widget><form-single id="x"/></widget>后面的话';
assert.doesNotThrow(() => parseWidgets(malformed));
const malformedSegs = parseWidgets(malformed);
assert.strictEqual(malformedSegs.length, 2);
assert.deepStrictEqual(malformedSegs[0], { type: 'text', text: '前面的话' });
assert.deepStrictEqual(malformedSegs[1], { type: 'text', text: '后面的话' });

// ---- Empty widget (no fields) is stripped too, no markup left ----
const empty = '<widget></widget>';
assert.doesNotThrow(() => parseWidgets(empty));
assert.deepStrictEqual(parseWidgets(empty), []);

console.log('widget-parse.check: ok');
