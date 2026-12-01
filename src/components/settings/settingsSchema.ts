// Set the information architecture of the panel (first-level classification → second-level capability group → third-level provider page → fields) and pure display logic.
// Three columns: Left tree = Category → Capability; Middle column = Vendor list under this capability; Right column = Configuration page of the selected vendor.
// Agent LLM saves independent API URLs, API Keys and models for each vendor; the capability to generate classes can be additionally provided
// Default provider route. Layout/interaction is in SettingsDialog.tsx, vendor icons are in vendorIcons.tsx.
// Security invariant: the secret field only has a Boolean status, and the value will never be backfilled; the model/routing field is a non-secret configuration,
// The current value is echoed through the models channel of GET /api/keys (server-side NON_SECRET_NAMES whitelist).
import { t } from '../../i18n/locale';
import {
  isLocalLlmProvider,
  llmProviderConfigNames,
} from '../../../shared/llm-providers';
import type { CodexAgentStatus } from '../../../shared/codex-agent';
import type { CopilotAgentStatus } from '../../../shared/copilot-agent';
import type { ClaudeCodeAgentStatus } from '../../../shared/claude-code-agent';
import type { MuseAgentStatus } from '../../../shared/muse-agent';
import {
  directory,
  secret,
  text,
  type KeyStatusResponse,
  type SelectOption,
  type SettingsCategory,
  type SettingsField,
  type SettingsGroup,
  type SettingsVendorPage,
} from './settingsFields';
import {
  LOCAL_ASR_SETTINGS_ROUTE,
  ROUTE_NEEDS,
  TRANSCRIPTION_SETTINGS_GROUP,
  localAsrPage,
} from './settingsMediaProviders';
import { AGENT_VENDOR_PAGES_WITH_VISION, PROXY_PAGE } from './settingsAgentProviders';

export type {
  FieldKind,
  KeyState,
  KeyStatusResponse,
  SelectOption,
  SettingsCategory,
  SettingsField,
  SettingsGroup,
  SettingsVendorPage,
} from './settingsFields';

