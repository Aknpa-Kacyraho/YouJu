const API_BASE: string =
  import.meta.env.VITE_STARFALL_API ??
  (import.meta.env.DEV ? "http://127.0.0.1:8787" : "");

export interface LeaderboardEntry {
  rank: number;
  name: string;
  score: number;
}

export interface LeaderboardData {
  week: string;
  target: number;
  progress: number;
  weekly: LeaderboardEntry[];
  overall: LeaderboardEntry[];
  me: {
    name: string;
    weekScore: number;
    total: number;
    weeklyRank: number | null;
    overallRank: number | null;
  } | null;
}

const PLAYER_ID_KEY = "starfall-guild.player-id.v1";
const PLAYER_NAME_KEY = "starfall-guild.player-name.v1";

export function leaderboardEnabled(): boolean {
  return Boolean(API_BASE);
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

export function getPlayerName(): string {
  try {
    const current = localStorage.getItem(PLAYER_NAME_KEY);
    if (current) return current;
  } catch {
    // ignore
  }
  const generated = `团长#${Math.floor(1000 + Math.random() * 9000)}`;
  try {
    localStorage.setItem(PLAYER_NAME_KEY, generated);
  } catch {
    // ignore
  }
  return generated;
}

export function setPlayerName(name: string): string {
  const clean = name
    .replace(/[\u0000-\u001f\u007f<>]/g, "")
    .trim()
    .slice(0, 16);
  const finalName = clean.length >= 2 ? clean : getPlayerName();
  try {
    localStorage.setItem(PLAYER_NAME_KEY, finalName);
  } catch {
    // ignore
  }
  return finalName;
}

export function currentWeekKey(now = new Date()): string {
  const date = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
  );
  const day = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() - (day - 1));
  return date.toISOString().slice(0, 10);
}

export async function fetchLeaderboard(
  playerId: string,
): Promise<LeaderboardData | null> {
  if (!API_BASE && typeof window === "undefined") return null;
  const week = currentWeekKey();
  try {
    const response = await fetch(
      `${API_BASE}/api/game/v1/leaderboard?week=${week}&t=${Date.now()}`,
      { cache: "no-store", credentials: "include" },
    );
    if (response.ok) {
      const payload = (await response.json()) as {
        ok: boolean;
        data?: LeaderboardData;
      };
      if (payload.ok && payload.data) return payload.data;
    }
  } catch {
    // 未登录或旧服务端：回退到旧的公开排行榜接口。
  }
  if (!API_BASE) return null;
  try {
    const response = await fetch(
      `${API_BASE}/api/leaderboard?week=${week}&playerId=${encodeURIComponent(playerId)}&t=${Date.now()}`,
      { cache: "no-store" },
    );
    if (!response.ok) return null;
    const payload = (await response.json()) as {
      ok: boolean;
      data?: LeaderboardData;
    };
    return payload.ok && payload.data ? payload.data : null;
  } catch {
    return null;
  }
}

export async function submitExploreScore(input: {
  playerId: string;
  name: string;
  score: number;
  week?: string;
}): Promise<boolean> {
  if (!API_BASE) return false;
  try {
    const response = await fetch(`${API_BASE}/api/leaderboard/submit`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        playerId: input.playerId,
        name: input.name,
        score: input.score,
        week: input.week ?? currentWeekKey(),
      }),
    });
    return response.ok;
  } catch {
    return false;
  }
}
