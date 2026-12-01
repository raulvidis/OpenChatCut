import assert from 'node:assert';
import type { ModelMessage } from 'ai';
import { createRunWithCapability, flushRunPersistence, MAX_SERVER_EVENT_BYTES } from './store';
import { executeServerMuseTurn, museMessageSeparator, turnActivity, turnTimeoutReason, type ServerMuseTurnDeps } from './muse-turn';
import { ToolActivation } from '../../src/agent/tool-activation';
import { TOOL_SCHEMAS } from '../../src/agent/tools';
import type { AgentToolSchema } from '../../src/agent/tool-schema';
import type { MuseTurnRequest, MuseTurnStreamEvent } from '../../shared/muse-agent';
import { resetMuseSessionsForTest } from '../muse/resume-store';
import type { ServerRun } from './store-types';
import { ToolFailureTracker } from '../../src/agent/toolFailure';
import { createAcceptanceLoop } from './acceptance-loop';

const searchMediaSchema = TOOL_SCHEMAS.find((schema) => schema.name === 'search_media')!;

// -- museMessageSeparator unit checks -----------------------------------------
assert.equal(museMessageSeparator(''), '');
assert.equal(museMessageSeparator('hello'), '\n\n');
assert.equal(museMessageSeparator('hello\n'), '\n');
assert.equal(museMessageSeparator('hello\n\n'), '');

function makeRun(): ServerRun {
  return createRunWithCapability({
    projectId: 'muse-verify-project',
    sessionGeneration: 'gen-1',
    backend: 'muse',
    provider: 'meta',
    model: 'muse-wonder-1.0',
  }).run;
}

function makeInput(run: ServerRun) {
  const activation = {
    current: new ToolActivation(TOOL_SCHEMAS, [], [searchMediaSchema.name]),
    tail: Promise.resolve(),
    followupText: null,
    toolFailures: new ToolFailureTracker(),
    acceptance: createAcceptanceLoop(false, 3),
  };
  const messages: ModelMessage[] = [{ role: 'user', content: 'Find media.' }];
  return {
    run,
    messages,
    instructions: 'You are a video editor agent.',
    schemas: [searchMediaSchema] as readonly AgentToolSchema[],
    model: 'muse-wonder-1.0',
    askOnly: false,
    projectId: 'muse-verify-project',
    maxInputTokens: 1_000_000,
    maxOutputTokens: 32_768,
    contextWindowTokens: 1_000_000,
    contextWindowEstimated: false,
    signal: new AbortController().signal,
    activation,
    requestIndex: 1,
  };
}

function sequence(events: readonly MuseTurnStreamEvent[]): ServerMuseTurnDeps {
  return {
    runTurn: async (_request, emit) => {
      for (const event of events) emit(event);
    },
  };
}

// ── Text-only turn ────────────────────────────────────────────────────────────
{
  const run = makeRun();
  const input = makeInput(run);
  const deps = sequence([
    { type: 'session', sessionId: 'sess-1' },
    { type: 'text-delta', delta: 'I found ' },
    { type: 'thinking-delta', delta: 'checking clip boundaries' },
    { type: 'text-delta', delta: 'the clips.' },
    { type: 'done' },
  ]);
  const outcome = await executeServerMuseTurn(input, deps);
  assert.equal(outcome.text, 'I found the clips.', 'text is collected across deltas');
  assert.equal(outcome.continued, false, 'no tool calls means no continuation');
  assert.deepEqual(
    outcome.messages.map((message) => message.role),
    ['user', 'assistant'],
    'messages rebuild as user + assistant text',
  );
  await flushRunPersistence(run);
  const textEnd = run.events.find((event) => event.type === 'text-end');
  assert.ok(textEnd, 'text-end event is pushed');
  const thinking = run.events
    .filter((event) => event.type === 'thinking-delta')
    .map((event) => {
      const data = event.data;
      return data && typeof data === 'object' && 'text' in data && typeof data.text === 'string'
        ? data.text
        : '';
    })
    .join('');
  assert.equal(thinking, 'checking clip boundaries', 'muse thinking-delta reaches run events');
}

