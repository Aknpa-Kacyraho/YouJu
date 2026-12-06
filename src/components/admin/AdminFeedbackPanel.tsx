"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { FOCUS_RING } from "@/components/focus-ring";

interface FeedbackItem {
  id: string;
  type: "BUG" | "IDEA" | "OTHER" | "FUN";
  body: string;
  gameType: string | null;
  gameId: string | null;
  roomCode: string | null;
  pagePath: string | null;
  userName: string;
  isAnonymous: boolean;
  createdAt: string;
}

interface FunCounts {
  good: number;
  ok: number;
  bad: number;
  total: number;
}

interface FunSummary {
  total: FunCounts;
  byGame: Array<FunCounts & { gameType: string | null }>;
}

interface ApiEnvelope<T> {
  ok: boolean;
  data?: T;
  error?: { code?: string; message?: string };
}

const TYPE_LABELS: Record<FeedbackItem["type"], string> = {
  BUG: "Bug / 故障",
  IDEA: "玩法建议",
  OTHER: "其他",
  FUN: "赛后评价",
};

const FUN_LABELS: Record<string, string> = {
  GOOD: "好玩，愿意再来一局",
  OK: "一般",
  BAD: "不好玩",
};

function formatTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString("zh-CN");
}

export function AdminFeedbackPanel() {
  const router = useRouter();
  const [items, setItems] = useState<FeedbackItem[]>([]);
  const [summary, setSummary] = useState<FunSummary | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");

  const request = useCallback(
    async (nextCursor?: string): Promise<{
      items: FeedbackItem[];
      nextCursor: string | null;
      summary: FunSummary | null;
    } | null> => {
      const query = new URLSearchParams({ limit: "50" });
      if (nextCursor) query.set("cursor", nextCursor);
      const response = await fetch(`/api/admin/feedback?${query}`, {
        cache: "no-store",
      });
      if (response.status === 401) {
        router.push("/enter");
        return null;
      }
      const payload = (await response.json().catch(() => null)) as
        | ApiEnvelope<{ items: FeedbackItem[]; nextCursor: string | null; summary: FunSummary | null }>
        | null;
      if (!response.ok || !payload?.data) {
        if (response.status === 403) {
          setError("需要管理员且已完成 TOTP 二次验证。");
        } else {
          setError(payload?.error?.message ?? "读取反馈失败，请重试。");
        }
        return null;
      }
      return payload.data;
    },
    [router],
  );

  useEffect(() => {
    let active = true;
    void (async () => {
      setLoading(true);
      const page = await request();
      if (!active) return;
      if (page) {
        setItems(page.items);
        setCursor(page.nextCursor);
        setSummary(page.summary);
        setError("");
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
      setItems((current) => {
        const seen = new Set(current.map((item) => item.id));
        return [
          ...current,
          ...page.items.filter((item) => !seen.has(item.id)),
        ];
      });
      setCursor(page.nextCursor);
      if (page.summary) setSummary(page.summary);
    }
    setLoadingMore(false);
  }

  if (loading) {
    return (
      <p className="rounded-2xl border border-line bg-surface px-5 py-6 text-[15px] text-ink-muted">
        正在载入反馈…
      </p>
    );
  }

  if (error && items.length === 0) {
    return (
      <p
        role="alert"
        className="rounded-2xl border border-danger/30 bg-danger/5 px-5 py-6 text-[15px] text-danger"
      >
        {error}
      </p>
    );
  }

  return (
    <div className="space-y-3">
      {summary && summary.total.total > 0 ? (
        <section className="rounded-2xl border border-brand/30 bg-brand/5 p-4 sm:p-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-lg font-medium text-ink">赛后评价</h2>
            <p className="text-[13px] text-ink-muted">
              共 {summary.total.total} 份 · 好玩率{" "}
              {Math.round((summary.total.good / summary.total.total) * 100)}%
            </p>
          </div>
          <p className="mt-2 text-[14px] text-ink-muted">
            好玩 {summary.total.good} · 一般 {summary.total.ok} · 不好玩{" "}
            {summary.total.bad}
          </p>
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-ink-muted">
            {summary.byGame.map((entry) => (
              <span key={entry.gameType ?? "unknown"}>
                {entry.gameType ?? "未关联"}：{entry.good}/{entry.ok}/
                {entry.bad}（{entry.total}）
              </span>
            ))}
          </div>
        </section>
      ) : null}

      {items.length === 0 ? (
        <p className="rounded-2xl border border-line bg-surface px-5 py-6 text-[15px] text-ink-muted">
          还没有反馈。
        </p>
      ) : (
        <ul className="space-y-3">
          {items.map((item) => (
            <li
              key={item.id}
              className="rounded-2xl border border-line bg-surface p-4 sm:p-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="rounded-full bg-brand/15 px-2.5 py-1 text-[11px] text-brand">
                  {TYPE_LABELS[item.type]}
                </span>
                <time className="text-[11px] text-ink-muted" dateTime={item.createdAt}>
                  {formatTime(item.createdAt)}
                </time>
              </div>
              <p className="mt-3 whitespace-pre-wrap break-words text-[15px] leading-7 text-ink">
                {item.type === "FUN"
                ? (FUN_LABELS[item.body] ?? item.body)
                : item.body}
              </p>
              <p className="mt-3 break-words text-[12px] leading-5 text-ink-muted">
                提交者：{item.userName}
                {item.isAnonymous ? "（游客）" : ""}
                {item.gameType ? ` · 游戏 ${item.gameType}` : ""}
                {item.gameId ? ` · 对局 ${item.gameId}` : ""}
                {item.roomCode ? ` · 房间 ${item.roomCode}` : ""}
                {item.pagePath ? ` · 页面 ${item.pagePath}` : ""}
              </p>
            </li>
          ))}
        </ul>
      )}

      {error ? (
        <p role="alert" className="text-[13px] text-danger">
          {error}
        </p>
      ) : null}

      {cursor ? (
        <button
          type="button"
          onClick={() => void loadMore()}
          disabled={loadingMore}
          className={`min-h-11 rounded-full border border-line px-5 text-[15px] text-ink-muted disabled:opacity-50 ${FOCUS_RING}`}
        >
          {loadingMore ? "载入中…" : "加载更多"}
        </button>
      ) : null}
    </div>
  );
}
