// Types for cpu-topology.mjs (plain ESM so bare `node` can import it).

/** Physical performance-core count on Apple Silicon (hw.perflevel0), else null. */
export function appleSiliconPerformanceCores(options?: {
  platform?: NodeJS.Platform;
  arch?: string;
  read?: (name: string) => number | null;
}): number | null;

/** whisper.cpp CPU thread count: the P-core count clamped to 2..8, else 8. */
export function whisperThreadCount(options?: { performanceCores?: number | null }): number;
