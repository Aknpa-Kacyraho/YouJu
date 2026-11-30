"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { FOCUS_RING } from "@/components/focus-ring";

interface AuditLog {
  id: string;
  action: string;
  targetType: string;
  targetId: string | null;
  detail: unknown;
  createdAt: string;
  actor: { id: string; name: string; email: string };
}

interface ApiEnvelope<T> {
  ok: boolean;
  data?: T;
  error?: { code?: string; message?: string };
}

const ACTION_LABELS: Record<string, string> = {
  INVITE_CREATED: "创建邀请码",
  INVITE_REVOKED: "撤销邀请码",
  USER_ROLE_CHANGED: "修改用户角色",
  USER_STATUS_CHANGED: "修改用户状态",
  USER_SESSIONS_REVOKED: "撤销用户会话",
  CHAT_MESSAGE_DELETED: "删除聊天消息",
  PERSISTENT_GAME_CREATED: "创建长期游戏",
  DAY_PAUSED: "暂停游戏日",
  DAY_RESUMED: "恢复游戏日",
  DAY_LOCKED: "锁定游戏日",
  DAY_PREVIEWED: "预览结算",
  SETTLE_BEGIN: "开始结算",
  SETTLE_APPLIED: "结算完成",
  SETTLE_FAILED: "结算失败",
  SETTLE_INTERRUPTED: "结算中断",
  ROLLBACK_APPLIED: "回滚结算",
  ADMIN_TOTP_ENABLED: "启用管理员 TOTP",
  ADMIN_TOTP_VERIFIED: "管理员 TOTP 验证",
  ADMIN_TOTP_RESET: "重置管理员 TOTP",
  GUEST_LINKED: "游客绑定账号",
};

const ACTION_OPTIONS = Object.keys(ACTION_LABELS);

function actionLabel(action: string): string {
  return ACTION_LABELS[action] ?? action;
}

function formatDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString("zh-CN");
}

export function AdminAuditPanel() {
  const router = useRouter();
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");
  const [action, setAction] = useState("");
  const [appliedAction, setAppliedAction] = useState("");

  const request = useCallback(
    async (
      actionFilter: string,
      nextCursor?: string,
    ): Promise<{ logs: AuditLog[]; nextCursor: string | null } | null> => {
      const query = new URLSearchParams({ limit: "50" });
      if (actionFilter) query.set("action", actionFilter);
      if (nextCursor) query.set("cursor", nextCursor);

      const response = await fetch(`/api/admin/audit?${query}`, {
        cache: "no-store",
      });
      if (response.status === 401) {
        router.push("/enter");
        return null;
      }
      const payload = (await response.json().catch(() => null)) as
        | ApiEnvelope<{ logs: AuditLog[]; nextCursor: string | null }>
        | null;
      if (!response.ok || !payload?.data) {
        setError(
          response.status === 403
            ? "需要管理员且已完成 TOTP 二次验证。"
            : (payload?.error?.message ?? "读取审计日志失败，请重试。"),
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
      const page = await request(appliedAction);
      if (!active) return;
      if (page) {
        setLogs(page.logs);
        setCursor(page.nextCursor);
      }
      setLoading(false);
    })();
    return () => {
      active = false;
    };
  }, [appliedAction, request]);

  function applyFilter(event: FormEvent) {
    event.preventDefault();
    setLoading(true);
    setError("");
    setAppliedAction(action);
  }

  function resetFilter() {
    setAction("");
    setLoading(true);
    setError("");
    setAppliedAction("");
  }

  async function loadMore() {
    if (!cursor || loadingMore) return;
    setLoadingMore(true);
    setError("");
    const page = await request(appliedAction, cursor);
    if (page) {
      setLogs((current) => {
        const seen = new Set(current.map((item) => item.id));
        return [
          ...current,
          ...page.logs.filter((item) => !seen.has(item.id)),
        ];
      });
      setCursor(page.nextCursor);
    }
    setLoadingMore(false);
  }

  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-line bg-surface p-5">
        <h2 className="text-2xl font-medium text-ink">筛选</h2>
        <form onSubmit={applyFilter} className="mt-4 flex flex-wrap items-end gap-2">
          <label className="block min-w-0 flex-1 text-[13px] text-ink-muted">
            操作类型
            <select
              value={action}
              onChange={(event) => setAction(event.target.value)}
              className={`mt-1 min-h-11 w-full rounded-xl border border-line bg-surface-raised px-3 text-[15px] text-ink ${FOCUS_RING}`}
            >
              <option value="">全部</option>
              {ACTION_OPTIONS.map((option) => (
                <option key={option} value={option}>
                  {ACTION_LABELS[option]}
                </option>
              ))}
            </select>
          </label>
          <button
            type="submit"
            className={`min-h-11 rounded-full bg-brand px-5 text-[15px] font-medium text-canvas ${FOCUS_RING}`}
          >
            查询
          </button>
          <button
            type="button"
            onClick={resetFilter}
            className={`min-h-11 rounded-full border border-line px-4 text-[15px] text-ink-muted ${FOCUS_RING}`}
          >
            重置
          </button>
        </form>
      </section>

      {error ? (
        <p
          role="alert"
          aria-atomic="true"
          className="rounded-xl border border-danger/30 bg-danger/5 px-4 py-3 text-[15px] text-danger"
        >
          {error}
        </p>
      ) : null}

      {loading ? (
        <p className="rounded-2xl border border-line bg-surface px-5 py-6 text-[15px] text-ink-muted">
          正在载入审计日志…
        </p>
      ) : logs.length === 0 ? (
        <p className="rounded-2xl border border-line bg-surface px-5 py-6 text-[15px] text-ink-muted">
          没有匹配的审计记录。
        </p>
      ) : (
        <div className="space-y-3">
          {logs.map((log) => (
            <article
              key={log.id}
              className="rounded-2xl border border-line bg-surface p-4 sm:p-5"
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="text-lg font-medium text-ink">
                  {actionLabel(log.action)}
                </h2>
                <span className="text-[11px] text-ink-muted">
                  {formatDate(log.createdAt)}
                </span>
              </div>
              <p className="mt-1 break-all text-[13px] text-ink-muted">
                操作者：{log.actor.name}（{log.actor.email}）
              </p>
              <p className="mt-1 break-all text-[13px] text-ink-muted">
                目标：{log.targetType}
                {log.targetId ? ` · ${log.targetId}` : ""}
              </p>
              {log.detail ? (
                <details className="mt-2">
                  <summary className="cursor-pointer text-[13px] text-ink-muted">
                    详情
                  </summary>
                  <pre className="mt-2 max-h-64 overflow-auto rounded-xl bg-canvas p-3 text-[12px] leading-5 text-ink-muted">
                    {JSON.stringify(log.detail, null, 2)}
                  </pre>
                </details>
              ) : null}
            </article>
          ))}
        </div>
      )}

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