export const SETTINGS_CATEGORIES: readonly SettingsCategory[] = [
  {
    key: 'agent', title: 'Agent Model', icon: 'sparkles',
    groups: [
      { key: 'llm', title: 'Agent Brain',
        hint: 'Core of chat and tool calls — chat is unavailable until configured.',
        vendors: AGENT_VENDOR_PAGES_WITH_VISION },
    ],
  },
  {
    key: 'proxy', title: 'Network proxy', icon: 'plug',
    groups: [
      { key: 'proxy', title: 'Network proxy', hint: 'Configure the proxy URL used by the server to access overseas APIs.', vendors: [PROXY_PAGE] },
    ],
  },
  {
    key: 'assets', title: 'Transcription', icon: 'folder',
    groups: [
      TRANSCRIPTION_SETTINGS_GROUP,
    ],
  },
  {
    key: 'cloud', title: 'Storage', icon: 'cloud',
    groups: [
      { key: 'storage', title: 'Default project location', hint: 'The default location for new projects and generated media, plus optional R2 cloud backup.',
        vendors: [
          { key: 'storage/projects', vendor: 'localdisk', title: 'Default project location',
            note: 'New projects, version history and app-generated media are stored here. On desktop, files and folders dragged in from outside stay in their original location,'
              + 'and the project only references them; in the browser a managed copy is uploaded. Restart the app for changes to take effect.',
            fields: [
              directory('OPENCHATCUT_DATA_DIR', 'Default project location', 'Default app data folder',
                'On desktop, click "Choose folder"; you can also type an absolute path (~/ accepted). Clear it to return to the default folder.'),
            ] },
          { key: 'storage/r2', vendor: 'r2', title: 'Cloudflare R2',
            note: 'When not configured, media is stored only on this machine. When configured: every upload is also written to R2 (the bucket stays private,'
              + 'reads go through the local server, src paths unchanged); files missing locally are fetched from the cloud automatically. Changes take effect immediately.'
              + 'Create a bucket in the R2 console → R2 API Token (Object Read & Write) to get the four values below.',
            fields: [
              { name: 'R2_ENABLED', label: 'Cloud sync', kind: 'toggle',
                note: 'When off, new uploads stay local only (keys kept, files already in the cloud unaffected); re-enable to resume write-through.' },
              secret('R2_ACCOUNT_ID', 'Account ID'),
              secret('R2_ACCESS_KEY_ID', 'Access Key ID'),
              secret('R2_SECRET_ACCESS_KEY', 'Secret Access Key'),
              secret('R2_BUCKET', 'Bucket name'),
            ] },
        ] },
    ],
  },
  {
    key: 'tools', title: 'Power Tools', icon: 'sliders',
    groups: [
      { key: 'sandbox', title: 'Sandbox Execution', hint: 'run_code · Run ffmpeg / node / python in a cloud sandbox.',
        vendors: [
          { key: 'sandbox/e2b', vendor: 'e2b', title: 'E2B',
            note: 'An isolated cloud Linux sandbox that never touches local files. The Agent uses it for run_code: ffprobe to probe media duration / '
              + 'dimensions and codecs, ffmpeg to transcode / extract frames / process audio and video, and running node / python skill scripts; results are sent back and'
              + 'applied to the timeline by local tools. If not configured, only these tools are affected; editing and preview work as usual.',
            fields: [
              secret('E2B_API_KEY', 'API Key'),
              text('E2B_TEMPLATE', 'Template ID (optional)', undefined,
                'The default template has no ffmpeg; for transcode / frame-extraction tasks, build a template with ffmpeg and enter its ID.'),
            ] },
        ] },
    ],
  },
  {
    key: 'interface', title: 'Interface', icon: 'layoutPanel',
    groups: [
      { key: 'display', title: 'Show', hint: 'Interface scale and display settings.',
        vendors: [
          { key: 'display/scale', vendor: 'localasr', title: 'Interface scale',
            note: 'Adjust the entire editor scale (80%–150%). Desktop changes apply immediately after saving; Ctrl/Cmd + +/- adjusts quickly, and Ctrl/Cmd + 0 resets. In the browser, use the browser zoom controls.',
            fields: [
              { name: 'UI_SCALE', label: 'Interface scale', kind: 'select', defaultLabel: '100%',
                options: [
                  { value: '0.8', label: '80%' },
                  { value: '0.9', label: '90%' },
                  { value: '1', label: '100%' },
                  { value: '1.1', label: '110%' },
                  { value: '1.25', label: '125%' },
                  { value: '1.5', label: '150%' },
                ] },
            ] },
        ] },
    ],
  },
  {
    key: 'local', title: 'Local models', icon: 'database',
    groups: [
      { key: 'local', title: 'Local models', hint: 'Local transcription, beat/music analysis, and visual semantic search. Models are installed on demand and data stays on this machine.',
        vendors: [
          { key: LOCAL_ASR_SETTINGS_ROUTE, vendor: 'localasr', title: 'Local transcription', icon: 'mic', kind: 'local-models', fields: localAsrPage.fields },
          { key: 'local/music/packs', vendor: 'localasr', title: 'Beat and music analysis', icon: 'music', kind: 'local-models', fields: [] },
          { key: 'local/semantic/setup', vendor: 'localasr', title: 'Visual semantic search', icon: 'search', kind: 'local-models', fields: [] },
        ] },
    ],
  },
];

/** Temporary changes: field name in map = temporary storage; '' = clear explicitly (model fields will return to default).*/
export type StagedValues = Record<string, string>;

export function omitKey(obj: StagedValues, name: string): StagedValues {
  return Object.fromEntries(Object.entries(obj).filter(([k]) => k !== name));
}

/** '' is explicitly cleared and sent as is; non-null values ​​are sent after trimming; pure blank input is regarded as unchanged (to prevent misclearing).*/
export function buildPatch(values: StagedValues): Record<string, string> {
  const patch: Record<string, string> = {};
  for (const [name, raw] of Object.entries(values)) {
    if (raw === '') patch[name] = '';
    else if (raw.trim() !== '') patch[name] = raw.trim();
  }
  return patch;
}

export function savedMessage(): string {
  return t('Saved · Tools take effect immediately; the Agent sees it from the next message');
}

/** Whether the field goes through the non-confidential models value channel (current value echo; temporary baseline = current value on the server; clear = return to default).*/
export function isModelField(field: SettingsField): boolean {
  return field.kind === 'select' || field.kind === 'toggle' || field.defaultLabel !== undefined;
}

/** Current model/routing value on the server ('' = not set = use default).*/
export function modelValue(status: KeyStatusResponse | null, name: string): string {
  return status?.models?.[name] ?? '';
}

