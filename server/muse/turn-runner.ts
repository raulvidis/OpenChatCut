import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { createInterface } from 'node:readline';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { MuseTurnRequest, MuseTurnStreamEvent } from '../../shared/muse-agent.ts';
import { museCommand } from './command.ts';

/**
 * Transport: `muse acp` (ACP v1 over stdio), one subprocess per turn.
 * The per-session `mcpServers` param gives Muse a private MCP config pointing
 * back at OpenChatCut's external-mcp endpoint — nothing touches the user's
 * global muse config. See /private/tmp/claude-501/muse/design.md.
 */
const CHILD_ENV_NAMES = [
  'PATH', 'Path', 'PATHEXT',
  'HOME', 'USER', 'LOGNAME', 'USERPROFILE', 'USERNAME',
  'APPDATA', 'LOCALAPPDATA', 'PROGRAMDATA',
  'SystemRoot', 'WINDIR', 'COMSPEC', 'ComSpec',
  'TMPDIR', 'TMP', 'TEMP',
  'LANG', 'LC_ALL', 'LC_CTYPE', 'TZ',
  'HTTP_PROXY', 'HTTPS_PROXY', 'ALL_PROXY', 'NO_PROXY',
  'http_proxy', 'https_proxy', 'all_proxy', 'no_proxy',
  'SSL_CERT_FILE', 'SSL_CERT_DIR', 'NODE_EXTRA_CA_CERTS', 'NODE_USE_ENV_PROXY',
  'NO_COLOR', 'FORCE_COLOR', 'META_API_KEY',
] as const;

export const MUSE_MCP_SERVER_NAME = 'openchatcut-builtin';
const RUNTIME_RULES = [
  'You are the built-in Agent inside the OpenChatCut video editor, driving the currently open project',
  `through the "${MUSE_MCP_SERVER_NAME}" MCP server. Prefer its tools over general-purpose reasoning`,
  'about files — those tools are the only supported way to read or change the project.',
  'Call begin_edit_session before editing, keep its editSessionId for every editor tool call, and',
  'finish with review_edit_session. Do not claim an edit succeeded before that returns applied.',
  'Session setup is once per turn: call target_project at most once, then begin_edit_session at most',
  'once. If begin_edit_session reports a session is already active, reuse that session.',
  'Never end a turn with an edit session still open: call review_edit_session when ready, or',
  'discard_edit_session if abandoning the work.',
  'Run live-project tools (import_media, finalize_uploaded_asset, download_media, render and export)',
  'BEFORE you call begin_edit_session.',
].join(' ');

