export type RoomStatusValue = "LOBBY" | "IN_GAME" | "FINISHED" | "CLOSED";

export interface RoomReadyPayload {
  status?: RoomStatusValue;
  version?: number;
}

export type RoomSseFailure =
  | "unauthenticated"
  | "forbidden"
  | "rate-limited"
  | "unavailable";

const ROOM_STATUSES: RoomStatusValue[] = [
  "LOBBY",
  "IN_GAME",
  "FINISHED",
  "CLOSED",
];

export function parseRoomReady(data: string): RoomReadyPayload | null {
  try {
    const value = JSON.parse(data) as unknown;
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      return null;
    }
    const record = value as Record<string, unknown>;
    const status =
      typeof record.status === "string" &&
      ROOM_STATUSES.includes(record.status as RoomStatusValue)
        ? (record.status as RoomStatusValue)
        : undefined;
    const version =
      typeof record.version === "number" && Number.isFinite(record.version)
        ? record.version
        : undefined;
    return { status, version };
  } catch {
    return null;
  }
}

/**
 * 房间版本单调守卫：只接受不低于当前版本的服务端快照。
 * 同一个版本允许覆盖（服务端同一版本不应有不同内容，但避免因等值丢刷新）。
 */
export function acceptRoomSnapshot<T extends { version: number }>(
  current: T | null,
  incoming: T,
): T {
  if (!current) return incoming;
  return incoming.version >= current.version ? incoming : current;
}

interface RoomMessageLike {
  id: string;
  createdAt: string;
  deleted: boolean;
}

/**
 * 消息按 id 合并；deleted 是单调状态，旧响应不能把已删除消息恢复成未删除。
 * 其他字段仍以较新的 incoming 为准。
 */
export function mergeRoomMessages<T extends RoomMessageLike>(
  current: T[],
  incoming: T[],
): T[] {
  const byId = new Map<string, T>();
  for (const message of current) byId.set(message.id, message);
  for (const message of incoming) {
    const existing = byId.get(message.id);
    // 已删除是终态：旧响应里的 deleted=false 不能把它复活。
    if (existing?.deleted) continue;
    byId.set(message.id, message);
  }
  return [...byId.values()].sort((left, right) => {
    const byTime =
      new Date(left.createdAt).getTime() - new Date(right.createdAt).getTime();
    return byTime !== 0 ? byTime : left.id.localeCompare(right.id);
  });
}

/**
 * SSE 不可用时用一个普通 GET 探测真正原因。
 * EventSource 本身不暴露 HTTP 状态码，所以只对已 CLOSED 的源调用。
 */
export function classifyRoomSseProbe(
  status: number,
  isMember: boolean | null,
): RoomSseFailure {
  if (status === 401) return "unauthenticated";
  if (status === 429) return "rate-limited";
  if (status === 403 || status === 404) return "forbidden";
  if (status >= 200 && status < 300) {
    return isMember === false ? "forbidden" : "unavailable";
  }
  return "unavailable";
}
