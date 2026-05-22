type LiveEntry = {
  code: string;
  message?: string;
  at: number;
};

const live = new Map<string, LiveEntry>();
const TTL_MS = 30 * 60 * 1000;

export function setLiveSms(
  requestId: string,
  code: string,
  message?: string,
): void {
  live.set(requestId, { code, message, at: Date.now() });
}

export function getLiveSms(requestId: string): LiveEntry | null {
  const entry = live.get(requestId);
  if (!entry) return null;
  if (Date.now() - entry.at > TTL_MS) {
    live.delete(requestId);
    return null;
  }
  return entry;
}

export function clearLiveSms(requestId: string): void {
  live.delete(requestId);
}