// ── Tool turn: display events only, no browser bridge ─────────────────────────
{
  const run = makeRun();
  const input = makeInput(run);
  const deps: ServerMuseTurnDeps = {
    runTurn: async (_request, emit) => {
      emit({ type: 'text-delta', delta: 'Checking the pool.' });
      emit({
        type: 'tool-start',
        callId: 'call-1',
        name: 'mcp__openchatcut-builtin__search_media',
        args: { query: 'clips' },
      });
      emit({
        type: 'tool-end',
        callId: 'call-1',
        name: 'mcp__openchatcut-builtin__search_media',
        args: { query: 'clips' },
        result: { items: [{ name: 'a.mp4' }] },
        success: true,
      });
      emit({ type: 'text-delta', delta: ' Done.' });
      emit({ type: 'done' });
    },
  };
  const outcome = await executeServerMuseTurn(input, deps);
  assert.equal(outcome.text, 'Checking the pool. Done.', 'text spans the tool call');
  assert.equal(outcome.continued, false);
  await flushRunPersistence(run);
  const request = run.events.find((event) => event.type === 'tool-request');
  assert.equal(request, undefined, 'muse must never ask the browser to execute a tool');
  const result = run.events.find((event) => event.type === 'tool-result');
  assert.ok(result, 'tool-end is surfaced as a display tool-result event');
  const resultData = result!.data as { toolCallId: string; toolName: string; result?: unknown };
  assert.equal(resultData.toolCallId, 'call-1');
  assert.equal(resultData.toolName, 'mcp__openchatcut-builtin__search_media');
  assert.deepEqual(resultData.result, { items: [{ name: 'a.mp4' }] });
  const histories = outcome.messages.filter((message) =>
    typeof message.content === 'string'
    && String(message.content).includes('[tool call: mcp__openchatcut-builtin__search_media]'));
  assert.equal(histories.length, 1, 'merged tool history entry is rebuilt for conversation continuity');
}

// ── A large MCP result is compacted for display instead of failing the run ──
{
  const run = makeRun();
  const input = makeInput(run);
  const outcome = await executeServerMuseTurn(input, sequence([
    { type: 'tool-start', callId: 'call-big', name: 'mcp__openchatcut-builtin__read_project', args: {} },
    {
      type: 'tool-end', callId: 'call-big', name: 'mcp__openchatcut-builtin__read_project',
      args: {}, result: { text: 'x'.repeat(200_000) }, success: true,
    },
    { type: 'text-delta', delta: 'Read it.' },
    { type: 'done' },
  ]));
  await flushRunPersistence(run);
  assert.equal(outcome.text, 'Read it.', 'the turn finishes after a large tool result');
  assert.equal(run.error, null, 'a large tool result does not fail the run');
  const result = run.events.find((event) => event.type === 'tool-result');
  assert.ok(result, 'the large result is still surfaced');
  assert.ok(Buffer.byteLength(JSON.stringify(result!.data)) <= MAX_SERVER_EVENT_BYTES,
    'the surfaced result fits one event');
}

// ── Consecutive assistant messages are separated ──────────────────────────────
{
  const run = makeRun();
  const input = makeInput(run);
  const outcome = await executeServerMuseTurn(input, sequence([
    { type: 'text-delta', delta: 'I will add the title properly.', startsMessage: true },
    { type: 'tool-start', callId: 'call-3', name: 'mcp__openchatcut-builtin__search_media', args: {} },
    {
      type: 'tool-end', callId: 'call-3', name: 'mcp__openchatcut-builtin__search_media',
      args: {}, result: { items: [] }, success: true,
    },
    { type: 'text-delta', delta: 'Now adding the clip.', startsMessage: true },
    { type: 'done' },
  ]));
  assert.equal(
    outcome.text,
    'I will add the title properly.\n\nNow adding the clip.',
    'a second assistant message opens its own paragraph',
  );
}

// ── The separator never stacks blank lines ────────────────────────────────────
{
  const run = makeRun();
  const input = makeInput(run);
  const outcome = await executeServerMuseTurn(input, sequence([
    { type: 'text-delta', delta: 'Step one.\n', startsMessage: true },
    { type: 'text-delta', delta: 'Step two.\n\n', startsMessage: true },
    { type: 'text-delta', delta: 'Step three.', startsMessage: true },
    { type: 'done' },
  ]));
  assert.equal(
    outcome.text,
    'Step one.\n\nStep two.\n\nStep three.',
    'an existing trailing newline is completed, not doubled',
  );
}

// ── Reasoning text gets the same treatment ────────────────────────────────────
{
  const run = makeRun();
  const input = makeInput(run);
  await executeServerMuseTurn(input, sequence([
    { type: 'thinking-delta', delta: 'First I check the pool.', startsMessage: true },
    { type: 'thinking-delta', delta: 'Now I place the clip.', startsMessage: true },
    { type: 'done' },
  ]));
  await flushRunPersistence(run);
  const thinking = run.events
    .filter((event) => event.type === 'thinking-delta')
    .map((event) => {
      const data = event.data;
      return data && typeof data === 'object' && 'text' in data && typeof data.text === 'string'
        ? data.text
        : '';
    })
    .join('');
  assert.equal(
    thinking,
    'First I check the pool.\n\nNow I place the clip.',
    'consecutive reasoning messages are separated too',
  );
}

