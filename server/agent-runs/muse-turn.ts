import type { ModelMessage } from 'ai';
import { runServerMuseTurn } from '../plugins/muse-agent';
import type { MuseTurnRequest, MuseTurnStreamEvent } from '../../shared/muse-agent';
import {
  estimateTextTokens,
  prepareContext,
  serializeMessagesForPrompt,
} from '../../src/agent/context-compaction';
import { summarizeConversation } from '../../src/agent/context-summary';
import { compactToolResultForModel } from '../../src/agent/tool-result-compaction';
import type { AgentToolSchema } from '../../src/agent/tool-schema';
import { codexToolHistoryEntry } from '../../src/agent/codex/tool-history';
import type { AgentContextUsage } from '../../src/agent/context-compaction';
import {
  persistServerCheckpoint,
  pushRunEvent,
  recordServerContextUsage,
  type ServerRun,
} from './store';
import { digestToolArgs } from './store-values';
import { flushTextEvents, flushThinkingEvents, serverRunTextMetadata, type ActivationState } from './executor';
import {
  museSessionKey,
  forgetMuseSession,
  recallMuseSession,
  rememberMuseSession,
} from '../muse/resume-store.ts';

// A vlog edit can run for a long time (transcribing tens of minutes of footage,
// many timeline edits), so a fixed total cap killed healthy turns. Instead the
// turn stops only after MUSE_TURN_IDLE_TIMEOUT_MS with no activity while no
// editor tool is running, or at the MUSE_TURN_MAX_MS backstop.
const MUSE_TURN_IDLE_TIMEOUT_MS = 600_000;
const MUSE_TURN_MAX_MS = 2 * 60 * 60_000;

export interface ServerMuseTurnInput {
  readonly run: ServerRun;
  readonly messages: readonly ModelMessage[];
  readonly instructions: string;
  readonly schemas: readonly AgentToolSchema[];
  readonly model: string;
  readonly askOnly: boolean;
  readonly projectId: string;
  readonly maxInputTokens: number;
  readonly maxOutputTokens: number;
  readonly contextWindowTokens: number;
  readonly contextWindowEstimated: boolean;
  readonly signal: AbortSignal;
  readonly activation: ActivationState;
  readonly requestIndex: number;
  /** Declared to this turn's MCP server so begin_edit_session cannot default to manual. */
  readonly approvalMode?: 'manual' | 'auto';
}

function usageFromMuseEvent(
  event: Extract<MuseTurnStreamEvent, { type: 'context-usage' }>,
  prepared: { usage: AgentContextUsage },
  requestIndex: number,
): AgentContextUsage {
  return {
    ...prepared.usage,
    inputTokens: event.inputTokens,
    outputTokens: event.outputTokens,
    cacheReadTokens: event.cacheReadTokens,
    requestIndex,
    attemptIndex: 0,
    isEstimated: event.inputTokens === undefined || event.outputTokens === undefined,
  };
}

/** One Muse Code turn used as the context-summary model call. */
async function summarizeWithMuse(
  input: ServerMuseTurnInput,
  prompt: string,
  maxOutputTokens: number,
  systemPrompt: string,
): Promise<string> {
  const requestId = `summary-${input.run.id}-${input.requestIndex}-${crypto.randomUUID().slice(0, 8)}`;
  let text = '';
  await runServerMuseTurn(
    { requestId, system: systemPrompt, prompt, projectId: input.projectId, model: input.model },
    (event) => {
      if (event.type === 'text-delta') text += event.delta;
    },
    input.signal,
  );
  if (!text.trim()) throw new Error('Muse Code context summary returned no text.');
  return text.slice(0, maxOutputTokens * 4);
}

/**
 * The prompt for a resumed turn. The CLI already holds every earlier message in
 * its own transcript, so re-sending the serialized history would duplicate the
 * whole conversation inside the resumed session.
 */
function latestUserPrompt(messages: readonly ModelMessage[]): string {
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    if (messages[index].role === 'user') return serializeMessagesForPrompt([messages[index]]);
  }
  return serializeMessagesForPrompt([...messages]);
}

