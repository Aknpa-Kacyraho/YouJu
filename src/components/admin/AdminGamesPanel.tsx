"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";

interface AdminGame {
  gameId: string;
  gameType: string;
  gameName: string;
  mode: string;
  status: "ACTIVE" | "FINISHED";
  createdAt: string;
  participantCount: number;
  currentDay: { dayNumber: number; status: string } | null;
}

interface ApiEnvelope<T> {
  ok: boolean;
  data?: T;
  error?: { message?: string };
}

const DAY_STATUS_LABELS: Record<string, string> = {
  OPEN: "提交中",
  LOCKED: "已锁定",
  SETTLING: "结算中",
  SETTLED: "已结算",
  PAUSED: "已暂停",
};

function formatDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString("zh-CN");
}

export function AdminGamesPanel() {
  const router = useRouter();
  const [games, setGames] = useState<AdminGame[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");

  const request = useCallback(
    async (
      nextCursor?: string,
    ): Promise<{ games: AdminGame[]; nextCursor: string | null } | null> => {
      const query = new URLSearchParams({ limit: "50" });
      if (nextCursor) query.set("cursor", nextCursor);

      const response = await fetch(`/api/admin/games?${query}`, {
        cache: "no-store",
      });
      if (response.status === 401) {
        router.push("/enter");
        return null;
      }
      const payload = (await response.json().catch(() => null)) as
        | ApiEnvelope<{ games: AdminGame[]; nextCursor: string | null }>
        | null;
      if (!response.ok || !payload?.data) {
        setError(
          response.status === 403
            ? "需要管理员且已完成 TOTP 二次验证。"
            : (payload?.error?.message ?? "读取长期游戏失败，请重试。"),
        );
        return null;
      }
      return payload.data;
    },
    [router],
  );

  useEffect(() => {
    let active = true;
    void (async () => {
      const page = await request();
      if (!active) return;
      if (page) {
        setGames(page.games);
        setCursor(page.nextCursor);
      }
      setLoading(false);
    })();
    return () => {
      active = false;
    };
  }, [request]);

  async function loadMore() {
    if (!cursor || loadingMore) return;
    setLoadingMore(true);
    setError("");
    const page = await request(cursor);
    if (page) {
      setGames((current) => {
        const seen = new Set(current.map((game) => game.gameId));
        return [
          ...current,
          ...page.games.filter((game) => !seen.has(game.gameId)),
        ];
      });
      setCursor(page.nextCursor);
    }
    setLoadingMore(false);
  }

  if (loading) {
    return (
      <p className="rounded-2xl border border-line bg-surface px-5 py-6 text-[15px] text-ink-muted">
        正在载入长期游戏…
      </p>
    );
  }

  return (
    <div className="space-y-4">
      {error ? (
        <p
          role="alert"
          aria-atomic="true"
          className="rounded-xl border border-danger/30 bg-danger/5 px-4 py-3 text-[15px] text-danger"
        >
          {error}
        </p>
      ) : null}

      {games.length === 0 ? (
        <p className="rounded-2xl border border-line bg-surface px-5 py-6 text-[15px] text-ink-muted">
          还没有长期游戏。创建接口已存在，但本页暂不提供创建表单。
        </p>
      ) : (
        <div className="space-y-3">
          {games.map((game) => (
            <article
              key={game.gameId}
              className="rounded-2xl border border-line bg-surface p-4 sm:p-5"
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="break-all text-lg font-medium text-ink">
                  {game.gameName}
                </h2>
                <span
                  className={`rounded-full px-2.5 py-1 text-[11px] ${
                    game.status === "ACTIVE"
                      ? "bg-brand/15 text-brand"
                      : "bg-surface-raised text-ink-muted"
                  }`}
                >
                  {game.status === "ACTIVE" ? "进行中" : "已结束"}
                </span>
              </div>
              <p className="mt-1 text-[13px] text-ink-muted">
                {game.gameType} · {game.participantCount} 人 · 创建于{" "}
                {formatDate(game.createdAt)}
              </p>
              <p className="mt-1 text-[13px] text-ink-muted">
                当前日：
                {game.currentDay
                  ? `第 ${game.currentDay.dayNumber} 天 · ${
                      DAY_STATUS_LABELS[game.currentDay.status] ??
                      game.currentDay.status
                    }`
                  : "无进行中的 GameDay"}
              </p>
              <Link
                href={`/admin/games/${encodeURIComponent(game.gameId)}`}
                className="mt-3 inline-flex min-h-11 items-center text-[15px] text-brand hover:underline"
              >
                查看与管理
              </Link>
            </article>
          ))}
        </div>
      )}

      {cursor ? (
        <button
          type="button"
          onClick={() => void loadMore()}
          disabled={loadingMore}
          className="min-h-11 rounded-full border border-line px-5 text-[15px] text-ink-muted disabled:opacity-50"
        >
          {loadingMore ? "载入中…" : "加载更多"}
        </button>
      ) : null}
    </div>
  );
}