// ── The CLI gets a signal the turn can abort on its own ──────────────────────
{
  const run = makeRun();
  const runController = new AbortController();
  const input = { ...makeInput(run), signal: runController.signal };
  let cliSignal: AbortSignal | null = null;
  let abortReachedCli = false;
  await executeServerMuseTurn(input, {
    runTurn: async (_request, emit, signal) => {
      cliSignal = signal;
      runController.abort();
      abortReachedCli = signal.aborted;
      emit({ type: 'done' });
    },
  });
  assert.ok(cliSignal, 'the runner receives an abort signal');
  assert.notEqual(cliSignal, runController.signal,
    'the turn owns a separate signal, so its timeout can terminate the child on its own');
  assert.equal(abortReachedCli, true, 'aborting the run still aborts the child');
}

// ── Failed tool-end is recorded as a display error ────────────────────────────
{
  const run = makeRun();
  const input = makeInput(run);
  const deps = sequence([
    { type: 'tool-start', callId: 'call-2', name: 'mcp__openchatcut-builtin__search_media', args: { query: 'missing' } },
    {
      type: 'tool-end', callId: 'call-2', name: 'mcp__openchatcut-builtin__search_media',
      args: { query: 'missing' }, result: 'media is unavailable', success: false,
    },
    { type: 'done' },
  ]);
  const outcome = await executeServerMuseTurn(input, deps);
  await flushRunPersistence(run);
  const result = run.events.find((event) => event.type === 'tool-result');
  const resultData = result!.data as { error?: string };
  assert.equal(resultData.error, 'Muse Code tool call failed.');
  assert.ok(outcome.messages.some((message) => String(message.content).includes('success=false')),
    'failure is persisted in the tool history');
}

// ── Error event fails the turn ────────────────────────────────────────────────
{
  const run = makeRun();
  const input = makeInput(run);
  const deps = sequence([{ type: 'error', message: 'usage limit exceeded' }]);
  await assert.rejects(
    executeServerMuseTurn(input, deps),
    /usage limit exceeded/,
    'a muse error event fails the turn',
  );
}

// ── Missing terminal event fails the turn ─────────────────────────────────────
{
  const run = makeRun();
  const input = makeInput(run);
  const deps = sequence([{ type: 'text-delta', delta: 'half' }]);
  await assert.rejects(
    executeServerMuseTurn(input, deps),
    /without a terminal event/,
    'a turn that never emits done fails',
  );
}

console.log('server agent muse turn verification passed');

// ── Session resume across runs ────────────────────────────────────────────────
{
  resetMuseSessionsForTest();
  const requests: MuseTurnRequest[] = [];
  const recording = (events: readonly MuseTurnStreamEvent[]): ServerMuseTurnDeps => ({
    runTurn: async (request, emit) => {
      requests.push(request);
      for (const event of events) emit(event);
    },
  });
  const reply = (sessionId: string): readonly MuseTurnStreamEvent[] => [
    { type: 'session', sessionId },
    { type: 'text-delta', delta: 'done' },
    { type: 'done' },
  ];

  const first = makeInput(makeRun());
  await executeServerMuseTurn(first, recording(reply('sess-a')));
  assert.equal(requests[0].sessionId, undefined, 'the first message of a chat cold-starts');
  assert.match(requests[0].prompt, /Find media\./, 'a cold start sends the serialized history');

  const second = makeInput(makeRun());
  second.messages = [
    { role: 'user', content: 'Find media.' },
    { role: 'assistant', content: 'done' },
    { role: 'user', content: 'Now trim it.' },
  ];
  await executeServerMuseTurn(second, recording(reply('sess-a')));
  assert.equal(requests[1].sessionId, 'sess-a', 'a follow-up in the same chat resumes the ACP session');
  assert.equal(requests[1].prompt, 'USER:\nNow trim it.',
    'a resumed turn sends only the new message, never the history the host already holds');

  const otherModel = makeInput(makeRun());
  otherModel.model = 'muse-ember-1.0';
  await executeServerMuseTurn(otherModel, recording(reply('sess-b')));
  assert.equal(requests[2].sessionId, undefined, 'switching model starts a fresh session');

  const rotated = makeInput(createRunWithCapability({
    projectId: 'muse-verify-project',
    sessionGeneration: 'gen-2',
    backend: 'muse',
    provider: 'meta',
    model: 'muse-wonder-1.0',
  }).run);
  await executeServerMuseTurn(rotated, recording(reply('sess-c')));
  assert.equal(requests[3].sessionId, undefined, 'a rotated session generation starts a fresh session');
}

