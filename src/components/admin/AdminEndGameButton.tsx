"use client";

import { useState } from "react";
import { FOCUS_RING } from "@/components/focus-ring";

export function AdminEndGameButton({ gameId }: { gameId: string }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState("");

  async function endGame() {
    if (reason.trim().length < 2) {
      setMessage("请填写至少 2 个字的结束原因。");
      return;
    }
    setSubmitting(true);
    setMessage("");
    try {
      const response = await fetch(
        `/api/admin/games/${encodeURIComponent(gameId)}/end`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ reason: reason.trim() }),
        },
      );
      const payload = (await response.json().catch(() => null)) as {
        ok?: boolean;
        error?: { message?: string };
      } | null;
      if (!response.ok) {
        setMessage(payload?.error?.message ?? "结束失败，请重试。");
        return;
      }
      setMessage("对局已结束，正在刷新…");
      window.setTimeout(() => window.location.reload(), 600);
    } catch {
      setMessage("网络异常，请重试。");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="mt-6 rounded-2xl border border-danger/30 bg-danger/5 p-5">
      <h2 className="text-lg font-medium text-ink">管理员结束</h2>
      <p className="mt-1 text-[13px] leading-6 text-ink-muted">
        长期对局不会因单人离线或空房自动结束；全员离线 5 分钟后会自动结束。管理员仍可在这里强制结束；结束后对局与房间关闭，历史保留。
      </p>
      {!open ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className={`mt-3 min-h-11 rounded-full border border-danger/40 px-4 text-[14px] text-danger ${FOCUS_RING}`}
        >
          结束这个对局
        </button>
      ) : (
        <div className="mt-3 space-y-2">
          <label className="block text-[12px] text-ink-muted" htmlFor="admin-end-reason">
            结束原因（写入审计）
          </label>
          <input
            id="admin-end-reason"
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            maxLength={200}
            className="min-h-11 w-full rounded-xl border border-line bg-surface px-3 text-[14px] text-ink outline-none focus:border-brand/60"
            placeholder="例如：玩家确认不再继续，管理员归档"
          />
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={submitting}
              onClick={() => void endGame()}
              className={`min-h-11 rounded-full bg-danger px-4 text-[14px] font-medium text-white disabled:opacity-50 ${FOCUS_RING}`}
            >
              {submitting ? "结束中…" : "确认结束"}
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => {
                setOpen(false);
                setMessage("");
              }}
              className={`min-h-11 rounded-full border border-line px-4 text-[14px] text-ink-muted ${FOCUS_RING}`}
            >
              取消
            </button>
          </div>
        </div>
      )}
      {message ? (
        <p className="mt-3 text-[13px] text-ink-muted">{message}</p>
      ) : null}
    </section>
  );
}