/**
 * A CLI `assistant` line carries a COMPLETE message, so the text before a tool
 * call and the text after it arrive as two whole chunks. Appending them
 * directly renders one run-on paragraph ("…properly.Now adding…"), so a new
 * message opens a new paragraph — without stacking blank lines when the
 * previous message already ended with one. Exported for verify tests.
 */
export function museMessageSeparator(tail: string): string {
  if (!tail) return '';
  if (tail.endsWith('\n\n')) return '';
  return tail.endsWith('\n') ? '\n' : '\n\n';
}

async function prepareMuseContext(
  input: ServerMuseTurnInput,
): Promise<Awaited<ReturnType<typeof prepareContext>>> {
  const prepared = await prepareContext({
    messages: [...input.messages],
    system: input.instructions,
    modelId: input.model,
    contextWindowTokens: input.contextWindowTokens,
    contextWindowEstimated: input.contextWindowEstimated,
    maxInputTokens: input.maxInputTokens,
    maxOutputTokens: input.maxOutputTokens,
    requestOverheadTokens: estimateTextTokens(JSON.stringify(input.schemas)),
    summarize: (messages) => summarizeConversation(
      messages,
      input.contextWindowTokens,
      input.maxInputTokens,
      input.maxOutputTokens,
      (prompt: string, maxOutputTokens: number, systemPrompt?: string) => {
        if (!systemPrompt) throw new Error('Context summary system prompt is unavailable.');
        return summarizeWithMuse(input, prompt, maxOutputTokens, systemPrompt);
      },
    ),
  });
  if (prepared.checkpoint) {
    await persistServerCheckpoint(input.run, prepared.checkpoint);
  }
  return prepared;
}

export interface ServerMuseTurnDeps {
  /** Overridable for verification; defaults to the real server Muse Code runner. */
  readonly runTurn?: (
    request: MuseTurnRequest,
    emit: (event: MuseTurnStreamEvent) => void,
    signal: AbortSignal,
  ) => Promise<void>;
}

/**
 * Run one Agent turn through the server-side Muse Code executor.
 *
 * Unlike Codex, Muse Code CLI's own MCP client calls OpenChatCut's MCP
 * server directly and executes tools itself (the CLI is launched with
 * --mcp-config pointing at this instance's own /api/external-mcp/mcp and
 * --allowedTools "mcp__openchatcut-builtin__*"). There is no tool-execution bridge
 * and no result-settlement RPC: `tool-start`/`tool-end` stream events here
 * are for chat-UI display and conversation-history reconstruction only.
 *
 * KNOWN LIMITATION (documented, not silently glossed over): because tool
 * calls bypass `executeBrowserTool`, they are not gated by this run's
 * ToolActivation (the CLI is given a blanket "mcp__openchatcut-builtin__*" allow
 * list, not the same turn-by-turn activated subset the API/Codex paths
 * enforce), and any proposal/undo-batch bookkeeping that only lives inside
 * `executeBrowserTool` does not apply to these calls either — the display
 * events pushed below give the UI equivalent visibility, but the calls are
 * really running as an independent, self-authenticated external-MCP agent
 * session against the live project, same trust level as any other external
 * MCP client (Claude Desktop, Cursor, etc.), not as a proposal this run owns.
 */