/** provider page "Configured": Every secret field on the page is configured; */
export function vendorConfigured(
  status: KeyStatusResponse | null,
  page: SettingsVendorPage,
  codexStatus?: CodexAgentStatus | null,
  copilotStatus?: CopilotAgentStatus | null,
  claudeCodeStatus?: ClaudeCodeAgentStatus | null,
  museStatus?: MuseAgentStatus | null,
): boolean {
  if (page.connection === 'codex') {
    return Boolean(codexStatus?.installed && codexStatus.account?.type === 'chatgpt');
  }
  if (page.connection === 'copilot') {
    return Boolean(copilotStatus?.installed && copilotStatus.supported && copilotStatus.authenticated);
  }
  if (page.connection === 'claude-code') {
    return Boolean(claudeCodeStatus?.installed && claudeCodeStatus.account?.loggedIn);
  }
  if (page.connection === 'muse') {
    return Boolean(museStatus?.installed && museStatus.account?.loggedIn);
  }
  if (page.connection === 'xai-oauth') {
    return Boolean(status?.keys?.LLM_XAI_OAUTH_API_KEY?.configured);
  }
  if (!status) return false;
  if (isLocalLlmProvider(page.vendor)) {
    const names = llmProviderConfigNames(page.vendor);
    return Boolean(status.models[names.model]?.trim());
  }
  const secrets = page.fields.filter((f) => f.kind === 'secret');
  if (secrets.length === 0) return page.fields.some((f) => Boolean(status.keys[f.name]?.configured));
  return secrets.every((f) => Boolean(status.keys[f.name]?.configured));
}
/** Determination of configured capability group: LLM and proxy are page-backed; others use server capability flags. */
export function groupConfigured(
  status: KeyStatusResponse | null,
  group: SettingsGroup,
  codexStatus?: CodexAgentStatus | null,
  copilotStatus?: CopilotAgentStatus | null,
  claudeCodeStatus?: ClaudeCodeAgentStatus | null,
  museStatus?: MuseAgentStatus | null,
): boolean {
  if (group.key === 'llm' || group.key === 'proxy') {
    return group.vendors.some((page) =>
      vendorConfigured(status, page, codexStatus, copilotStatus, claudeCodeStatus, museStatus));
  }
  return status ? Boolean(status.caps[group.key]) : false;
}

/** Classification logo: Number of configured capabilities/Total number of capabilities (capability level count).*/
export function categoryGroupStats(
  status: KeyStatusResponse | null,
  category: SettingsCategory,
  codexStatus?: CodexAgentStatus | null,
  copilotStatus?: CopilotAgentStatus | null,
  claudeCodeStatus?: ClaudeCodeAgentStatus | null,
  museStatus?: MuseAgentStatus | null,
): { done: number; total: number } {
  return {
    done: category.groups
      .filter((group) =>
        groupConfigured(status, group, codexStatus, copilotStatus, claudeCodeStatus, museStatus)).length,
    total: category.groups.length,
  };
}

/** Select key → ability group in the left tree (the group key is globally unique); if not found, fall back to the first group.*/
export function findGroup(key: string): SettingsGroup {
  return SETTINGS_CATEGORIES.flatMap((c) => c.groups).find((g) => g.key === key)
    ?? SETTINGS_CATEGORIES[0].groups[0];
}

/** Complete options for select rendering: insert "default (xxx)" before model select; routing select comes with "ask every time".*/
export function selectOptions(field: SettingsField): readonly SelectOption[] {
  const base = field.options ?? [];
  if (field.defaultLabel === undefined) return base;
  return [{ value: '', label: t('Default ({name})', { name: t(field.defaultLabel) }) }, ...base];
}

// Routing requirements live beside the provider groups so settings and capability
// expansion share one focused provider-data surface.

/** Routing drop-down option copy: Add the "(not configured)" suffix when the provider has not configured it, and it is still optional (there is a fallback inquiry guardrail on the Agent side).
 * Non-routing select (model drop-down) returns unchanged.*/
export function selectOptionLabel(
  status: KeyStatusResponse | null, field: SettingsField, opt: SelectOption,
): string {
  if (!field.name.startsWith('PREFERRED_') || opt.value === '') return t(opt.label);
  const needs = ROUTE_NEEDS[opt.value];
  const has = (n: string): boolean => Boolean(status?.keys[n]?.configured);
  const ok = Boolean(needs?.some((group) => group.every(has)));
  return ok ? t(opt.label) : t('{name} (not configured)', { name: t(opt.label) });
}

/** Input box placeholder: secret / Ordinary text never backfills, only describes the status; model text describes the default value.*/
export function fieldPlaceholder(field: SettingsField, configured: boolean, stagedClear: boolean): string {
  if (isModelField(field)) {
    if (stagedClear) return t('Restore default · Takes effect after save');
    return field.defaultLabel ? t('Default {name}', { name: t(field.defaultLabel) }) : t('Default');
  }
  if (stagedClear) return t('Will be cleared · Takes effect after save');
  if (configured) return field.placeholder ? t('Customized · Leave empty to keep') : t('Configured · Leave empty to keep');
  return field.placeholder ? t(field.placeholder) : t('Not configured · Paste to enable');
}
