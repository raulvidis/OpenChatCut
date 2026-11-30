# Providers & API Keys

AI features that call the cloud need API keys, configured in:

1. **Settings panel** (in-app), or  
2. **`.env.local`** (server-side)

If a capability is off, say so and offer alternatives (upload, library, another configured vendor).
This app does not generate images, video, music, sound effects, or voiceovers, and does not search stock libraries or scrape the web; users bring their own media.

## Capability → typical keys

| Capability | Tools (examples) | Keys (any configured vendor is enough) |
| --- | --- | --- |
| Transcription | `transcribe_track` | The provider selected in Settings (or an explicit configured override): AssemblyAI (default), local, OpenAI, Mistral, Deepgram, Groq, ElevenLabs, or Cartesia |
| Sandbox / ffmpeg helpers | `run_code` | `E2B_API_KEY` (if used) |
| LLM agent | chat | Configure one or more independent provider triplets: `LLM_<PROVIDER>_BASE_URL`, `LLM_<PROVIDER>_API_KEY`, and `LLM_<PROVIDER>_MODEL`. Supported provider tokens include `ANTHROPIC`, `OPENAI`, `GEMINI`, `KIMI`, `QWEN`, `GLM`, `DEEPSEEK`, `MINIMAX`, `MISTRAL`, and `AGNES`. `LLM_PROVIDER` controls the initially selected chat provider. |

## Speech provider configuration

Transcription follows the provider selected in Settings unless the user
explicitly requests a configured `provider` override. AssemblyAI remains the
default, and local transcription needs no cloud key. Cloud choices use:

- AssemblyAI: `ASSEMBLYAI_API_KEY`
- OpenAI: `OPENAI_API_KEY` / optional `IMAGE_BASE_URL`;
  `OPENAI_TRANSCRIPTION_MODEL` defaults to `gpt-4o-mini-transcribe`
- Mistral: `LLM_MISTRAL_API_KEY` / optional `LLM_MISTRAL_BASE_URL`;
  `MISTRAL_TRANSCRIPTION_MODEL` defaults to `voxtral-mini-latest`
- Deepgram: `DEEPGRAM_API_KEY`; `DEEPGRAM_TRANSCRIPTION_MODEL` defaults to
  `nova-3`
- Groq: `GROQ_API_KEY` / optional `GROQ_BASE_URL`;
  `GROQ_TRANSCRIPTION_MODEL` defaults to `whisper-large-v3-turbo`
- ElevenLabs: `ELEVENLABS_API_KEY`; `ELEVENLABS_TRANSCRIPTION_MODEL` defaults
  to `scribe_v2`
- Cartesia: `CARTESIA_API_KEY`; `CARTESIA_TRANSCRIPTION_MODEL` defaults to
  `ink-whisper` (batch transcription; `ink-2` is streaming-only)

`TRANSCRIPTION_LANGUAGE` defaults to `zh`, and
`TRANSCRIPTION_DIARIZATION` defaults to `1`. Credentials stay server-side;
agent tool inputs never contain API keys.

The Settings panel can test each LLM endpoint, read its model catalog, and save a
selected model. AI Chat only offers providers with a configured key; switching
the chat model does not overwrite another provider's URL, key, or model.

Exact availability is reflected in the live **capabilities** block injected into the agent system prompt (which vendors are on).

## What works without cloud keys

- Timeline editing, propose→apply, captions, transitions, FX, zoom, library MG templates  
- Export (when the export path is available)  
- Project / media pool / version history  

## If the user asks about cloud cost

- Point them at their provider console (OpenAI, AssemblyAI, etc.).  
- Do not invent rates.