export async function executeServerMuseTurn(
  input: ServerMuseTurnInput,
  deps: ServerMuseTurnDeps = {},
): Promise<{
  messages: ModelMessage[];
  text: string;
  continued: boolean;
  followupText: string | null;
  hitMaxTokens: boolean;
}> {
  const prepared = await prepareMuseContext(input);
  const activeSchemas = input.activation.current.schemas();
  const requestId = `run-${input.run.id}-${input.requestIndex}`;
  pushRunEvent(input.run, 'text-start', {});
  let text = '';
  let pending = '';
  let pendingThinking = '';
  // Only the last two characters of the reasoning stream are kept: enough to
  // decide whether a new message needs a paragraph break, without holding a
  // second copy of the whole reasoning text in memory.
  let thinkingTail = '';
  let done = false;
  let errorMessage: string | null = null;
  const toolHistory: ModelMessage[] = [];
  const pendingArgs = new Map<string, unknown>();
  let cliSessionId: string | null = null;
  const resumeKey = museSessionKey({
    projectId: input.projectId,
    sessionGeneration: input.run.sessionGeneration,
    model: input.model,
  });
  // Compaction rewrites OpenChatCut's history but leaves the CLI's own
  // transcript untouched, so the two have diverged and a resumed session would
  // carry the pre-summary conversation the compaction was meant to shed.
  if (prepared.usage.compacted) forgetMuseSession(resumeKey);
  const resumeSessionId = prepared.usage.compacted ? null : recallMuseSession(resumeKey);

  const emit = (event: MuseTurnStreamEvent): void => {
    switch (event.type) {
      case 'text-delta': {
        const delta = event.startsMessage
          ? museMessageSeparator(text) + event.delta
          : event.delta;
        text += delta;
        pending = flushTextEvents(input.run, pending + delta, false);
        break;
      }
      case 'thinking-delta': {
        const delta = event.startsMessage
          ? museMessageSeparator(thinkingTail) + event.delta
          : event.delta;
        thinkingTail = (thinkingTail + delta).slice(-2);
        pendingThinking = flushThinkingEvents(input.run, pendingThinking + delta, false);
        break;
      }
      case 'tool-start':
        // Deliberately does NOT push a 'tool-request' event. That event type is
        // a request for the BROWSER to execute a tool and settle it back (see
        // browser-tool.ts) — the client claims it via /tool-claim. Muse Code
        // already executed this call inside its own MCP client, so there is
        // nothing for the browser to run and nothing registered to claim: the
        // claim 404s, and store-recovery.ts then treats the unresolved
        // tool-request as a run to recover on every reload, so the error
        // resurfaces forever. Only the terminal 'tool-result' below is pushed,
        // which the client consumes as display-only.
        pendingArgs.set(event.callId, event.args);
        break;
      case 'tool-end': {
        const args = pendingArgs.get(event.callId) ?? event.args;
        pendingArgs.delete(event.callId);
        toolHistory.push(codexToolHistoryEntry(
          { name: event.name, args },
          { success: event.success, result: event.result },
        ));
        // Display-only, like the browser path's tool-result: the compacted
        // result keeps a large MCP result (frames, long reads) under the event
        // size cap, which would otherwise fail the run.
        pushRunEvent(input.run, 'tool-result', {
          toolCallId: event.callId,
          toolName: event.name,
          argsDigest: digestToolArgs((args ?? {}) as Record<string, unknown>),
          ...(event.success
            ? { result: compactToolResultForModel(event.result) }
            : { error: 'Muse Code tool call failed.' }),
        });
        break;
      }
      case 'context-usage':
        recordServerContextUsage(
          input.run,
          usageFromMuseEvent(event, prepared, input.requestIndex),
          activeSchemas.length,
          JSON.stringify(activeSchemas).length,
        );
        break;
      case 'error':
        errorMessage = event.message;
        break;
      case 'done':
        done = true;
        break;
      case 'session':
        // The CLI reports the session it actually used, which is not
        // necessarily the one passed to --resume: keep whatever it says so the
        // next turn resumes the live transcript rather than a forked ancestor.
        cliSessionId = event.sessionId;
        break;
      default:
        break;
    }
  };

  let turnError: unknown = null;
  const runTurn = deps.runTurn ?? runServerMuseTurn;
  const attempt = async (sessionId: string | null): Promise<void> => {
    // The turn gets its own abort signal so the timeout can terminate the CLI
    // subprocess (runMuseTurn kills the child on abort); the run's own
    // signal still aborts it immediately.
    const controller = new AbortController();
    const forwardAbort = () => controller.abort();
    input.signal.addEventListener('abort', forwardAbort, { once: true });
    try {
      const activity = turnActivity(emit);
      await withTimeout(runTurn(
        {
          requestId,
          system: input.instructions,
          prompt: sessionId
            ? latestUserPrompt(prepared.messages)
            : serializeMessagesForPrompt([...prepared.messages]),
          projectId: input.projectId,
          model: input.model,
          ...(input.approvalMode ? { approvalMode: input.approvalMode } : {}),
          ...(sessionId ? { sessionId } : {}),
        },
        activity.emit,
        controller.signal,
      ), activity, () => controller.abort());
    } catch (error) {
      turnError = error;
    } finally {
      input.signal.removeEventListener('abort', forwardAbort);
    }
  };
  await attempt(resumeSessionId);
  // A session the CLI cannot load fails before producing anything at all. That
  // is indistinguishable from never having started, so fall back to a cold
  // start with the full history rather than surfacing a stale transcript as the
  // user's failure. The guard is deliberately strict: nothing was streamed and
  // no tool ran, so replaying cannot duplicate a UI event or an edit.
  if (resumeSessionId && !input.signal.aborted && !text && !toolHistory.length && !done) {
    forgetMuseSession(resumeKey);
    turnError = null;
    errorMessage = null;
    cliSessionId = null;
    pendingArgs.clear();
    await attempt(null);
  }
  if (turnError || errorMessage || !done) forgetMuseSession(resumeKey);
  else if (cliSessionId) rememberMuseSession(resumeKey, cliSessionId);
  flushTextEvents(input.run, pending, true);
  flushThinkingEvents(input.run, pendingThinking, true);
  pushRunEvent(input.run, 'text-end', serverRunTextMetadata(text));
  if (turnError) throw turnError;
  if (errorMessage) {
    throw new Error(errorMessage);
  }
  if (!done) {
    throw new Error('Muse Code turn ended without a terminal event.');
  }
  const messages: ModelMessage[] = [
    ...prepared.messages,
    ...(text ? [{ role: 'assistant', content: text } as ModelMessage] : []),
    ...toolHistory,
  ];
  return {
    messages,
    text,
    continued: false,
    followupText: input.activation.followupText,
    hitMaxTokens: false,
  };
}

