"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { FOCUS_RING } from "@/components/focus-ring";

interface DayView {
  gameId: string;
  dayNumber: number;
  status: "OPEN" | "LOCKED" | "SETTLING" | "SETTLED" | "PAUSED";
  opensAt: string | null;
  closesAt: string | null;
  pausedFrom: string | null;
  pausedAt: string | null;
  pausedRemainingMs: number | null;
}

interface GameDetail {
  gameId: string;
  gameType: string;
  gameName: string;
  mode: string;
  status: "ACTIVE" | "FINISHED";
  createdAt: string;
  participantCount: number;
  currentDay: DayView | null;
  aggregate: { submittedCount: number; participantCount: number };
}

interface Preview {
  gameId: string;
  dayNumber: number;
  previewHash: string;
  previewedAt: string;
  revision: number;
  schemaVersion: number;
  rulesVersion: number;
  report: unknown;
  outcome: unknown;
  submittedCount: number;
  participantCount: number;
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

function formatDate(value: string | null): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString("zh-CN");
}

function errorMessage(payload: ApiEnvelope<unknown> | null, fallback: string) {
  return payload?.error?.message ?? fallback;
}

export function AdminGameDetailPanel({ gameId }: { gameId: string }) {
  const router = useRouter();
  const [detail, setDetail] = useState<GameDetail | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [loading, setLoading] = useState(true);
  const [acting, setActing] = useState<string | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(async (): Promise<boolean> => {
    try {
      const response = await fetch(
        `/api/admin/games/${encodeURIComponent(gameId)}`,
        { cache: "no-store" },
      );
      if (response.status === 401) {
        router.push("/enter");
        return false;
      }
      const payload = (await response.json().catch(() => null)) as
        | ApiEnvelope<{ game: GameDetail }>
        | null;
      if (!response.ok || !payload?.data?.game) {
        setError(
          response.status === 403
            ? "需要管理员且已完成 TOTP 二次验证。"
            : errorMessage(
                payload as ApiEnvelope<unknown> | null,
                "读取长期游戏失败。",
              ),
        );
        return false;
      }
      setDetail(payload.data.game);
      setError("");
      return true;
    } catch {
      setError("网络异常，请稍后重试。");
      return false;
    }
  }, [gameId, router]);

  useEffect(() => {
    let active = true;
    void (async () => {
      await load();
      if (active) setLoading(false);
    })();
    return () => {
      active = false;
    };
  }, [load]);

  async function runAction(action: "pause" | "resume" | "lock" | "preview") {
    if (!detail?.currentDay || acting) return;
    if (
      action === "lock" &&
      !window.confirm(
        "锁定后玩家不能再提交；本页仍可预览，但不会结算。确定锁定？",
      )
    ) {
      return;
    }
    if (
      action === "pause" &&
      !window.confirm("暂停后玩家不能提交，提交计时会冻结。确定暂停？")
    ) {
      return;
    }

    setActing(action);
    setError("");
    try {
      const response = await fetch(
        `/api/admin/games/${encodeURIComponent(gameId)}/days/${detail.currentDay.dayNumber}/${action}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: "{}",
        },
      );
      if (response.status === 401) {
        router.push("/enter");
        return;
      }
      const payload = (await response.json().catch(() => null)) as
        | ApiEnvelope<{ day?: unknown; preview?: Preview }>
        | null;
      if (!response.ok) {
        setError(
          errorMessage(payload as ApiEnvelope<unknown> | null, "操作失败。"),
        );
        return;
      }
      if (action === "preview" && payload?.data?.preview) {
        setPreview(payload.data.preview);
      }
      await load();
    } catch {
      setError("网络异常，请稍后重试。");
    } finally {
      setActing(null);
    }
  }

  if (loading) {
    return (
      <p className="rounded-2xl border border-line bg-surface px-5 py-6 text-[15px] text-ink-muted">
        正在载入对局…
      </p>
    );
  }

  if (!detail) {
    return (
      <p
        role="alert"
        className="rounded-2xl border border-danger/30 bg-danger/5 px-5 py-6 text-[15px] text-danger"
      >
        {error || "对局不可用。"}
      </p>
    );
  }

  const day = detail.currentDay;
  const canPause = day?.status === "OPEN" || day?.status === "LOCKED";
  const canResume = day?.status === "PAUSED";
  const canLock = day?.status === "OPEN";
  const canPreview = day?.status === "LOCKED";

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

      <section className="rounded-2xl border border-line bg-surface p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="break-all text-2xl font-medium text-ink">
            {detail.gameName}
          </h2>
          <span
            className={`rounded-full px-2.5 py-1 text-[11px] ${
              detail.status === "ACTIVE"
                ? "bg-brand/15 text-brand"
                : "bg-surface-raised text-ink-muted"
            }`}
          >
            {detail.status === "ACTIVE" ? "进行中" : "已结束"}
          </span>
        </div>
        <p className="mt-2 text-[13px] text-ink-muted">
          {detail.gameType} · {detail.participantCount} 人 · 创建于{" "}
          {formatDate(detail.createdAt)}
        </p>
        <p className="mt-1 text-[13px] text-ink-muted">
          当前提交进度：{detail.aggregate.submittedCount} /{" "}
          {detail.aggregate.participantCount}
        </p>
      </section>

      <section className="rounded-2xl border border-line bg-surface p-5">
        <h2 className="text-2xl font-medium text-ink">当前游戏日</h2>
        {!day ? (
          <p className="mt-2 text-[15px] leading-6 text-ink-muted">
            没有进行中的 GameDay。
          </p>
        ) : (
          <>
            <p className="mt-2 text-[15px] text-ink">
              第 {day.dayNumber} 天 ·{" "}
              <span className="text-brand">
                {DAY_STATUS_LABELS[day.status] ?? day.status}
              </span>
            </p>
            <p className="mt-1 text-[13px] text-ink-muted">
              开放：{formatDate(day.opensAt)} · 截止：{formatDate(day.closesAt)}
            </p>
            {day.status === "PAUSED" ? (
              <p className="mt-1 text-[13px] text-ink-muted">
                暂停于 {formatDate(day.pausedAt)} · 来源{" "}
                {day.pausedFrom ? DAY_STATUS_LABELS[day.pausedFrom] ?? day.pausedFrom : "—"}
              </p>
            ) : null}
          </>
        )}

        {detail.status === "FINISHED" ? (
          <p className="mt-4 text-[13px] leading-5 text-ink-muted">
            游戏已结束，本页不提供回滚或重开。
          </p>
        ) : day ? (
          <div className="mt-4 flex flex-wrap gap-2">
            {canResume ? (
              <button
                type="button"
                onClick={() => void runAction("resume")}
                disabled={acting !== null}
                className={`min-h-11 rounded-full border border-success/40 px-4 text-[13px] text-success disabled:opacity-50 ${FOCUS_RING}`}
              >
                {acting === "resume" ? "恢复中…" : "恢复"}
              </button>
            ) : null}
            {canPause ? (
              <button
                type="button"
                onClick={() => void runAction("pause")}
                disabled={acting !== null}
                className={`min-h-11 rounded-full border border-line px-4 text-[13px] text-ink-muted disabled:opacity-50 ${FOCUS_RING}`}
              >
                {acting === "pause" ? "暂停中…" : "暂停"}
              </button>
            ) : null}
            {canLock ? (
              <button
                type="button"
                onClick={() => void runAction("lock")}
                disabled={acting !== null}
                className={`min-h-11 rounded-full border border-brand/40 bg-brand/10 px-4 text-[13px] text-brand disabled:opacity-50 ${FOCUS_RING}`}
              >
                {acting === "lock" ? "锁定中…" : "锁定"}
              </button>
            ) : null}
            {canPreview ? (
              <button
                type="button"
                onClick={() => void runAction("preview")}
                disabled={acting !== null}
                className={`min-h-11 rounded-full border border-brand/40 bg-brand/10 px-4 text-[13px] text-brand disabled:opacity-50 ${FOCUS_RING}`}
              >
                {acting === "preview" ? "预览中…" : "生成结算预览"}
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => void load()}
              className={`min-h-11 rounded-full border border-line px-4 text-[13px] text-ink-muted ${FOCUS_RING}`}
            >
              刷新
            </button>
          </div>
        ) : null}

        <p className="mt-3 text-[12px] leading-5 text-ink-muted">
          本页只提供暂停/恢复、锁定与预览。结算、回滚等不可逆操作需单独授权与流程。
        </p>
      </section>

      {preview ? (
        <section className="rounded-2xl border border-brand/30 bg-brand/5 p-5">
          <h2 className="text-2xl font-medium text-ink">结算预览</h2>
          <p className="mt-2 text-[13px] text-ink-muted">
            第 {preview.dayNumber} 天 · 提交 {preview.submittedCount} /{" "}
            {preview.participantCount} · revision {preview.revision}
          </p>
          <p className="mt-1 break-all text-[12px] text-ink-muted">
            previewHash：<code>{preview.previewHash}</code>
          </p>
          <details className="mt-3">
            <summary className="cursor-pointer text-[13px] text-ink-muted">
              查看预览数据
            </summary>
            <pre className="mt-2 max-h-72 overflow-auto rounded-xl bg-canvas p-3 text-[12px] leading-5 text-ink-muted">
              {JSON.stringify(
                { report: preview.report, outcome: preview.outcome },
                null,
                2,
              )}
            </pre>
          </details>
          <p className="mt-3 text-[12px] leading-5 text-ink-muted">
            预览不会改变游戏状态；本页不提供执行结算。
          </p>
        </section>
      ) : null}
    </div>
  );
}
