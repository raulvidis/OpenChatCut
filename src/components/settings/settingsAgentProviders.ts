import {
  LLM_PROVIDER_PRESETS,
  isLocalLlmProvider,
  llmProviderConfigNames,
} from '../../../shared/llm-providers';
import type { VendorId } from './vendorIcons';
import { secret, text, type SettingsVendorPage } from './settingsFields';

const llmPage = (preset: (typeof LLM_PROVIDER_PRESETS)[number]): SettingsVendorPage => {
  const names = llmProviderConfigNames(preset.id);
  return {
    key: `llm/${preset.id}`,
    vendor: preset.id as VendorId,
    title: preset.label,
    note: preset.id === 'anthropic'
      ? 'The built-in Agent can use an Anthropic API Key, or sign in with a Claude subscription on the "Anthropic · Claude Code" page below (no API Key needed).'
        + 'Standalone Claude Code sessions can also drive OpenChatCut via "External Agent access (MCP)".'
      : 'Each provider keeps its own endpoint, key, and model. Test the connection, then choose from the models returned by that API.',
    ...(preset.id === 'anthropic'
      ? { noteAction: { label: 'External agents (MCP)', action: 'open-mcp-guide' } }
      : {}),
    fields: [
      {
        name: names.baseUrl,
        label: 'API URL',
        kind: 'text',
        defaultLabel: preset.baseUrl,
        note: 'Enter the complete API prefix. You can use the official endpoint, your own gateway, or a compatible relay.',
      },
      secret(names.apiKey, isLocalLlmProvider(preset.id) ? 'API Key (optional)' : 'API Key'),
      ...(preset.id === 'openai' ? [{
        name: 'LLM_OPENAI_API_MODE',
        label: 'API format',
        kind: 'select' as const,
        defaultLabel: 'Responses API (recommended)',
        note: 'Choose the protocol your service actually supports. OpenAI uses the Responses API; compatible services use Chat Completions.',
        options: [{ value: 'chat', label: 'Chat Completions API' }],
      }] : []),
      {
        name: names.model,
        label: 'Model',
        kind: 'text',
        defaultLabel: preset.defaultModel,
        discoverableModel: true,
        note: 'After testing, choose a returned model or enter a model ID manually.',
        options: [{ value: preset.defaultModel, label: preset.defaultModel }],
      },
    ],
  };
};

const CODEX_PAGE: SettingsVendorPage = {
  key: 'llm/codex',
  vendor: 'openai',
  title: 'OpenAI · Codex',
  connection: 'codex',
  note: 'Sign in with a ChatGPT subscription. The official Codex CLI manages credentials, renewal, and logout; OpenChatCut never reads or displays OAuth credentials.',
  fields: [
    {
      name: 'CODEX_MODEL', label: 'Codex model', kind: 'text',
      defaultLabel: 'Codex default model', discoverableModel: true,
      note: 'After signing in, load the models available to this account or enter a model ID manually.',
    },
    {
      name: 'CODEX_REASONING_EFFORT', label: 'Reasoning effort', kind: 'select',
      options: [{ value: '', label: 'Model default' }],
      note: 'Load models to see the effort levels supported by the current model. Leave this unset to use the model default.',
    },
  ],
};

const COPILOT_PAGE: SettingsVendorPage = {
  key: 'llm/copilot',
  vendor: 'copilot',
  title: 'GitHub Copilot',
  connection: 'copilot',
  note: 'Use a GitHub Copilot subscription: the official Copilot CLI manages sign-in and credentials (run copilot login in a terminal),'
    + 'OpenChatCut drives the editing tools directly via the Copilot SDK and never reads or displays credentials.'
    + 'Session state is isolated in ~/.openchatcut/copilot and does not affect your own ~/.copilot.',
  fields: [
    {
      name: 'COPILOT_MODEL', label: 'Copilot model', kind: 'text',
      defaultLabel: 'Copilot default model', discoverableModel: true,
      note: 'After signing in, load the models available to this subscription or enter a model ID manually. Only tool-calling models can be used for editing.',
    },
    {
      name: 'COPILOT_REASONING_EFFORT', label: 'Reasoning effort', kind: 'select',
      options: [{ value: '', label: 'Model default' }],
      note: 'Load models to see the effort levels supported by the current model. Leave this unset to use the model default.',
    },
  ],
};