interface TurnActivity {
  readonly emit: (event: MuseTurnStreamEvent) => void;
  /** Timestamp of the last streamed event. */
  lastEventAt(): number;
  /** Editor tool calls that started and have not finished yet. */
  runningTools(): number;
}

/** Wraps emit so the timeout can see activity and in-flight tool calls. */
export function turnActivity(emit: (event: MuseTurnStreamEvent) => void, now: () => number = Date.now): TurnActivity {
  let last = now();
  const running = new Set<string>();
  return {
    emit: (event) => {
      last = now();
      if (event.type === 'tool-start') running.add(event.callId);
      else if (event.type === 'tool-end') running.delete(event.callId);
      emit(event);
    },
    lastEventAt: () => last,
    runningTools: () => running.size,
  };
}

/** Why a turn should stop now, or null to keep going. Exported for tests. */
export function turnTimeoutReason(activity: TurnActivity, startedAt: number, now: number): string | null {
  if (now - startedAt >= MUSE_TURN_MAX_MS) {
    return `Muse Code turn stopped after the ${Math.round(MUSE_TURN_MAX_MS / 60_000)}-minute limit.`;
  }
  if (activity.runningTools() === 0 && now - activity.lastEventAt() >= MUSE_TURN_IDLE_TIMEOUT_MS) {
    return `Muse Code turn timed out after ${Math.round(MUSE_TURN_IDLE_TIMEOUT_MS / 60_000)} minutes without activity.`;
  }
  return null;
}

function withTimeout(promise: Promise<void>, activity: TurnActivity, onTimeout: () => void): Promise<void> {
  const startedAt = Date.now();
  return new Promise<void>((resolve, reject) => {
    const timer = setInterval(() => {
      const reason = turnTimeoutReason(activity, startedAt, Date.now());
      if (!reason) return;
      clearInterval(timer);
      // Stop the work, do not just stop waiting for it: a timed-out turn must
      // not leave the CLI holding a live MCP token and editing the project.
      onTimeout();
      reject(new Error(reason));
    }, 15_000);
    promise.then(
      () => { clearInterval(timer); resolve(); },
      (error) => { clearInterval(timer); reject(error); },
    );
  });
}
