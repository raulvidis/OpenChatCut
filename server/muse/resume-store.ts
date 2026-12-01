/** ACP session ids remembered between runs so a follow-up can session/load instead of cold-starting. In-memory only. */
const MAX_ENTRIES = 64;
const sessions = new Map<string, string>();
export interface MuseSessionScope {
  readonly projectId: string;
  readonly sessionGeneration: string;
  readonly model: string;
}
export function museSessionKey(scope: MuseSessionScope): string {
  return `${scope.projectId}\0${scope.sessionGeneration}\0${scope.model}`;
}
export function recallMuseSession(key: string): string | null {
  const sessionId = sessions.get(key);
  if (sessionId === undefined) return null;
  sessions.delete(key);
  sessions.set(key, sessionId);
  return sessionId;
}
export function rememberMuseSession(key: string, sessionId: string): void {
  if (!sessionId) return;
  sessions.delete(key);
  sessions.set(key, sessionId);
  while (sessions.size > MAX_ENTRIES) {
    const oldest = sessions.keys().next();
    if (oldest.done) break;
    sessions.delete(oldest.value);
  }
}
export function forgetMuseSession(key: string): void { sessions.delete(key); }
export function resetMuseSessionsForTest(): void { sessions.clear(); }
export function museSessionCountForTest(): number { return sessions.size; }
