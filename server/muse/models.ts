import { execFile } from 'node:child_process';
import type { MuseAgentModel, MuseAgentModelsResponse } from '../../shared/muse-agent.ts';
import { museCommand } from './command.ts';
import { childEnvironment } from './turn-runner.ts';

const MODELS_TIMEOUT_MS = 10_000;
const SUCCESS_TTL_MS = 10 * 60_000;
const FAILURE_TTL_MS = 30_000;

export const FALLBACK_MUSE_MODELS: readonly MuseAgentModel[] = [
  { id: 'muse-wonder-1.0', label: 'Muse Wonder 1.0', isDefault: true },
  { id: 'muse-ember-1.0', label: 'Muse Ember 1.0', isDefault: false },
  { id: 'muse-spark-1.3', label: 'Muse Spark 1.3', isDefault: false },
  { id: 'muse-spark-1.2', label: 'Muse Spark 1.2', isDefault: false },
];

/** Parse `muse exec --list-models` output (one id per line, possibly with labels). Pure. */
export function parseMuseModels(output: string): MuseAgentModel[] | null {
  const seen = new Map<string, MuseAgentModel>();
  for (const rawLine of output.split('\n')) {
    const line = rawLine.trim();
    const match = line.match(/\b(muse-[a-z0-9]+(?:-[a-z0-9]+)*-\d+\.\d+)\b/i);
    if (!match) continue;
    const id = match[1];
    if (!seen.has(id)) seen.set(id, { id, label: id, isDefault: seen.size === 0 });
  }
  return seen.size ? [...seen.values()] : null;
}

export async function requestMuseModels(musePath: string, timeoutMs = MODELS_TIMEOUT_MS): Promise<MuseAgentModel[]> {
  const command = museCommand(musePath, ['exec', '--list-models']);
  const { promise, resolve, reject } = Promise.withResolvers<MuseAgentModel[]>();
  execFile(command.executable, command.args, {
    encoding: 'utf8', timeout: timeoutMs, maxBuffer: 256 * 1024, env: childEnvironment(),
    windowsHide: true, windowsVerbatimArguments: command.windowsVerbatimArguments,
  }, (error, stdout, stderr) => {
    if (error) { reject(error); return; }
    const models = parseMuseModels(`${stdout}\n${stderr}`);
    if (models) resolve(models); else reject(new Error('Muse returned no usable models.'));
  });
  return promise;
}

interface CacheEntry { readonly expires: number; readonly models: readonly MuseAgentModel[] }
const cache = new Map<string, CacheEntry>();
const inflight = new Map<string, Promise<readonly MuseAgentModel[]>>();

/** Never rejects: failures answer with the fallback list (mirrors listClaudeCodeModels). */
export async function listMuseModels(musePath: string, version: string | null, timeoutMs = MODELS_TIMEOUT_MS): Promise<MuseAgentModelsResponse> {
  const key = `${musePath}\n${version ?? ''}`;
  const cached = cache.get(key);
  if (cached && cached.expires > Date.now()) return { models: cached.models };
  let pending = inflight.get(key);
  if (!pending) {
    pending = requestMuseModels(musePath, timeoutMs).then(
      (models) => { cache.set(key, { expires: Date.now() + SUCCESS_TTL_MS, models }); return models; },
      () => { cache.set(key, { expires: Date.now() + FAILURE_TTL_MS, models: FALLBACK_MUSE_MODELS }); return FALLBACK_MUSE_MODELS; },
    ).finally(() => inflight.delete(key));
    inflight.set(key, pending);
  }
  return { models: await pending };
}
export function clearMuseModelCache(): void { cache.clear(); }
