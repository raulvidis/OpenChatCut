export interface MuseAccountSummary {
  readonly loggedIn: boolean;
  readonly email: string | null;
  readonly subscriptionType: string | null;
  readonly authMethod: string | null;
}
export interface MuseAgentStatus {
  readonly installed: boolean;
  readonly version: string | null;
  readonly account: MuseAccountSummary | null;
  readonly error?: string;
}
export interface MuseAgentModel {
  readonly id: string;
  readonly label: string;
  readonly isDefault: boolean;
}
export interface MuseAgentModelsResponse {
  readonly models: readonly MuseAgentModel[];
  readonly error?: string;
}
export interface MuseTurnRequest {
  readonly requestId: string;
  readonly system: string;
  readonly prompt: string;
  readonly projectId: string;
  readonly model?: string;
  readonly sessionId?: string;
  readonly approvalMode?: 'manual' | 'auto';
  readonly reasoningEffort?: string;
}
/** Display-only events: Muse's own MCP client executes tools itself via ACP mcpServers. */
export type MuseTurnStreamEvent =
  | { readonly type: 'session'; readonly sessionId: string }
  | { readonly type: 'text-delta'; readonly delta: string; readonly startsMessage?: true }
  | { readonly type: 'thinking-delta'; readonly delta: string; readonly startsMessage?: true }
  | { readonly type: 'tool-start'; readonly callId: string; readonly name: string; readonly args: unknown }
  | { readonly type: 'tool-end'; readonly callId: string; readonly name: string; readonly args: unknown; readonly result: unknown; readonly success: boolean }
  | { readonly type: 'context-usage'; readonly inputTokens: number; readonly contextWindowTokens?: number; readonly outputTokens?: number; readonly cacheReadTokens?: number }
  | { readonly type: 'error'; readonly message: string }
  | { readonly type: 'done' };
