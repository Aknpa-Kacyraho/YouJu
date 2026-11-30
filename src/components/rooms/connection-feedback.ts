import type { RoomSseFailure } from "./room-sse-sync";

export type ConnectionIssue = Exclude<RoomSseFailure, "unauthenticated">;

export type ConnectionPhase =
  | "idle"
  | "connecting"
  | "online"
  | "reconnecting"
  | "closed"
  | "forbidden"
  | "rate-limited"
  | "unavailable"
  | "offline";

const CONNECTION_LABELS: Record<ConnectionPhase, string> = {
  idle: "未加入",
  connecting: "连接中…",
  online: "实时已连接",
  reconnecting: "重连中…",
  closed: "已结束",
  forbidden: "无访问权限",
  "rate-limited": "连接数已达上限",
  unavailable: "实时连接不可用",
  offline: "离线",
};

export function connectionPhaseLabel(phase: ConnectionPhase): string {
  return CONNECTION_LABELS[phase];
}

export function connectionIssueMessage(
  issue: ConnectionIssue | null,
): string | null {
  if (issue === "forbidden") {
    return "你已不在该房间/对局，或没有访问权限。";
  }
  if (issue === "rate-limited") {
    return "实时连接数已达上限，请关闭其他标签页后刷新页面。";
  }
  if (issue === "unavailable") {
    return "实时连接不可用，可能是连接数已达上限；请刷新页面重试。";
  }
  return null;
}

export type ConnectionIssueEvent =
  | { type: "failure"; issue: ConnectionIssue }
  | { type: "connected" }
  | { type: "closed" }
  | { type: "reconcile-success" };

/**
 * 连接说明只在新的 SSE 连接成功/房间终止时清除。
 * 普通 GET 对账成功（reconcile-success）必须保留 429 等说明，
 * 否则第 3 个标签页的“连接数上限”会被一次成功刷新吞掉。
 */
export function nextConnectionIssue(
  current: ConnectionIssue | null,
  event: ConnectionIssueEvent,
): ConnectionIssue | null {
  if (event.type === "reconcile-success") return current;
  if (event.type === "connected" || event.type === "closed") return null;
  return event.issue;
}
