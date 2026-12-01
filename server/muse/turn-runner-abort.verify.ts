import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmod, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runMuseTurn } from './turn-runner.ts';
import type { MuseTurnStreamEvent } from '../../shared/muse-agent.ts';

/**
 * Aborting a turn must stop the `muse acp` process tree, not just the shell.
 *
 * On Windows `museCommand()` runs a `.cmd` through cmd.exe, so the CLI is a
 * grandchild of the spawned child. `child.kill()` alone ends cmd.exe and lets
 * the CLI keep a live MCP bearer token after Stop. This verifies the whole
 * tree is gone once the turn settles. On other platforms the spawned child is
 * the CLI itself, so the same test covers the plain kill path.
 */
const FAKE_ACP_HANG = String.raw`
import { writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
const args = process.argv.slice(2);
if (!args.includes('acp')) process.exit(61);
const rl = createInterface({ input: process.stdin, crlfDelay: Infinity });
const send = (msg) => process.stdout.write(JSON.stringify(msg) + '\n');
rl.on('line', (raw) => {
  let msg; try { msg = JSON.parse(raw); } catch { return; }
  if (msg.method === 'initialize') { send({ jsonrpc: '2.0', id: msg.id, result: { protocolVersion: 1 } }); return; }
  if (msg.method === 'initialized') return;
  if (msg.method === 'session/new') { send({ jsonrpc: '2.0', id: msg.id, result: { sessionId: 'fake-session-hang' } }); return; }
  if (msg.method === 'session/set_mode') { send({ jsonrpc: '2.0', id: msg.id, result: {} }); return; }
  if (msg.method === 'session/prompt') {
    const text = msg.params?.prompt?.[0]?.text ?? '';
    const marker = 'hang-forever:';
    const idx = text.indexOf(marker);
    if (idx !== -1) {
      const pidPath = text.slice(idx + marker.length).trim().split(/\s/)[0];
      writeFileSync(pidPath, String(process.pid));
    }
    return; // never answer the prompt
  }
  if (typeof msg.id === 'number') send({ jsonrpc: '2.0', id: msg.id, result: {} });
});
`;

const dir = await mkdtemp(join(tmpdir(), 'occ-muse-abort-'));
const pidFile = join(dir, 'child.pid');
const scriptPath = join(dir, 'fake-muse.mjs');
await writeFile(scriptPath, FAKE_ACP_HANG, 'utf8');
let shimPath = scriptPath;
if (process.platform === 'win32') {
  shimPath = join(dir, 'muse.cmd');
  await writeFile(shimPath, `@echo off\r\n"${process.execPath}" "${scriptPath}" %*\r\n`, 'utf8');
} else {
  await writeFile(scriptPath, `#!/usr/bin/env node\n${FAKE_ACP_HANG}`, 'utf8');
  await chmod(scriptPath, 0o755);
}

const pidAlive = (pid: number): boolean => {
  try { process.kill(pid, 0); return true; } catch { return false; }
};

const deadline = Date.now() + 20_000;
const control = new AbortController();
const events: MuseTurnStreamEvent[] = [];
const turn = runMuseTurn(
  shimPath,
  { requestId: 'abort-1', system: 'sys', prompt: `hang-forever:${pidFile}`, projectId: 'proj-1' },
  'http://127.0.0.1:5199/api/external-mcp/mcp',
  'token',
  (event) => events.push(event),
  control.signal,
);

let childPid = 0;
while (Date.now() < deadline) {
  try {
    childPid = Number((await readFile(pidFile, 'utf8')).trim());
    if (childPid > 0) break;
  } catch { /* not written yet */ }
  await new Promise((resolve) => setTimeout(resolve, 50));
}
assert(childPid > 0, 'the fake muse child never started');
assert(pidAlive(childPid), 'the child should be running before the abort');
assert.ok(events.some((e) => e.type === 'session'), 'session was announced before the hang');

control.abort();
const settled = await Promise.race([
  turn.then(() => 'settled' as const),
  new Promise<'timeout'>((resolve) => setTimeout(() => resolve('timeout'), 10_000)),
]);
assert.equal(settled, 'settled', 'the aborted turn never settled');

const goneBy = Date.now() + 10_000;
while (pidAlive(childPid) && Date.now() < goneBy) {
  await new Promise((resolve) => setTimeout(resolve, 50));
}
const stillAlive = pidAlive(childPid);
const remaining = stillAlive
  ? spawnSync('tasklist', ['/FI', `PID eq ${childPid}`, '/NH'], { encoding: 'utf8' }).stdout?.trim()
  : '';
if (stillAlive && process.platform === 'win32') {
  spawnSync('taskkill', ['/pid', String(childPid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
}
await rm(dir, { recursive: true, force: true }).catch(() => {});

assert.equal(stillAlive, false, `the muse child ${childPid} survived the abort: ${remaining}`);
assert.equal(events.some((event) => event.type === 'error'), false, 'an aborted turn reports no error');

console.log('muse abort kills the ACP process tree');
