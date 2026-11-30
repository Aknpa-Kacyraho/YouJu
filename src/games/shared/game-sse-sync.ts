export type GameStatusValue = "ACTIVE" | "FINISHED";

export interface GameReadyPayload {
  status?: GameStatusValue;
  finished?: boolean;
  revision?: number;
}

export type GameSseFailure =
  | "unauthenticated"
  | "forbidden"
  | "rate-limited"
  | "unavailable";

export function parseGameReady(data: string): GameReadyPayload | null {
  try {
    const value = JSON.parse(data) as unknown;
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      return null;
    }
    const record = value as Record<string, unknown>;
    const status =
      record.status === "ACTIVE" || record.status === "FINISHED"
        ? record.status
        : undefined;
    const finished =
      typeof record.finished === "boolean" ? record.finished : undefined;
    const revision =
      typeof record.revision === "number" && Number.isFinite(record.revision)
        ? record.revision
        : undefined;
    return { status, finished, revision };
  } catch {
    return null;
  }
}

/**
 * 对局 revision 单调守卫：旧 GET 响应不能覆盖新状态。
 * 等值允许覆盖，避免因为等值丢弃同 revision 的刷新。
 */
export function acceptGameSnapshot<T extends { revision: number }>(
  current: T | null,
  incoming: T,
): T {
  if (!current) return incoming;
  return incoming.revision >= current.revision ? incoming : current;
}

/**
 * EventSource 不暴露 HTTP 状态码；SSE 已 CLOSED 时用普通 GET 探测原因。
 */
export function classifyGameSseProbe(status: number): GameSseFailure {
  if (status === 401) return "unauthenticated";
  if (status === 429) return "rate-limited";
  if (status === 403 || status === 404) return "forbidden";
  return "unavailable";
}
