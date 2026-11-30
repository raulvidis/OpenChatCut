// capabilities.verify.ts — mode-aware provider routing: on/off partition, fallback
// (no vite define) fallback of the configured-capabilities manifest.
//   npx tsx src/agent/capabilities.verify.ts
import assert from 'node:assert/strict';
import { applyLiveKeyStatus, applyLiveModels, capabilitiesPrompt, CONFIGURED_CAPS, type CapabilityKey } from './capabilities';

const ALL_OFF: Record<CapabilityKey, boolean> = { transcription: false, sandbox: false };

// ── all-off: every gated tool listed as not configured, none marked available ──
const off = capabilitiesPrompt(ALL_OFF);
assert.ok(off.includes('transcribe_track') && off.includes('run_code'), 'lists gated tools');
assert.ok(off.includes('(no key-gated capabilities)'), 'no capability marked available when all off');
assert.ok(off.includes('probe_media does not need the sandbox'), 'includes a fallback hint for an off capability');

// ── mixed: transcription on → ✅ section, sandbox in the ⬜ section ──
const mixed = capabilitiesPrompt({ ...ALL_OFF, transcription: true });
const onIdx = mixed.indexOf('✅');
const offIdx = mixed.indexOf('⬜');
assert.ok(onIdx >= 0 && offIdx > onIdx, 'both sections present, ✅ before ⬜');
const onLine = mixed.slice(onIdx, offIdx);
assert.ok(onLine.includes('transcribe_track'), 'configured caps in ✅ section');
assert.ok(!onLine.includes('run_code'), 'unconfigured cap NOT in ✅ section');
assert.ok(mixed.slice(offIdx).includes('run_code'), 'unconfigured cap in ⬜ section');

// ── vendor granularity + routing semantics ──
applyLiveKeyStatus({ DEEPGRAM_API_KEY: { configured: true } });
applyLiveModels({ PREFERRED_TRANSCRIPTION_PROVIDER: 'deepgram' });
const preferred = capabilitiesPrompt({ ...ALL_OFF, transcription: true });
assert.ok(preferred.includes('user default: Deepgram(provider=deepgram) — use it without asking again'), 'user default honored');
assert.ok(!preferred.includes('ask_followup_questions'), 'no ask when default set');

// several vendors + AUTO mode (user delegated) → agent picks freely, no forced ask
applyLiveKeyStatus({ DEEPGRAM_API_KEY: { configured: true }, GROQ_API_KEY: { configured: true } });
applyLiveModels({ PREFERRED_TRANSCRIPTION_PROVIDER: 'assemblyai' });
const autoMode = capabilitiesPrompt({ ...ALL_OFF, transcription: true }, 'auto');
assert.ok(autoMode.includes('pick the most suitable one yourself'), 'auto mode → agent picks and states the reason');
const manualMode = capabilitiesPrompt({ ...ALL_OFF, transcription: true }, 'manual');
assert.ok(manualMode.includes('ask_followup_questions'), 'manual mode → ask before first use');

// the provider-choice rule names the routing ladder and pins choice to the list
assert.ok(autoMode.includes('user default → single provider → ask once in manual mode → pick freely in auto mode'),
  'provider-choice rule documents the routing ladder');
assert.ok(autoMode.includes('Never use a provider that is not in the list above'), 'choice pinned to configured list');
assert.ok(autoMode.includes('guide them to Settings'), 'unconfigured capability points to Settings');
applyLiveKeyStatus({});
applyLiveModels({});

// ── tsx (no vite define): CONFIGURED_CAPS falls back to all-false without throwing ──
assert.equal(typeof CONFIGURED_CAPS.transcription, 'boolean', 'CONFIGURED_CAPS resolves under tsx (all-false fallback, no ReferenceError)');
assert.equal(CONFIGURED_CAPS.transcription, false, 'fallback is all-false outside Vite');

console.log('capabilities.verify: ok');
