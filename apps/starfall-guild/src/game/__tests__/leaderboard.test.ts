import { afterEach, describe, expect, it, vi } from "vitest";

import { fetchLeaderboard, leaderboardEnabled } from "../leaderboard";

function mockFetch(response: {
  ok?: boolean;
  status?: number;
  headers?: { get?: (name: string) => string | null };
  json?: () => unknown;
}) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({
      ok: response.ok ?? true,
      status: response.status ?? 200,
      headers: {
        get: (name: string) =>
          name.toLowerCase() === "retry-after"
            ? (response.headers?.get?.("retry-after") ?? null)
            : null,
      },
      json: response.json ?? (async () => ({})),
    })),
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("排行榜客户端", () => {
  it("生产同源也启用排行榜", () => {
    expect(leaderboardEnabled()).toBe(true);
  });

  it("成功时返回结构化榜单", async () => {
    mockFetch({
      json: async () => ({
        ok: true,
        data: {
          week: "2026-12-07",
          season: "S1",
          target: 1200,
          progress: 300,
          weekly: [{ rank: 1, name: "测试团长", score: 300 }],
          overall: [],
          me: null,
        },
      }),
    });
    const result = await fetchLeaderboard();
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.season).toBe("S1");
    expect(result.data.weekly[0].name).toBe("测试团长");
  });

  it("429 返回重试时间而不是回退旧榜", async () => {
    mockFetch({
      ok: false,
      status: 429,
      headers: {
        get: (name: string) =>
          name.toLowerCase() === "retry-after" ? "300" : null,
      },
      json: async () => ({ ok: false }),
    });
    const result = await fetchLeaderboard();
    expect(result).toEqual({
      ok: false,
      reason: "rate_limited",
      retryAfterSeconds: 300,
    });
  });

  it("5xx 返回不可用", async () => {
    mockFetch({
      ok: false,
      status: 503,
      json: async () => ({ ok: false }),
    });
    const result = await fetchLeaderboard();
    expect(result).toEqual({ ok: false, reason: "unavailable" });
  });

  it("网络错误返回 network", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("offline");
      }),
    );
    const result = await fetchLeaderboard();
    expect(result).toEqual({ ok: false, reason: "network" });
  });
});