// ── A session the host cannot load falls back to a cold start ─────────────────
{
  resetMuseSessionsForTest();
  const requests: MuseTurnRequest[] = [];
  const seed = makeInput(makeRun());
  await executeServerMuseTurn(seed, {
    runTurn: async (request, emit) => {
      requests.push(request);
      emit({ type: 'session', sessionId: 'sess-gone' });
      emit({ type: 'done' });
    },
  });
  assert.equal(requests[0].sessionId, undefined, 'the seeding turn cold-starts');

  const resumed = makeInput(makeRun());
  resumed.messages = [
    { role: 'user', content: 'Find media.' },
    { role: 'user', content: 'Now trim it.' },
  ];
  const outcome = await executeServerMuseTurn(resumed, {
    runTurn: async (request, emit) => {
      requests.push(request);
      if (request.sessionId) {
        emit({ type: 'error', message: 'No conversation found with session ID sess-gone' });
        return;
      }
      emit({ type: 'session', sessionId: 'sess-fresh' });
      emit({ type: 'text-delta', delta: 'trimmed' });
      emit({ type: 'done' });
    },
  });
  assert.equal(requests[1].sessionId, 'sess-gone', 'the follow-up tries the remembered session first');
  assert.equal(requests[2].sessionId, undefined, 'an unloadable session retries as a cold start');
  assert.match(requests[2].prompt, /Find media\./,
    'the cold-start retry sends the full history, not just the new message');
  assert.equal(outcome.text, 'trimmed', 'the retry result reaches the user, not the resume error');
}

// ── A failed turn forgets the session ─────────────────────────────────────────
{
  resetMuseSessionsForTest();
  const requests: MuseTurnRequest[] = [];
  const seed = makeInput(makeRun());
  await executeServerMuseTurn(seed, {
    runTurn: async (request, emit) => {
      requests.push(request);
      emit({ type: 'session', sessionId: 'sess-doomed' });
      emit({ type: 'text-delta', delta: 'ok' });
      emit({ type: 'done' });
    },
  });
  const failing = makeInput(makeRun());
  failing.messages = [
    { role: 'user', content: 'Find media.' },
    { role: 'user', content: 'Now trim it.' },
  ];
  await assert.rejects(executeServerMuseTurn(failing, {
    runTurn: async (request, emit) => {
      requests.push(request);
      emit({ type: 'text-delta', delta: 'partial' });
      emit({ type: 'error', message: 'usage limit exceeded' });
    },
  }));
  assert.equal(requests[1].sessionId, 'sess-doomed', 'the failing turn did resume');

  const next = makeInput(makeRun());
  await executeServerMuseTurn(next, {
    runTurn: async (request, emit) => {
      requests.push(request);
      emit({ type: 'done' });
    },
  });
  assert.equal(requests[2].sessionId, undefined, 'a failed turn forgets the session id');
}

// Timeout: idle-based, paused while an editor tool runs, with a 2h backstop.
{
  const minute = 60_000;
  let clock = 0;
  const activity = turnActivity(() => {}, () => clock);
  assert.equal(turnTimeoutReason(activity, 0, 9 * minute), null, 'under 10 idle minutes keeps going');
  assert.match(turnTimeoutReason(activity, 0, 10 * minute) ?? '', /without activity/,
    '10 idle minutes with no tool running stops the turn');
  clock = 30 * minute;
  activity.emit({ type: 'tool-start', callId: 'transcribe', name: 'transcribe', args: null });
  assert.equal(turnTimeoutReason(activity, 0, 75 * minute), null,
    'a long-running editor tool (e.g. transcribing 26 minutes of footage) does not trip the idle timeout');
  assert.match(turnTimeoutReason(activity, 0, 120 * minute) ?? '', /limit/, 'the 2-hour backstop still applies');
  clock = 80 * minute;
  activity.emit({ type: 'tool-end', callId: 'transcribe', name: 'transcribe', args: null, result: null, success: true });
  assert.equal(turnTimeoutReason(activity, 0, 85 * minute), null, 'activity resets the idle clock');
  assert.match(turnTimeoutReason(activity, 0, 90 * minute) ?? '', /without activity/,
    'idle time counts again once the tool finished');
}

console.log('muse-turn.verify: session resume, fallback, invalidation and idle timeout passed');
