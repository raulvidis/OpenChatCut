import {
  modelText,
  routeSelect,
  secret,
  text,
  type SettingsField,
  type SettingsGroup,
  type SettingsVendorPage,
} from './settingsFields';


const COMMON_TRANSCRIPTION_FIELDS: readonly SettingsField[] = [
  {
    name: 'TRANSCRIPTION_LANGUAGE',
    label: 'Transcription language',
    kind: 'select',
    defaultLabel: 'Chinese (zh)',
    options: [
      { value: 'zh', label: 'Chinese (zh)' },
      { value: 'en', label: 'English (en)' },
      { value: 'it', label: 'Italian (it)' },
      { value: 'ja', label: 'Japanese (ja)' },
      { value: 'ko', label: 'Korean (ko)' },
      { value: 'es', label: 'Spanish (es)' },
      { value: 'fr', label: 'French (fr)' },
      { value: 'de', label: 'German (de)' },
      { value: 'ru', label: 'Russian (ru)' },
      { value: 'pt', label: 'Portuguese (pt)' },
      { value: 'ro', label: 'Romanian (ro)' },
    ],
  },
  {
    name: 'TRANSCRIPTION_DIARIZATION',
    label: 'Speaker diarization',
    kind: 'select',
    defaultLabel: 'On',
    options: [
      { value: '1', label: 'On' },
      { value: '0', label: 'Off' },
    ],
  },
  {
    name: 'AUTO_TRANSCRIBE_INGEST',
    label: 'Auto-transcribe after import',
    kind: 'select',
    defaultLabel: 'Local engine only (free)',
    note: 'Whether media should be transcribed as soon as it enters the media pool. Local Whisper is free and runs on this machine; paid cloud providers are best kept off or used manually.',
    options: [
      { value: 'off', label: 'Off (manual transcription)' },
      { value: 'local', label: 'Local engine only (free)' },
      { value: 'all', label: 'All engines (including paid cloud)' },
    ],
  },
];

const transcriptionPage = (
  provider: string,
  vendor: SettingsVendorPage['vendor'],
  title: string,
  fields: readonly SettingsField[],
  note?: string,
): SettingsVendorPage => ({
  key: `transcription/${provider}`,
  vendor,
  title,
  note,
  fields: [...fields, ...COMMON_TRANSCRIPTION_FIELDS],
});

const localTranscriptionPage = transcriptionPage('local', 'localasr', 'Local model (Whisper)', [
  {
    name: 'LOCAL_ASR_MODEL',
    label: 'Default model',
    kind: 'select',
    defaultLabel: 'Auto (by device memory)',
    note: 'The selected model must be downloaded first; when unset, the device memory picks automatically (≥6GB → Small, otherwise Base).',
    options: [
      { value: 'tiny', label: 'Whisper Tiny (~100MB · fastest)' },
      { value: 'base', label: 'Whisper Base (~80MB · balanced)' },
      { value: 'small', label: 'Whisper Small (~250MB · recommended)' },
      { value: 'medium', label: 'Whisper Medium (~1.1GB · highest accuracy)' },
      { value: 'large-v3-turbo', label: 'Whisper Large v3 Turbo (~1.1GB · best multilingual)' },
    ],
  },
], 'Transcription runs on this machine: free, offline, and private. Models must be downloaded first; download or delete them on the Local models → Local transcription page (use the button below). OpenChatCut selects the best available backend and falls back to CPU when WebGPU is unavailable. Local transcription does not support speaker diarization.');

/** The page with the local Whisper model list (download / delete). */
export const LOCAL_ASR_SETTINGS_ROUTE = 'local/asr';

// The model list lives on Local models → Local transcription. This page used to promise it
// "below" with no way to get there, while runtime errors sent users here (#126).
export const localAsrPage: SettingsVendorPage = {
  ...localTranscriptionPage,
  noteAction: { label: 'Download / manage local models', route: LOCAL_ASR_SETTINGS_ROUTE },
};

export const TRANSCRIPTION_SETTINGS_GROUP: SettingsGroup = {
  key: 'transcription',
  title: 'Transcription / Script Editing',
  hint: 'transcribe_track · Word-level captions, filler cleanup, word deletion.',
  route: routeSelect('PREFERRED_TRANSCRIPTION_PROVIDER', [
    { value: 'assemblyai', label: 'AssemblyAI (cloud)' },
    { value: 'local', label: 'Local model (free · offline)' },
    { value: 'openai', label: 'OpenAI (cloud)' },
    { value: 'mistral', label: 'Mistral Voxtral (cloud)' },
    { value: 'deepgram', label: 'Deepgram (cloud)' },
    { value: 'groq', label: 'Groq (cloud)' },
    { value: 'elevenlabs', label: 'ElevenLabs Scribe (cloud)' },
    { value: 'cartesia', label: 'Cartesia (cloud)' },
  ], 'AssemblyAI (default)'),
  vendors: [
    transcriptionPage('assemblyai', 'assemblyai', 'AssemblyAI', [secret('ASSEMBLYAI_API_KEY', 'API Key')]),
    localAsrPage,
    transcriptionPage('openai', 'openai', 'OpenAI', [
      secret('OPENAI_API_KEY', 'API Key'),
      text('IMAGE_BASE_URL', 'Base URL', 'Default https://api.openai.com'),
      modelText('OPENAI_TRANSCRIPTION_MODEL', 'Transcription model', 'gpt-4o-mini-transcribe'),
    ]),
    transcriptionPage('mistral', 'mistral', 'Mistral Voxtral', [
      secret('LLM_MISTRAL_API_KEY', 'API Key'),
      text('LLM_MISTRAL_BASE_URL', 'Base URL', 'Default https://api.mistral.ai/v1'),
      modelText('MISTRAL_TRANSCRIPTION_MODEL', 'Transcription model', 'voxtral-mini-latest'),
    ]),
    transcriptionPage('deepgram', 'deepgram', 'Deepgram', [
      secret('DEEPGRAM_API_KEY', 'API Key'),
      modelText('DEEPGRAM_TRANSCRIPTION_MODEL', 'Transcription model', 'nova-3'),
    ]),
    transcriptionPage('groq', 'groq', 'Groq', [
      secret('GROQ_API_KEY', 'API Key'),
      text('GROQ_BASE_URL', 'Base URL', 'Default https://api.groq.com/openai/v1'),
      modelText('GROQ_TRANSCRIPTION_MODEL', 'Transcription model', 'whisper-large-v3-turbo'),
    ]),
    transcriptionPage('elevenlabs', 'elevenlabs', 'ElevenLabs Scribe', [
      secret('ELEVENLABS_API_KEY', 'API Key'),
      modelText('ELEVENLABS_TRANSCRIPTION_MODEL', 'Transcription model', 'scribe_v2'),
    ]),
    transcriptionPage('cartesia', 'cartesia', 'Cartesia', [
      secret('CARTESIA_API_KEY', 'API Key'),
      modelText('CARTESIA_TRANSCRIPTION_MODEL', 'Transcription model', 'ink-whisper'),
    ]),
  ],
};

export const ROUTE_NEEDS: Record<string, readonly (readonly string[])[]> = {
  openai: [['OPENAI_API_KEY']],
  mistral: [['LLM_MISTRAL_API_KEY']],
  elevenlabs: [['ELEVENLABS_API_KEY']],
  cartesia: [['CARTESIA_API_KEY']],
  assemblyai: [['ASSEMBLYAI_API_KEY']],
  local: [[]],
  deepgram: [['DEEPGRAM_API_KEY']],
  groq: [['GROQ_API_KEY']],
};
