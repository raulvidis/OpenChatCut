// Runnable self-check: `npx tsx src/agent/tools/skill-tools.check.ts`
// manage_skill current / activate (creative mode dump and switch) contract: current empty/set states,
// activate validates id + applies via ctx.setCreativeMode + empty string clears, error when host has no setter.
// Custom skill CRUD goes through IDB (browser-only); refresh silently skips under node, so only built-in skills are verified here.
import assert from 'node:assert';
import { execSkillTool, SKILL_TOOL_NAMES, SKILL_TOOL_SCHEMAS } from './skill-tools';
import { CREATIVE_SKILLS } from '../skills/skills-catalog';
import type { AgentContext } from '../context';

assert.ok(SKILL_TOOL_NAMES.has('manage_skill'));
const actions = (SKILL_TOOL_SCHEMAS[0].input_schema as unknown as { properties: { action: { enum: string[] } } }).properties.action.enum;
for (const a of ['list', 'get', 'current', 'activate', 'create', 'update', 'delete']) {
  assert.ok(actions.includes(a), `schema should include action ${a}`);
}

// Fake host: a readable/writable creative mode slot
let mode: string | null = null;
const ctx = {
  getCreativeMode: () => mode,
  setCreativeMode: (id: string | null) => { mode = id; },
} as unknown as AgentContext;

const builtinId = CREATIVE_SKILLS[0]?.id ?? null;

// ---- current: none selected → active:null ----
{
  const r = await execSkillTool('manage_skill', { action: 'current' }, ctx) as { active: unknown; note?: string };
  assert.strictEqual(r.active, null, 'No mode selected should return active:null');
  assert.ok(r.note?.includes('No creative mode selected'), 'should include the not-selected note');
}

// ---- activate built-in skill → applied + returns summary; current reads back the same one ----
// (Under node, getPluginSkill uses Vite `?raw` and can't load built-in files → CREATIVE_SKILLS is empty,
// so skip the built-in activation assertions and verify the management contract doesn't crash in the empty state.)
if (builtinId) {
  const r = await execSkillTool('manage_skill', { action: 'activate', skillId: builtinId }, ctx) as {
    ok?: boolean; active?: { id: string; builtin: boolean }; note?: string;
  };
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.active?.id, builtinId);
  assert.strictEqual(r.active?.builtin, true, 'built-in skill should be marked builtin');
  assert.ok(r.note?.includes('the next message'), 'should explain injection timing (system is built once per runAgent)');
  assert.strictEqual(mode, builtinId, 'ctx.setCreativeMode should be called');

  const cur = await execSkillTool('manage_skill', { action: 'current' }, ctx) as { active: { id: string } };
  assert.strictEqual(cur.active.id, builtinId, 'current should read back the activated mode');

  const unknown = await execSkillTool('manage_skill', { action: 'activate', skillId: 'skill_nope' }, ctx) as { error?: string };
  assert.ok(unknown.error?.includes('no skill'), 'unknown id should error');
  assert.strictEqual(mode, builtinId, 'error should not change the current mode');
}

// ---- activate empty string → clear ----
{
  const r = await execSkillTool('manage_skill', { action: 'activate', skillId: '' }, ctx) as { ok?: boolean; active?: unknown };
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.active, null);
  assert.strictEqual(mode, null, 'empty string should clear the mode');
}

// ---- host without setter (old check-style ctx) → explicit error ----
{
  const bare = { getCreativeMode: () => null } as unknown as AgentContext;
  const r = await execSkillTool('manage_skill', { action: 'activate', skillId: builtinId ?? 'skill_any' }, bare) as { error?: string };
  assert.ok(r.error, 'host without setCreativeMode should error rather than stay silent');
}

console.log('skill-tools.check: ALL PASSED');