const CLAUDE_CODE_PAGE: SettingsVendorPage = {
  key: 'llm/claude-code',
  vendor: 'anthropic',
  title: 'Anthropic · Claude Code',
  connection: 'claude-code',
  note: 'Sign in with a Claude subscription; the official Claude Code CLI manages credentials, renewal and sign-out. OpenChatCut never reads or displays OAuth credentials.'
    + 'After signing in by running claude auth login in a terminal (or claude setup-token for a long-lived token), click "Re-check".',
  fields: [
    {
      name: 'CLAUDE_CODE_MODEL', label: 'Claude Code model', kind: 'text',
      defaultLabel: 'Claude Code default model', discoverableModel: true,
      note: 'After signing in, choose from the available models or enter an alias manually (e.g. sonnet / opus / haiku).',
    },
  ],
};

const MUSE_PAGE: SettingsVendorPage = {
  key: 'llm/muse',
  vendor: 'muse',
  title: 'Meta · Muse',
  connection: 'muse',
  note: 'Sign in with Muse; the Muse CLI manages credentials and renewal. OpenChatCut never reads or displays credentials.'
    + 'After signing in by running muse login in a terminal, click "Recheck".',
  fields: [
    {
      name: 'MUSE_MODEL', label: 'Muse model', kind: 'text',
      defaultLabel: 'Muse default model', discoverableModel: true,
      note: 'After signing in, choose from the available models or enter a model ID manually (e.g. muse-wonder-1.0).',
    },
  ],
};

const XAI_OAUTH_PAGE: SettingsVendorPage = {
  key: 'llm/xai-oauth', vendor: 'xai-oauth', title: 'xAI · Grok (Subscription sign-in)',
  connection: 'xai-oauth',
  note: 'Sign in with your SuperGrok or X Premium+ subscription: the official Grok CLI owns login and credentials (run grok login in a terminal); OpenChatCut imports the session and refreshes it automatically, and never reads or displays OAuth credentials.',
  fields: [{
    name: 'LLM_XAI_OAUTH_MODEL', label: 'Model', kind: 'text', defaultLabel: 'grok-4.6',
    discoverableModel: true,
    note: 'After testing, choose a returned model or enter a model ID manually.',
    options: [{ value: 'grok-4.6', label: 'grok-4.6' }],
  }],
};

// Sponsored placement: OFox sits 4th in Agent Brain (Anthropic, OpenAI,
// OpenAI · Codex, OFox), independent of its position in LLM_PROVIDER_PRESETS.
const OFOX_PRESET = LLM_PROVIDER_PRESETS.find((preset) => preset.id === 'ofox');
const AGENT_VENDOR_PAGES: readonly SettingsVendorPage[] = LLM_PROVIDER_PRESETS.flatMap((preset) => {
  if (preset.id === 'xai-oauth') return [XAI_OAUTH_PAGE];
  if (preset.id === 'ofox') return [];
  const page = llmPage(preset);
  if (preset.id === 'anthropic') return [page, CLAUDE_CODE_PAGE, MUSE_PAGE];
  if (preset.id !== 'openai') return [page];
  return OFOX_PRESET
    ? [page, CODEX_PAGE, llmPage(OFOX_PRESET), COPILOT_PAGE]
    : [page, CODEX_PAGE, COPILOT_PAGE];
});

const VISION_PAGE: SettingsVendorPage = {
  key: 'llm/vision', vendor: 'vision', title: 'Vision understanding', fields: [],
};

export const PROXY_PAGE: SettingsVendorPage = {
  key: 'agent/proxy', vendor: 'proxy', title: 'Network proxy', kind: 'settings',
  note: 'If access to overseas models (Gemini / OpenAI / Anthropic / Mistral, etc.) fails from your network,'
    + 'you can enter a local proxy address here (e.g. http://127.0.0.1:7890).'
    + 'Leave empty to use the system environment variables (HTTPS_PROXY / HTTP_PROXY).'
    + 'Applies to: Agent models, AI generation, model downloads, R2 cloud sync.',
  fields: [text('PROXY_URL', 'Proxy URL', 'Example: http://127.0.0.1:7890')],
};

export const AGENT_VENDOR_PAGES_WITH_VISION: readonly SettingsVendorPage[] = [
  ...AGENT_VENDOR_PAGES,
  VISION_PAGE,
];
