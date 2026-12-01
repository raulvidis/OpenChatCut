import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { TLSSocket } from 'node:tls';
import type { Plugin } from 'vite';
import type {
  MuseAccountSummary,
  MuseAgentModelsResponse,
  MuseAgentStatus,
  MuseTurnRequest,
  MuseTurnStreamEvent,
} from '../../shared/muse-agent.ts';
import { externalMcpToken } from '../editor-auth.ts';
import {
  inspectMuseInstallation,
  MINIMUM_MUSE_VERSION,
  type MuseInstallation,
} from '../muse/installation.ts';
import { FALLBACK_MUSE_MODELS, listMuseModels } from '../muse/models.ts';
import { runMuseTurn } from '../muse/turn-runner.ts';
import { closeMcpSessionsForTurn } from '../external-agent/mcp.ts';

const JSON_BODY_LIMIT = 4 * 1024 * 1024;
const AUTH_STATUS_TIMEOUT_MS = 8_000;

class HttpError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
  }
}

function object(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  if (res.writableEnded || res.destroyed) return;
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

function readBody(req: IncomingMessage, limit: number): Promise<Buffer> {
  const { promise, resolve, reject } = Promise.withResolvers<Buffer>();
  const declared = Number(req.headers['content-length']);
  if (Number.isFinite(declared) && declared > limit) {
    req.resume();
    reject(new HttpError(413, 'request body too large'));
    return promise;
  }
  const chunks: Buffer[] = [];
  let size = 0;
  const cleanup = () => {
    req.off('data', onData);
    req.off('end', onEnd);
    req.off('error', onError);
    req.off('aborted', onAborted);
  };
  const fail = (error: Error) => { cleanup(); req.resume(); reject(error); };
  const onData = (chunk: Buffer | string) => {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buffer.length;
    if (size > limit) {
      fail(new HttpError(413, 'request body too large'));
      return;
    }
    chunks.push(buffer);
  };
  const onEnd = () => { cleanup(); resolve(Buffer.concat(chunks)); };
  const onError = () => fail(new HttpError(400, 'invalid request body'));
  const onAborted = () => fail(new HttpError(400, 'request body aborted'));
  req.on('data', onData);
  req.once('end', onEnd);
  req.once('error', onError);
  req.once('aborted', onAborted);
  return promise;
}

async function readJson(req: IncomingMessage, limit = JSON_BODY_LIMIT): Promise<Record<string, unknown>> {
  const buffer = await readBody(req, limit);
  let value: unknown;
  try {
    value = JSON.parse(buffer.toString('utf8') || '{}');
  } catch {
    throw new HttpError(400, 'body must be valid JSON');
  }
  const shaped = object(value);
  if (!shaped) throw new HttpError(400, 'body must be a JSON object');
  return shaped;
}

function shortString(value: unknown, field: string, maxLength: number): string {
  if (typeof value !== 'string' || !value || value.length > maxLength) {
    throw new HttpError(400, `${field} is invalid`);
  }
  return value;
}

function unsupportedMessage(): string {
  return `Muse Code CLI ${MINIMUM_MUSE_VERSION} or newer is required. Update Muse Code and try again.`;
}

function unavailableMessage(installation: MuseInstallation): string {
  if (!installation.installed) return 'Muse Code CLI is not installed.';
  if (!installation.supported) return unsupportedMessage();
  return 'Muse Code CLI is unavailable.';
}

/** No `auth status --json` exists: `muse usage` prints "not logged in" when logged out; META_API_KEY also counts. */
async function readAuthStatus(musePath: string): Promise<MuseAccountSummary | null> {
  if (process.env.META_API_KEY) return { loggedIn: true, email: null, subscriptionType: null, authMethod: 'api-key' };
  const { execFile } = await import('node:child_process');
  const { museCommand } = await import('../muse/command.ts');
  const command = museCommand(musePath, ['usage']);
  const { promise, resolve } = Promise.withResolvers<MuseAccountSummary | null>();
  execFile(command.executable, command.args, {
    encoding: 'utf8',
    timeout: AUTH_STATUS_TIMEOUT_MS,
    maxBuffer: 64 * 1024,
    windowsHide: true,
    windowsVerbatimArguments: command.windowsVerbatimArguments,
  }, (_error, stdout, stderr) => {
    const text = `${stdout}\n${stderr}`;
    if (/not logged in/i.test(text)) { resolve({ loggedIn: false, email: null, subscriptionType: null, authMethod: null }); return; }
    if (/missing meta credentials|run `muse login`/i.test(text)) { resolve({ loggedIn: false, email: null, subscriptionType: null, authMethod: null }); return; }
    resolve({ loggedIn: true, email: null, subscriptionType: null, authMethod: 'muse-login' });
  });
  return promise;
}

async function museStatus(): Promise<MuseAgentStatus> {
  const installation = await inspectMuseInstallation();
  if (!installation.installed) return { installed: false, version: null, account: null };
  if (!installation.supported || !installation.path) {
    return { installed: true, version: installation.version, account: null, error: unsupportedMessage() };
  }
  const account = await readAuthStatus(installation.path);
  if (!account) {
    return {
      installed: true,
      version: installation.version,
      account: null,
      error: 'Could not read Muse Code sign-in status.',
    };
  }
  return { installed: true, version: installation.version, account };
}

async function museModels(): Promise<MuseAgentModelsResponse> {
  const installation = await inspectMuseInstallation();
  if (!installation.path || !installation.supported) return { models: FALLBACK_MUSE_MODELS };
  return listMuseModels(installation.path, installation.version);
}

function parseMuseTurnRequest(body: Record<string, unknown>): MuseTurnRequest {
  return {
    requestId: shortString(body.requestId, 'requestId', 128),
    system: typeof body.system === 'string' ? body.system.slice(0, 1024 * 1024) : '',
    prompt: shortString(body.prompt, 'prompt', 2 * 1024 * 1024),
    projectId: shortString(body.projectId, 'projectId', 256),
    ...(typeof body.model === 'string' && body.model ? { model: body.model } : {}),
    ...(typeof body.sessionId === 'string' && body.sessionId ? { sessionId: body.sessionId } : {}),
    ...(body.approvalMode === 'auto' || body.approvalMode === 'manual'
      ? { approvalMode: body.approvalMode } : {}),
  };
}

function ndjsonWriter(res: ServerResponse): (event: MuseTurnStreamEvent) => void {
  let terminal = false;
  return (event) => {
    if (terminal) return;
    if (event.type === 'done' || event.type === 'error') terminal = true;
    if (!res.destroyed && !res.writableEnded) res.write(`${JSON.stringify(event)}\n`);
  };
}

function selfMcpUrl(req: IncomingMessage): string {
  const host = req.headers.host;
  if (!host || /[/\\@?#,\s]/.test(host)) throw new HttpError(400, 'invalid host header');
  const protocol = req.socket instanceof TLSSocket ? 'https' : 'http';
  return `${protocol}://${host}/api/external-mcp/mcp`;
}

/**
 * The Vite dev/embedded HTTP server this plugin is mounted on, captured so
 * in-process callers (no incoming request to read a Host header from) can
 * still reach this instance's own /api/external-mcp/mcp over loopback HTTP.
 */
let boundHttpServer: import('vite').ViteDevServer['httpServer'] = null;

function resolveSelfMcpUrl(): string {
  const address = boundHttpServer?.address();
  if (!address || typeof address === 'string') return 'http://127.0.0.1:5199/api/external-mcp/mcp';
  const isIPv6 = address.family === 'IPv6';
  const host = isIPv6
    ? `[${address.address === '::' ? '::1' : address.address}]`
    : (address.address === '0.0.0.0' ? '127.0.0.1' : address.address);
  return `http://${host}:${address.port}/api/external-mcp/mcp`;
}

async function streamTurn(req: IncomingMessage, res: ServerResponse, body: Record<string, unknown>): Promise<void> {
  const request = parseMuseTurnRequest(body);
  const installation = await inspectMuseInstallation();
  if (!installation.path || !installation.supported) throw new HttpError(503, unavailableMessage(installation));
  const mcpUrl = selfMcpUrl(req);
  res.statusCode = 200;
  res.setHeader('Content-Type', 'application/x-ndjson');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders();
  const emit = ndjsonWriter(res);
  const controller = new AbortController();
  let finished = false;
  const disconnect = () => { if (!finished) controller.abort(new Error('HTTP client disconnected.')); };
  req.once('aborted', disconnect);
  res.once('close', disconnect);
  if (req.aborted || res.destroyed) disconnect();
  try {
    await runMuseTurnReleasingEditor(installation.path, request, mcpUrl, emit, controller.signal);
  } catch {
    emit({ type: 'error', message: 'Muse Code could not run this turn.' });
    emit({ type: 'done' });
  } finally {
    finished = true;
    req.off('aborted', disconnect);
    res.off('close', disconnect);
    if (!res.destroyed && !res.writableEnded) res.end();
  }
}

function routePath(req: IncomingMessage): string {
  const pathname = new URL(req.url ?? '/', 'http://localhost').pathname;
  return pathname.startsWith('/api/muse') ? pathname.slice('/api/muse'.length) || '/' : pathname;
}

async function handleMuseRequest(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const path = routePath(req);
  if (path === '/status' && req.method === 'GET') return sendJson(res, 200, await museStatus());
  if (path === '/models' && req.method === 'GET') return sendJson(res, 200, await museModels());
  if (path === '/turn' && req.method === 'POST') return streamTurn(req, res, await readJson(req));
  const known = ['/status', '/models', '/turn'];
  if (known.includes(path)) throw new HttpError(405, 'method not allowed');
  throw new HttpError(404, 'not found');
}

function handleFailure(res: ServerResponse, error: unknown): void {
  if (res.headersSent) {
    if (!res.writableEnded && !res.destroyed) res.end();
    return;
  }
  if (error instanceof HttpError) sendJson(res, error.status, { error: error.message });
  else sendJson(res, 500, { error: 'Muse Code request failed.' });
}

export function museAgentPlugin(): Plugin {
  return {
    name: 'openchatcut-muse-agent',
    configureServer(server) {
      boundHttpServer = server.httpServer ?? null;
      server.middlewares.use('/api/muse', (req, res) => {
        void handleMuseRequest(req, res).catch((error) => handleFailure(res, error));
      });
    },
  };
}

/**
 * Internal server-side entry for the Agent run executor: runs one Claude
 * Code turn directly, without an HTTP round trip for the caller — the
 * subprocess itself still talks to /api/external-mcp/mcp over loopback HTTP,
 * since that's Muse Code CLI's only tool-calling mechanism (MCP).
 */
export async function runServerMuseTurn(
  request: MuseTurnRequest,
  emit: (event: MuseTurnStreamEvent) => void,
  signal: AbortSignal,
): Promise<void> {
  const installation = await inspectMuseInstallation();
  if (!installation.path || !installation.supported) throw new HttpError(503, unavailableMessage(installation));
  await runMuseTurnReleasingEditor(installation.path, request, resolveSelfMcpUrl(), emit, signal);
}

/** Runs one turn, then closes that turn's MCP transports so its edit sessions never stay locked. */
async function runMuseTurnReleasingEditor(
  musePath: string,
  request: MuseTurnRequest,
  mcpUrl: string,
  emit: (event: MuseTurnStreamEvent) => void,
  signal: AbortSignal,
): Promise<void> {
  const turnId = randomUUID();
  try {
    await runMuseTurn(musePath, request, mcpUrl, externalMcpToken(), emit, signal, turnId);
  } finally {
    closeMcpSessionsForTurn(turnId);
  }
}