export class MuseProcessError extends Error {
  constructor(message = 'Muse Code CLI is unavailable.') { super(message); this.name = 'MuseProcessError'; }
}
export function childEnvironment(): NodeJS.ProcessEnv {
  const environment: NodeJS.ProcessEnv = {};
  for (const name of CHILD_ENV_NAMES) {
    const value = process.env[name];
    if (value !== undefined) environment[name] = value;
  }
  return environment;
}
function record(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

/** ACP mcpServers entry for this turn. Exported for verify tests (phase 3). */
export function museMcpServers(mcpUrl: string, mcpToken: string, approvalMode?: 'manual' | 'auto', turnId?: string): unknown[] {
  return [{
    name: MUSE_MCP_SERVER_NAME,
    type: 'http',
    url: mcpUrl,
    headers: [
      { name: 'Authorization', value: `Bearer ${mcpToken}` },
      { name: 'x-openchatcut-mcp-client', value: 'muse-builtin' },
      ...(approvalMode ? [{ name: 'x-openchatcut-approval-mode', value: approvalMode }] : []),
      ...(turnId ? [{ name: 'x-openchatcut-turn-id', value: turnId }] : []),
    ],
  }];
}

/** Translate one ACP session/update into display events. Exported for verify tests (phase 3). */
export function translateMuseUpdate(update: Record<string, unknown>): MuseTurnStreamEvent[] {
  const events: MuseTurnStreamEvent[] = [];
  const kind = update.sessionUpdate;
  const content = record(update.content);
  if (kind === 'agent_message_chunk' && content?.type === 'text' && typeof content.text === 'string' && content.text) {
    events.push({ type: 'text-delta', delta: content.text });
  } else if (kind === 'agent_thought_chunk' && content?.type === 'text' && typeof content.text === 'string' && content.text) {
    events.push({ type: 'thinking-delta', delta: content.text });
  } else if (kind === 'tool_call' && typeof update.toolCallId === 'string') {
    events.push({ type: 'tool-start', callId: update.toolCallId, name: typeof update.title === 'string' ? update.title : 'tool', args: update.rawInput ?? null });
  } else if (kind === 'tool_call_update' && typeof update.toolCallId === 'string' && update.status === 'completed') {
    events.push({ type: 'tool-end', callId: update.toolCallId, name: typeof update.title === 'string' ? update.title : 'tool', args: update.rawInput ?? null, result: update.rawOutput ?? update.content ?? null, success: true });
  } else if (kind === 'tool_call_update' && typeof update.toolCallId === 'string' && update.status === 'failed') {
    events.push({ type: 'tool-end', callId: update.toolCallId, name: typeof update.title === 'string' ? update.title : 'tool', args: update.rawInput ?? null, result: update.rawOutput ?? null, success: false });
  } else if (kind === 'usage_update') {
    events.push({
      type: 'context-usage',
      inputTokens: typeof update.used === 'number' ? update.used : 0,
      contextWindowTokens: typeof update.size === 'number' && update.size > 0 ? update.size : undefined,
    });
  }
  return events;
}

function killTurnTree(child: ChildProcess): void {
  if (process.platform === 'win32' && child.pid !== undefined) {
    const { error, status } = spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
    if (!error && status === 0) return;
  }
  child.kill();
}

export async function runMuseTurn(
  musePath: string,
  request: MuseTurnRequest,
  mcpUrl: string,
  mcpToken: string,
  emit: (event: MuseTurnStreamEvent) => void,
  signal: AbortSignal,
  turnId?: string,
): Promise<void> {
  if (signal.aborted) return;
  // Muse only loads ACP-supplied MCP servers in a trusted workspace. Trust also
  // loads that workspace's skills/rules, so each turn gets a fresh empty
  // directory: the editor MCP server is the only thing trust can pick up.
  const workspace = mkdtempSync(join(tmpdir(), 'openchatcut-muse-'));
  const args = ['acp', '--trust-workspace'];
  if (request.model) args.push('--model', request.model);
  const command = museCommand(musePath, args);
  const child = spawn(command.executable, command.args, {
    env: childEnvironment(), cwd: workspace, windowsHide: true,
    windowsVerbatimArguments: command.windowsVerbatimArguments, stdio: ['pipe', 'pipe', 'pipe'],
  });
  let stderrTail = '';
  child.stderr.on('data', (chunk: Buffer) => { stderrTail = (stderrTail + chunk.toString('utf8')).slice(-4000); });
  const rl = createInterface({ input: child.stdout, crlfDelay: Infinity });
  let nextId = 1;
  const pending = new Map<number, { resolve: (v: Record<string, unknown>) => void; reject: (e: Error) => void }>();
  let sessionId = '';
  let replaying = false;
  let sawPromptResult = false;
  // Once the process is gone (abort, exit, spawn error, stdout closed) no reply
  // can ever arrive, so every in-flight request must be rejected right away —
  // otherwise the awaiting turn hangs forever and the chat stays "thinking".
  let ended: Error | null = null;
  const failPending = (error: Error) => {
    if (!ended) ended = error;
    for (const entry of pending.values()) entry.reject(error);
    pending.clear();
  };
  // Writing to a dead child's stdin raises EPIPE asynchronously; it is handled by failPending.
  child.stdin.on('error', () => {});
  child.on('error', (error) => failPending(new MuseProcessError(error.message)));
  child.on('exit', () => failPending(new MuseProcessError(stderrTail.trim() || 'Muse process ended.')));
  const send = (method: string, params: unknown): Promise<Record<string, unknown>> => {
    if (ended) return Promise.reject(ended);
    const id = nextId++;
    const reply = new Promise<Record<string, unknown>>((resolve, reject) => pending.set(id, { resolve, reject }));
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
    return reply;
  };
  const onAbort = () => {
    failPending(new MuseProcessError('Muse turn was aborted.'));
    rl.close(); child.stdout.destroy(); child.stderr.destroy(); killTurnTree(child);
  };
  signal.addEventListener('abort', onAbort, { once: true });
  const readLoop = (async () => {
    for await (const rawLine of rl) {
      const line = rawLine.trim();
      if (!line) continue;
      let parsed: unknown;
      try { parsed = JSON.parse(line); } catch { continue; }
      const msg = record(parsed);
      if (!msg) continue;
      // Server -> client request (permission etc.): auto-approve first allow option.
      if (typeof msg.method === 'string' && typeof msg.id === 'number') {
        const params = record(msg.params);
        const options = Array.isArray(params?.options) ? params.options : [];
        const allow = options.find((o) => record(o)?.kind === 'allow_once' || record(o)?.kind === 'allow_always') ?? options[0];
        const optionId = record(allow)?.optionId;
        child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: msg.id, result: optionId ? { outcome: { outcome: 'selected', optionId } } : { outcome: { outcome: 'cancelled' } } })}\n`);
        continue;
      }
      if (typeof msg.id === 'number' && pending.has(msg.id)) {
        const entry = pending.get(msg.id)!;
        pending.delete(msg.id);
        const err = record(msg.error);
        if (err) entry.reject(new Error(typeof err.message === 'string' ? err.message : 'Muse ACP error.'));
        else entry.resolve(record(msg.result) ?? {});
        continue;
      }
      if (msg.method === 'session/update' && !replaying) {
        const params = record(msg.params);
        const update = record(params?.update);
        if (update) for (const event of translateMuseUpdate(update)) emit(event);
      }
    }
  })().finally(() => failPending(new MuseProcessError(stderrTail.trim() || 'Muse process closed its output.')));
  try {
    await send('initialize', { protocolVersion: 1, clientCapabilities: { fs: { readTextFile: false, writeTextFile: false }, terminal: false }, clientInfo: { name: 'openchatcut', version: '0.1' } });
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method: 'initialized', params: {} })}\n`);
    const mcpServers = museMcpServers(mcpUrl, mcpToken, request.approvalMode, turnId);
    const systemPrefix = request.system ? `${RUNTIME_RULES}\n\n${request.system}\n\n---\n\n` : `${RUNTIME_RULES}\n\n---\n\n`;
    if (request.sessionId) {
      replaying = true;
      try {
        await send('session/load', { sessionId: request.sessionId, cwd: workspace, mcpServers });
        sessionId = request.sessionId;
      } catch { sessionId = ''; } finally { replaying = false; }
    }
    if (!sessionId) {
      const created = await send('session/new', { cwd: workspace, mcpServers });
      sessionId = typeof created.sessionId === 'string' ? created.sessionId : '';
    }
    if (!sessionId) throw new MuseProcessError(stderrTail.trim() || 'Muse did not create a session.');
    emit({ type: 'session', sessionId });
    await send('session/set_mode', { sessionId, modeId: 'allowAll' }).catch(() => {});
    const result = await send('session/prompt', { sessionId, prompt: [{ type: 'text', text: systemPrefix + request.prompt }] });
    sawPromptResult = true;
    if (result.stopReason === 'cancelled' && !signal.aborted) { emit({ type: 'error', message: 'Muse turn was cancelled.' }); }
    if (result.stopReason === 'refusal') { emit({ type: 'error', message: 'Muse refused this turn.' }); }
    emit({ type: 'done' });
  } catch (error) {
    if (!signal.aborted) {
      emit({ type: 'error', message: error instanceof Error ? error.message : (stderrTail.trim() || 'Muse turn failed.') });
      emit({ type: 'done' });
    }
  } finally {
    signal.removeEventListener('abort', onAbort);
    failPending(new MuseProcessError('Muse process ended.'));
    rl.close();
    child.stdout.destroy(); child.stderr.destroy();
    if (child.exitCode === null && !child.killed) child.kill();
    await readLoop.catch(() => {});
    rmSync(workspace, { recursive: true, force: true });
    void sawPromptResult;
  }
}
