import assert from 'node:assert/strict';
import { chmod, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { MuseTurnStreamEvent } from '../../shared/muse-agent.ts';
import { museCommand } from './command.ts';
import { isSupportedMuseVersion, MINIMUM_MUSE_VERSION } from './installation.ts';
import {
  clearMuseModelCache,
  FALLBACK_MUSE_MODELS,
  listMuseModels,
  parseMuseModels,
  requestMuseModels,
} from './models.ts';
import {
  MUSE_MCP_SERVER_NAME,
  museMcpServers,
  runMuseTurn,
  translateMuseUpdate,
} from './turn-runner.ts';

// -- version parsing / support gate -----------------------------------------
assert.equal(MINIMUM_MUSE_VERSION, '1.4.25');
assert.equal(isSupportedMuseVersion(MINIMUM_MUSE_VERSION), true);
assert.equal(isSupportedMuseVersion('1.4.24'), false, 'below the floor is unsupported');
assert.equal(isSupportedMuseVersion('1.4.25'), true, 'the verified version is supported');
assert.equal(isSupportedMuseVersion('1.5.0'), true, 'newer minor stays supported');
assert.equal(isSupportedMuseVersion('2.0.0'), true, 'newer major stays supported');
assert.equal(isSupportedMuseVersion('1.3.9'), false);
assert.equal(isSupportedMuseVersion(null), false);
assert.equal(isSupportedMuseVersion(''), false);

// -- Windows command-escaping safety -----------------------------------------
const windowsShim = museCommand(
  'C:\\Program Files\\Meta&Co\\muse.cmd',
  ['acp', '--model', 'muse=name&danger'],
  'win32',
);
assert.match(windowsShim.executable, /cmd\.exe$/i);
assert.equal(windowsShim.windowsVerbatimArguments, true);
assert.deepEqual(windowsShim.args.slice(0, 3), ['/d', '/s', '/c']);
assert.equal(windowsShim.args.length, 4, 'cmd.exe receives one escaped command after /c');
assert.match(windowsShim.args[3], /^"C:\\Program\^ Files\\Meta\^&Co\\muse\.cmd /);
assert.match(windowsShim.args[3], /\^"muse=name\^&danger\^""$/);

const posixCommand = museCommand('/usr/local/bin/muse', ['acp'], 'linux');
assert.deepEqual(posixCommand, { executable: '/usr/local/bin/muse', args: ['acp'] });
const posixExeCommand = museCommand('/opt/muse', ['--version'], 'darwin');
assert.deepEqual(posixExeCommand, { executable: '/opt/muse', args: ['--version'] });

// -- per-turn mcpServers entry ----------------------------------------------
{
  const bare = museMcpServers('http://127.0.0.1:5199/api/external-mcp/mcp', 'tok-1');
  assert.equal(bare.length, 1);
  const entry = bare[0] as Record<string, unknown>;
  assert.equal(entry.name, MUSE_MCP_SERVER_NAME);
  assert.equal(entry.name, 'openchatcut-builtin', 'must not collide with user-scoped "openchatcut"');
  assert.equal(entry.type, 'http');
  assert.equal(entry.url, 'http://127.0.0.1:5199/api/external-mcp/mcp');
  const headers = entry.headers as Array<{ name: string; value: string }>;
  assert.deepEqual(headers[0], { name: 'Authorization', value: 'Bearer tok-1' });
  assert.deepEqual(headers[1], { name: 'x-openchatcut-mcp-client', value: 'muse-builtin' });
  assert.equal(headers.length, 2, 'no approval header without an approval mode');

  const auto = museMcpServers('http://127.0.0.1:5199/api/external-mcp/mcp', 'tok-2', 'auto');
  const autoHeaders = (auto[0] as Record<string, unknown>).headers as Array<{ name: string; value: string }>;
  assert.equal(autoHeaders.length, 3);
  assert.deepEqual(autoHeaders[2], { name: 'x-openchatcut-approval-mode', value: 'auto' });
}

// -- translateMuseUpdate: ACP session/update -> chat stream ------------------
assert.deepEqual(
  translateMuseUpdate({ sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'hello' } }),
  [{ type: 'text-delta', delta: 'hello' }],
);
assert.deepEqual(
  translateMuseUpdate({ sessionUpdate: 'agent_thought_chunk', content: { type: 'text', text: 'thinking...' } }),
  [{ type: 'thinking-delta', delta: 'thinking...' }],
);
assert.deepEqual(
  translateMuseUpdate({ sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: '' } }),
  [], 'empty text emits nothing',
);
assert.deepEqual(
  translateMuseUpdate({ sessionUpdate: 'tool_call', toolCallId: 'call-1', title: 'read_project', rawInput: { a: 1 } }),
  [{ type: 'tool-start', callId: 'call-1', name: 'read_project', args: { a: 1 } }],
);
assert.deepEqual(
  translateMuseUpdate({ sessionUpdate: 'tool_call', toolCallId: 'call-2', rawInput: null }),
  [{ type: 'tool-start', callId: 'call-2', name: 'tool', args: null }],
  'missing title falls back to "tool"',
);
assert.deepEqual(
  translateMuseUpdate({ sessionUpdate: 'tool_call_update', toolCallId: 'call-1', title: 'read_project', status: 'completed', rawOutput: { ok: true } }),
  [{ type: 'tool-end', callId: 'call-1', name: 'read_project', args: null, result: { ok: true }, success: true }],
);
assert.deepEqual(
  translateMuseUpdate({ sessionUpdate: 'tool_call_update', toolCallId: 'call-1', status: 'completed', content: [{ type: 'content', content: { type: 'text', text: 'done' } }] }),
  [{ type: 'tool-end', callId: 'call-1', name: 'tool', args: null, result: [{ type: 'content', content: { type: 'text', text: 'done' } }], success: true }],
  'completed without rawOutput falls back to content',
);
assert.deepEqual(
  translateMuseUpdate({ sessionUpdate: 'tool_call_update', toolCallId: 'call-1', status: 'failed', rawOutput: 'boom' }),
  [{ type: 'tool-end', callId: 'call-1', name: 'tool', args: null, result: 'boom', success: false }],
);
assert.deepEqual(
  translateMuseUpdate({ sessionUpdate: 'tool_call_update', toolCallId: 'call-1', status: 'in_progress', rawOutput: 'x' }),
  [], 'in-progress updates emit nothing',
);
assert.deepEqual(
  translateMuseUpdate({ sessionUpdate: 'usage_update', used: 321, size: 200000 }),
  [{ type: 'context-usage', inputTokens: 321, contextWindowTokens: 200000 }],
);
assert.deepEqual(
  translateMuseUpdate({ sessionUpdate: 'usage_update', used: 10, size: 0 }),
  [{ type: 'context-usage', inputTokens: 10, contextWindowTokens: undefined }],
  'zero size carries no context window',
);
assert.deepEqual(translateMuseUpdate({ sessionUpdate: 'available_commands_update' }), []);
assert.deepEqual(translateMuseUpdate({ sessionUpdate: 'agent_message_chunk', content: { type: 'image', data: 'x' } }), []);
assert.deepEqual(translateMuseUpdate({}), []);

// -- parseMuseModels: `muse exec --list-models` output -----------------------
assert.deepEqual(
  parseMuseModels('muse-wonder-1.0\nmuse-ember-1.0\nmuse-spark-1.3\n'),
  [
    { id: 'muse-wonder-1.0', label: 'muse-wonder-1.0', isDefault: true },
    { id: 'muse-ember-1.0', label: 'muse-ember-1.0', isDefault: false },
    { id: 'muse-spark-1.3', label: 'muse-spark-1.3', isDefault: false },
  ],
  'first listed model is the default',
);
assert.deepEqual(
  parseMuseModels('Muse models:\n  muse-wonder-1.0 (default)\n  muse-spark-1.2\n  muse-wonder-1.0\n'),
  [
    { id: 'muse-wonder-1.0', label: 'muse-wonder-1.0', isDefault: true },
    { id: 'muse-spark-1.2', label: 'muse-spark-1.2', isDefault: false },
  ],
  'noise lines ignored, duplicates collapse',
);
assert.equal(parseMuseModels('no models here\n'), null);
assert.equal(parseMuseModels(''), null);

function sleep(ms: number): Promise<void> {
  const { promise, resolve } = Promise.withResolvers<void>();
  setTimeout(resolve, ms);
  return promise;
}

// -- runMuseTurn: full ACP subprocess pipeline via a fake `muse` CLI --------
const FAKE_ACP = String.raw`
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
const args = process.argv.slice(2);
if (!args.includes('acp')) process.exit(61);
const rl = createInterface({ input: process.stdin, crlfDelay: Infinity });
const send = (msg) => process.stdout.write(JSON.stringify(msg) + '\n');
const notify = (update) => send({ jsonrpc: '2.0', method: 'session/update', params: { sessionId: 'fake-session-1', update } });
let sessionId = '';
rl.on('line', (raw) => {
  let msg; try { msg = JSON.parse(raw); } catch { return; }
  if (msg.method === 'initialize') {
    send({ jsonrpc: '2.0', id: msg.id, result: { protocolVersion: 1, agentCapabilities: { loadSession: true }, agentInfo: { name: 'muse', version: '1.4.25' } } });
    return;
  }
  if (msg.method === 'initialized') return;
  if (msg.method === 'session/new' || msg.method === 'session/load') {
    const servers = msg.params?.mcpServers ?? [];
    if (servers.length !== 1) { send({ jsonrpc: '2.0', id: msg.id, error: { code: -32602, message: 'expected one mcp server' } }); return; }
    const s = servers[0];
    if (s.name !== 'openchatcut-builtin') { send({ jsonrpc: '2.0', id: msg.id, error: { code: -32602, message: 'bad server name' } }); return; }
    if (s.type !== 'http' || !String(s.url).includes('/api/external-mcp/mcp')) { send({ jsonrpc: '2.0', id: msg.id, error: { code: -32602, message: 'bad mcp url' } }); return; }
    const auth = (s.headers ?? []).find((h) => h.name === 'Authorization');
    if (!auth?.value?.startsWith('Bearer ')) { send({ jsonrpc: '2.0', id: msg.id, error: { code: -32602, message: 'missing bearer' } }); return; }
    if (msg.method === 'session/load') {
      // Replay history: must be swallowed by the runner, never re-emitted.
      notify({ sessionUpdate: 'user_message_chunk', content: { type: 'text', text: 'old prompt' } });
      notify({ sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'old reply' } });
      sessionId = msg.params.sessionId;
      send({ jsonrpc: '2.0', id: msg.id, result: {} });
      return;
    }
    sessionId = 'fake-session-1';
    send({ jsonrpc: '2.0', id: msg.id, result: { sessionId, modes: { currentModeId: 'onRequest', availableModes: [{ id: 'allowAll' }] } } });
    return;
  }
  if (msg.method === 'session/set_mode') { send({ jsonrpc: '2.0', id: msg.id, result: {} }); return; }
  if (msg.method === 'session/prompt') {
    const text = msg.params?.prompt?.[0]?.text ?? '';
    if (text.includes('hang-forever:')) {
      const pidPath = text.slice(text.indexOf('hang-forever:') + 'hang-forever:'.length).trim().split(/\s/)[0];
      writeFileSync(pidPath, String(process.pid));
      return; // never respond: only an abort can end this turn
    }
    if (text.includes('trigger-error')) {
      process.stderr.write('fake failure reason');
      process.exit(1);
    }
    notify({ sessionUpdate: 'agent_thought_chunk', content: { type: 'text', text: 'checking' } });
    notify({ sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'echo: hello' } });
    notify({ sessionUpdate: 'tool_call', toolCallId: 'call-1', title: 'read_project', rawInput: { section: 'timeline' } });
    notify({ sessionUpdate: 'tool_call_update', toolCallId: 'call-1', title: 'read_project', status: 'completed', rawOutput: { ok: true } });
    notify({ sessionUpdate: 'usage_update', used: 42, size: 200000 });
    send({ jsonrpc: '2.0', id: msg.id, result: { stopReason: 'end_turn' } });
    return;
  }
  if (typeof msg.id === 'number') send({ jsonrpc: '2.0', id: msg.id, error: { code: -32601, message: 'unsupported' } });
});
`;

const directory = await mkdtemp(join(tmpdir(), 'openchatcut-muse-verify-'));
const scriptPath = join(directory, 'fake-muse.mjs');
await writeFile(scriptPath, FAKE_ACP, 'utf8');
let shimPath = scriptPath;
if (process.platform === 'win32') {
  shimPath = join(directory, 'fake-muse.cmd');
  await writeFile(shimPath, `@echo off\r\nnode "${scriptPath}" %*\r\n`, 'utf8');
} else {
  await writeFile(scriptPath, `#!/usr/bin/env node\n${FAKE_ACP}`, 'utf8');
  await chmod(scriptPath, 0o755);
}

try {
  {
    const events: MuseTurnStreamEvent[] = [];
    await runMuseTurn(
      shimPath,
      { requestId: 'req-1', system: 'sys', prompt: 'hello', projectId: 'proj-1' },
      'http://127.0.0.1:5199/api/external-mcp/mcp',
      'fake-token',
      (event) => events.push(event),
      new AbortController().signal,
    );
    assert.deepEqual(events, [
      { type: 'session', sessionId: 'fake-session-1' },
      { type: 'thinking-delta', delta: 'checking' },
      { type: 'text-delta', delta: 'echo: hello' },
      { type: 'tool-start', callId: 'call-1', name: 'read_project', args: { section: 'timeline' } },
      { type: 'tool-end', callId: 'call-1', name: 'read_project', args: null, result: { ok: true }, success: true },
      { type: 'context-usage', inputTokens: 42, contextWindowTokens: 200000 },
      { type: 'done' },
    ], 'a successful fake ACP turn translates updates in order');
  }
  {
    // Resume: session/load replays history which must not re-emit as new text.
    const events: MuseTurnStreamEvent[] = [];
    await runMuseTurn(
      shimPath,
      { requestId: 'req-2', system: 'sys', prompt: 'hello again', projectId: 'proj-1', sessionId: 'fake-session-1' },
      'http://127.0.0.1:5199/api/external-mcp/mcp',
      'fake-token',
      (event) => events.push(event),
      new AbortController().signal,
    );
    assert.ok(events.some((e) => e.type === 'session' && e.sessionId === 'fake-session-1'));
    assert.ok(
      !events.some((e) => e.type === 'text-delta' && e.delta === 'old reply'),
      'load replay is swallowed, not re-emitted',
    );
    assert.ok(events.some((e) => e.type === 'text-delta' && e.delta === 'echo: hello'));
  }
  {
    const events: MuseTurnStreamEvent[] = [];
    await runMuseTurn(
      shimPath,
      { requestId: 'req-3', system: 'sys', prompt: 'trigger-error', projectId: 'proj-1' },
      'http://127.0.0.1:5199/api/external-mcp/mcp',
      'fake-token',
      (event) => events.push(event),
      new AbortController().signal,
    );
    assert.equal(events[events.length - 1].type, 'done');
    assert.ok(events.some((e) => e.type === 'error'), 'a dying ACP child surfaces an error before done');
  }
  {
    // Abort kills the child: a hung prompt only ends when the signal fires.
    const pidFile = join(directory, 'hang.pid');
    const controller = new AbortController();
    const events: MuseTurnStreamEvent[] = [];
    const turn = runMuseTurn(
      shimPath,
      { requestId: 'req-hang', system: 'sys', prompt: `hang-forever:${pidFile}`, projectId: 'proj-1' },
      'http://127.0.0.1:5199/api/external-mcp/mcp',
      'fake-token',
      (event) => events.push(event),
      controller.signal,
    );
    let pid = 0;
    for (let attempt = 0; attempt < 400 && !pid; attempt += 1) {
      await sleep(25);
      pid = Number(await readFile(pidFile, 'utf8').catch(() => '0'));
    }
    assert.ok(pid > 0, 'the fake muse reported its pid before the abort');
    controller.abort();
    await turn;
    assert.ok(!events.some((e) => e.type === 'error'), 'an aborted turn emits no terminal error');
    if (process.platform !== 'win32') {
      let alive = true;
      for (let attempt = 0; attempt < 400 && alive; attempt += 1) {
        await sleep(25);
        try { process.kill(pid, 0); } catch { alive = false; }
      }
      assert.equal(alive, false, 'aborting the turn terminates the muse child');
    }
  }
} finally {
  await rm(directory, { recursive: true, force: true }).catch(() => {});
}

// -- listMuseModels: real subprocess, cache and fallback ---------------------
const FAKE_MODELS_CLI = String.raw`
import { appendFileSync, readFileSync } from 'node:fs';
const here = new URL('.', import.meta.url);
const mode = readFileSync(new URL('mode.txt', here), 'utf8').trim();
appendFileSync(new URL('launches.txt', here), 'x');
const args = process.argv.slice(2);
if (args[0] !== 'exec' || !args.includes('--list-models')) process.exit(81);
if (mode === 'crash') process.exit(3);
if (mode === 'empty') { process.stdout.write('no models\n'); process.exit(0); }
process.stdout.write('muse-wonder-1.0\nmuse-ember-1.0\nmuse-spark-1.3\n');
`;

const modelsDirectory = await mkdtemp(join(tmpdir(), 'openchatcut-muse-models-'));
try {
  const script = join(modelsDirectory, 'fake-muse-models.mjs');
  await writeFile(script, FAKE_MODELS_CLI, 'utf8');
  let cli = script;
  if (process.platform === 'win32') {
    cli = join(modelsDirectory, 'fake-muse-models.cmd');
    await writeFile(cli, `@echo off\r\nnode "${script}" %*\r\n`, 'utf8');
  } else {
    await writeFile(script, `#!/usr/bin/env node\n${FAKE_MODELS_CLI}`, 'utf8');
    await chmod(script, 0o755);
  }
  const setMode = (mode: string) => writeFile(join(modelsDirectory, 'mode.txt'), mode, 'utf8');
  const launches = async () => (await readFile(join(modelsDirectory, 'launches.txt'), 'utf8').catch(() => '')).length;

  await setMode('ok');
  assert.deepEqual(await requestMuseModels(cli), [
    { id: 'muse-wonder-1.0', label: 'muse-wonder-1.0', isDefault: true },
    { id: 'muse-ember-1.0', label: 'muse-ember-1.0', isDefault: false },
    { id: 'muse-spark-1.3', label: 'muse-spark-1.3', isDefault: false },
  ], 'exec --list-models output is parsed over a real subprocess');

  clearMuseModelCache();
  const before = await launches();
  const [first, second] = await Promise.all([listMuseModels(cli, '1.4.25'), listMuseModels(cli, '1.4.25')]);
  assert.deepEqual(first.models.map((m) => m.id), ['muse-wonder-1.0', 'muse-ember-1.0', 'muse-spark-1.3']);
  assert.deepEqual(second, first);
  assert.equal(await launches() - before, 1, 'concurrent callers share one CLI process');
  assert.deepEqual(await listMuseModels(cli, '1.4.25'), first);
  assert.equal(await launches() - before, 1, 'a cached answer does not respawn the CLI');
  await listMuseModels(cli, '1.4.26');
  assert.equal(await launches() - before, 2, 'a new CLI version asks again');

  await setMode('crash');
  await assert.rejects(requestMuseModels(cli));
  assert.deepEqual(await listMuseModels(cli, 'crash'), { models: FALLBACK_MUSE_MODELS },
    'a crashing CLI falls back to the curated list');
  await setMode('empty');
  assert.deepEqual(await listMuseModels(cli, 'empty'), { models: FALLBACK_MUSE_MODELS },
    'unparseable model output falls back too');
  assert.deepEqual(await listMuseModels(join(modelsDirectory, 'missing-muse'), null),
    { models: FALLBACK_MUSE_MODELS }, 'a CLI that cannot spawn falls back too');
} finally {
  clearMuseModelCache();
  await rm(modelsDirectory, { recursive: true, force: true }).catch(() => {});
}

process.stdout.write('muse-agent.verify.ts: ok\n');
