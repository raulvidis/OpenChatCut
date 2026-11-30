// Apple Silicon CPU topology. Plain ESM because bare `node` runs the Remotion
// render pipeline that imports it; cpu-topology.d.mts types it for TypeScript.
//
// Apple Silicon mixes performance (P) and efficiency (E) cores, and Node's
// availableParallelism() counts both. Work that synchronizes threads on every
// step (whisper.cpp/ggml, many parallel Chromium render tabs) runs at the pace of
// its slowest thread, so sizing it from the P-core count beats the total count.
import { execFileSync } from 'node:child_process';

let cachedPerformanceCores;

function readSysctlInteger(name) {
  try {
    const value = Number(execFileSync('/usr/sbin/sysctl', ['-n', name], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      timeout: 2_000,
    }).trim());
    return Number.isSafeInteger(value) && value > 0 ? value : null;
  } catch {
    return null;
  }
}

/**
 * Physical performance-core count on an Apple Silicon Mac, or null elsewhere
 * (or when the kernel does not expose hw.perflevel0). Read once per process.
 */
export function appleSiliconPerformanceCores({
  platform = process.platform,
  arch = process.arch,
  read,
} = {}) {
  if (platform !== 'darwin' || arch !== 'arm64') return null;
  if (read) return read('hw.perflevel0.physicalcpu');
  if (cachedPerformanceCores === undefined) {
    cachedPerformanceCores = readSysctlInteger('hw.perflevel0.physicalcpu');
  }
  return cachedPerformanceCores;
}

/**
 * CPU threads for whisper.cpp. With Metal the GPU does the heavy lifting and the
 * CPU threads mostly feed it; in CPU fallback ggml's per-op barriers make
 * E-core threads hold back the P cores. Use the P cores (2..8), else the legacy 8.
 */
export function whisperThreadCount({ performanceCores = appleSiliconPerformanceCores() } = {}) {
  if (!Number.isSafeInteger(performanceCores) || performanceCores <= 0) return 8;
  return Math.max(2, Math.min(8, performanceCores));
}
