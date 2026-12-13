const API_BASE: string = import.meta.env.VITE_STARFALL_API ?? "";

export interface LeaderboardEntry {
  rank: number;
  name: string;
  score: number;
}

export interface LeaderboardMe {
  name: string;
  weekScore: number;
  total: number;
  weeklyRank: number | null;
  overallRank: number | null;
}

export interface LeaderboardData {
  week: string;
  season: string;
  target: number;
  progress: number;
  weekly: LeaderboardEntry[];
  overall: LeaderboardEntry[];
  me: LeaderboardMe | null;
}

export type LeaderboardFetchResult =
  | { ok: true; data: LeaderboardData }
  | { ok: false; reason: "rate_limited"; retryAfterSeconds: number }
  | { ok: false; reason: "unavailable" | "network" };

const PLAYER_ID_KEY = "starfall-guild.player-id.v1";

/**
 * 生产与开发都有排行榜 API；单机构建也会尝试同源 /api，失败时由面板显示错误。
 * 不再用空字符串判断是否启用，避免生产同源部署被误判为单机模式。
 */
export function leaderboardEnabled(): boolean {
  return true;
}

export function leaderboardApiBase(): string {
  return API_BASE;
}

export function getPlayerId(): string {
  try {
    const current = localStorage.getItem(PLAYER_ID_KEY);
    if (current) return current;
    const id = crypto.randomUUID();
    localStorage.setItem(PLAYER_ID_KEY, id);
    return id;
  } catch {
    return crypto.randomUUID();
  }
}

export function setPlayerId(playerId: string): void {
  try {
    localStorage.setItem(PLAYER_ID_KEY, playerId);
  } catch {
    // 隐私模式/存储满时静默失败
  }
}

/** 当前 UTC 周（周一为起始），仅用于 UI 对照；请求由服务器决定当前周。 */
export function currentWeekKey(now = new Date()): string {
  const date = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
  );
  const day = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() - (day - 1));
  return date.toISOString().slice(0, 10);
}

export async function fetchLeaderboard(
  week?: string,
): Promise<LeaderboardFetchResult> {
  const query = week ? `?week=${encodeURIComponent(week)}` : "";
  try {
    const response = await fetch(
      `${API_BASE}/api/game/v1/leaderboard${query}`,
      {
        cache: "no-store",
        credentials: "include",
        signal: AbortSignal.timeout(10_000),
      },
    );
    if (response.status === 429) {
      const retry = Number(response.headers.get("Retry-After"));
      return {
        ok: false,
        reason: "rate_limited",
        retryAfterSeconds:
          Number.isFinite(retry) && retry > 0 ? retry : 300,
      };
    }
    if (!response.ok) {
      return { ok: false, reason: "unavailable" };
    }
    const payload = (await response.json()) as {
      ok: boolean;
      data?: LeaderboardData;
    };
    if (!payload.ok || !payload.data) {
      return { ok: false, reason: "unavailable" };
    }
    return { ok: true, data: payload.data };
  } catch {
    return { ok: false, reason: "network" };
  }
}
