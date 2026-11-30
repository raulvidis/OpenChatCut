// Durable async job store (used by the server export pipeline).
import type { Plugin } from 'vite';
import { initializeGenerationJobs } from './generation-job-lifecycle.ts';

export {
  IncompleteGenerationResultError,
  generationResultCheckpoint,
  mergeGenerationResultUrls,
  requireGenerationResultUrls,
  setGenerationResultUrlAt,
} from './generation-job-types.ts';
export type {
  GenerationAcceptance,
  GenerationCleanupPolicy,
  GenerationCleanupPolicyHandler,
  GenerationJobOptions,
  GenerationJobProgress,
  GenerationJobResumer,
  GenerationJobSnapshot,
  GenerationJobStatus,
  GenerationJobSubmission,
  GenerationJobTask,
  GenerationOperationTimestamps,
  GenerationResult,
  GenerationResultCheckpoint,
  GenerationRetentionGuard,
  GenerationRetryClass,
  RegisterGenerationDownload,
  RegisterGenerationProviderTask,
  UpdateGenerationJob,
} from './generation-job-types.ts';
export {
  registerGenerationCleanupPolicy,
  registerGenerationJobResumer,
  registerGenerationRetentionGuard,
} from './generation-job-store.ts';
export {
  createGenerationJob,
  deleteGenerationJob,
  getGenerationJobSnapshot,
  initializeGenerationJobs,
  resumeGenerationJobDownload,
  waitForGenerationAcceptance,
} from './generation-job-lifecycle.ts';

/** Restore persisted async jobs (server exports) when the server starts. */
export function jobStorePlugin(): Plugin {
  return {
    name: 'openchatcut-job-store',
    configureServer(server) {
      void initializeGenerationJobs().catch((error) => {
        server.config.logger.error(`[jobs] failed to restore operations: ${error instanceof Error ? error.message : String(error)}`);
      });
    },
  };
}
