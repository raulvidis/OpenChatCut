// Server-side plugin assembly (single source of truth): native shared storage + key-gated connect middleware and respective keystores
// Getter configuration, extracted from config/vite.config.ts as is. The two hosts share the same assembly and ensure the same API:
// - config/vite.config.ts → dev server(vite mount)
// - desktop/embedded-server.ts → Electron production shell (stub mounting)
// Getter reads keystore immediately - the next request will take effect after the setting panel is saved, no need to restart.
import type { Plugin } from "vite";
import { crossOriginIsolationPlugin } from "./cross-origin-isolation.ts";
import { storageLifecyclePlugin } from './storage-lifecycle.ts';
import { projectStorePlugin } from "./project-store-plugin.ts";
import { extensionStorePlugin } from "./extension-store.ts";
import { exportPlugin } from "./export.ts";
import { exportQaPlugin } from "./export-qa.ts";
import { exportDestinationPlugin } from "./export-destination.ts";
import { exportMediaSourcesPlugin } from "./export-media-sources.ts";
import { exportStagePlugin } from "./export-stage.ts";
import { uploadPlugin } from "./upload.ts";
import { uploadMultipartPlugin } from "./upload-multipart.ts";
import { extractAudioPlugin } from "./extract-audio.ts";
import { hfProxyPlugin } from "./hf-proxy.ts";
import { asrModelsPlugin } from "./asr-models.ts";
import { modelPacksPlugin } from "./model-packs.ts";
import { assemblyAiUploadPlugin } from "./assemblyai-upload.ts";
import { transcriptionPlugin } from "./transcription.ts";
import { extractFramesPlugin } from "./extract-frames.ts";
import { sceneDetectionPlugin } from "./scene-detection.ts";
import { autoGradePlugin } from "./auto-grade.ts";
import { mediaPreviewPlugin } from "./media-preview.ts";
import { isolateVoicePlugin } from "./isolate-voice.ts";
import { normalizeMediaPlugin } from "./normalize-media.ts";
import { probeMediaPlugin } from "./probe-media.ts";
import { transcriptionOptions } from "./media-provider-config.ts";
import { e2bPlugin } from "./e2b.ts";
import { jobStorePlugin } from "./generation-jobs.ts";
import { subtitleExportPlugin } from "./subtitles.ts";
import { settingsPlugin } from "./settings.ts";
import { skillFilesPlugin } from "./skill-files.ts";
import { skillInstallPlugin } from "./skill-install.ts";
import { skillExecPlugin } from "./skill-exec.ts";
import { externalAgentPlugin } from "./external-agent.ts";
import { codexAgentPlugin } from "./codex-agent.ts";
import { copilotAgentPlugin } from "./copilot-agent.ts";
import { claudeCodeAgentPlugin } from "./claude-code-agent.ts";
import { museAgentPlugin } from "./muse-agent.ts";
import { xaiOauthPlugin } from "./xai-oauth.ts";
import { llmProxyPlugin } from "./llm-proxy.ts";
import { agentRunsPlugin } from "../agent-runs/routes.ts";
import { localMediaPlugin } from "./local-media.ts";
import { resourcePreviewPlugin } from "./resource-preview.ts";
import { getKey } from "../keystore.ts";

import { installSystemProxy } from '../net.ts';
import { requestShapeGatePlugin } from './request-shape-gate';
import { systemFontsPlugin } from './system-fonts.ts';

export function serverPlugins(options: { projectStoreHttp?: boolean } = {}): Plugin[] {
  installSystemProxy();
  return [
    requestShapeGatePlugin(),
    systemFontsPlugin(),
    crossOriginIsolationPlugin(),
    storageLifecyclePlugin(),
    llmProxyPlugin(),
    xaiOauthPlugin(),
    agentRunsPlugin(),
    localMediaPlugin(),
    skillFilesPlugin(),
    skillInstallPlugin(),
    skillExecPlugin(),
    resourcePreviewPlugin({
      get token() {
        return getKey("RESOURCE_PREVIEW_TOKEN");
      },
    }),
    projectStorePlugin({ http: options.projectStoreHttp }),
    extensionStorePlugin(),
    externalAgentPlugin(),
    codexAgentPlugin(),
    copilotAgentPlugin(),
    claudeCodeAgentPlugin(),
    museAgentPlugin(),
    settingsPlugin(),
    exportStagePlugin(),
    exportPlugin(),
    exportDestinationPlugin(),
    exportMediaSourcesPlugin(),
    exportQaPlugin(),
    uploadMultipartPlugin(),
    uploadPlugin(),
    extractAudioPlugin(),
    hfProxyPlugin(),
    asrModelsPlugin(),
    modelPacksPlugin(),
    assemblyAiUploadPlugin(),
    transcriptionPlugin(transcriptionOptions()),
    extractFramesPlugin(),
    sceneDetectionPlugin(),
    autoGradePlugin(),
    mediaPreviewPlugin(),
    isolateVoicePlugin(),
    normalizeMediaPlugin(),
    probeMediaPlugin(),
    jobStorePlugin(),
    subtitleExportPlugin(),
    e2bPlugin({
      get apiKey() {
        return getKey("E2B_API_KEY");
      },
      get template() {
        return getKey("E2B_TEMPLATE") || undefined;
      },
    }),
  ];
}
