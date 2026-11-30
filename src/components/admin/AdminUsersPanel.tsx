"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { FOCUS_RING } from "@/components/focus-ring";

interface AdminUser {
  id: string;
  email: string;
  name: string;
  role: string;
  status: string;
  isAnonymous: boolean;
  twoFactorEnabled: boolean;
  createdAt: string;
  sessionCount: number;
}

interface ApiEnvelope<T> {
  ok: boolean;
  data?: T;
  error?: { code?: string; message?: string };
}

interface Filters {
  q: string;
  role: string;
  status: string;
}

function formatDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString("zh-CN");
}

function errorMessage(payload: ApiEnvelope<unknown> | null, fallback: string) {
  return payload?.error?.message ?? fallback;
}

export function AdminUsersPanel({ selfUserId }: { selfUserId: string }) {
  const router = useRouter();
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [acting, setActing] = useState<string | null>(null);

  const [q, setQ] = useState("");
  const [role, setRole] = useState("");
  const [status, setStatus] = useState("");
  const [applied, setApplied] = useState<Filters>({
    q: "",
    role: "",
    status: "",
  });

  const request = useCallback(
    async (
      filters: Filters,
      nextCursor?: string,
    ): Promise<{ users: AdminUser[]; nextCursor: string | null } | null> => {
      const query = new URLSearchParams({ limit: "50" });
      if (filters.q) query.set("q", filters.q);
      if (filters.role) query.set("role", filters.role);
      if (filters.status) query.set("status", filters.status);
      if (nextCursor) query.set("cursor", nextCursor);

      const response = await fetch(`/api/admin/users?${query}`, {
        cache: "no-store",
      });
      if (response.status === 401) {
        router.push("/enter");
        return null;
      }
      const payload = (await response.json().catch(() => null)) as
        | ApiEnvelope<{ users: AdminUser[]; nextCursor: string | null }>
        | null;
      if (!response.ok || !payload?.data) {
        setError(
          response.status === 403
            ? "需要管理员且已完成 TOTP 二次验证。"
            : errorMessage(payload, "读取用户失败，请重试。"),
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
      const page = await request(applied);
      if (!active) return;
      if (page) {
        setUsers(page.users);
        setCursor(page.nextCursor);
      }
      setLoading(false);
    })();
    return () => {
      active = false;
    };
  }, [applied, request]);

  function applyFilters(event: FormEvent) {
    event.preventDefault();
    setLoading(true);
    setError("");
    setApplied({ q: q.trim(), role, status });
  }

  function resetFilters() {
    setQ("");
    setRole("");
    setStatus("");
    setLoading(true);
    setError("");
    setApplied({ q: "", role: "", status: "" });
  }

  async function loadMore() {
    if (!cursor || loadingMore) return;
    setLoadingMore(true);
    setError("");
    const page = await request(applied, cursor);
    if (page) {
      setUsers((current) => {
        const seen = new Set(current.map((item) => item.id));
        return [
          ...current,
          ...page.users.filter((item) => !seen.has(item.id)),
        ];
      });
      setCursor(page.nextCursor);
    }
    setLoadingMore(false);
  }

  async function changeRole(user: AdminUser, nextRole: "PLAYER" | "ADMIN") {
    if (acting || user.id === selfUserId) return;
    const label = nextRole === "ADMIN" ? "设为管理员" : "降为玩家";
    if (!window.confirm(`${label}：${user.name}（${user.email}）？`)) return;

    setActing(`${user.id}:role`);
    setError("");
    setNotice("");
    try {
      const response = await fetch(
        `/api/admin/users/${encodeURIComponent(user.id)}/role`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ role: nextRole }),
        },
      );
      const payload = (await response.json().catch(() => null)) as
        | ApiEnvelope<{ userId: string; role: string }>
        | null;
      if (response.status === 401) {
        router.push("/enter");
        return;
      }
      if (!response.ok) {
        setError(
          errorMessage(payload as ApiEnvelope<unknown> | null, "修改角色失败。"),
        );
        return;
      }
      setUsers((current) =>
        current.map((item) =>
          item.id === user.id ? { ...item, role: nextRole } : item,
        ),
      );
      setNotice(`${user.name} 已${nextRole === "ADMIN" ? "设为管理员" : "降为玩家"}。`);
    } catch {
      setError("网络异常，请稍后重试。");
    } finally {
      setActing(null);
    }
  }

  async function changeStatus(
    user: AdminUser,
    nextStatus: "ACTIVE" | "SUSPENDED",
  ) {
    if (acting || user.id === selfUserId) return;
    const label = nextStatus === "SUSPENDED" ? "封禁" : "恢复";
    if (!window.confirm(`${label}：${user.name}（${user.email}）？`)) return;

    setActing(`${user.id}:status`);
    setError("");
    setNotice("");
    try {
      const response = await fetch(
        `/api/admin/users/${encodeURIComponent(user.id)}/status`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status: nextStatus }),
        },
      );
      const payload = (await response.json().catch(() => null)) as
        | ApiEnvelope<{ userId: string; status: string }>
        | null;
      if (response.status === 401) {
        router.push("/enter");
        return;
      }
      if (!response.ok) {
        setError(
          errorMessage(payload as ApiEnvelope<unknown> | null, "修改状态失败。"),
        );
        return;
      }
      setUsers((current) =>
        current.map((item) =>
          item.id === user.id
            ? {
                ...item,
                status: nextStatus,
                sessionCount:
                  nextStatus === "SUSPENDED" ? 0 : item.sessionCount,
              }
            : item,
        ),
      );
      setNotice(
        `${user.name} 已${nextStatus === "SUSPENDED" ? "封禁" : "恢复"}。`,
      );
    } catch {
      setError("网络异常，请稍后重试。");
    } finally {
      setActing(null);
    }
  }

  async function revokeSessions(user: AdminUser) {
    if (acting || user.id === selfUserId) return;
    if (
      !window.confirm(
        `撤销 ${user.name} 的全部 Session？该用户需要重新登录。`,
      )
    ) {
      return;
    }

    setActing(`${user.id}:sessions`);
    setError("");
    setNotice("");
    try {
      const response = await fetch(
        `/api/admin/users/${encodeURIComponent(user.id)}/sessions/revoke`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: "{}",
        },
      );
      const payload = (await response.json().catch(() => null)) as
        | ApiEnvelope<{ userId: string; revokedSessions: number }>
        | null;
      if (response.status === 401) {
        router.push("/enter");
        return;
      }
      if (!response.ok) {
        setError(
          errorMessage(payload as ApiEnvelope<unknown> | null, "撤销会话失败。"),
        );
        return;
      }
      setUsers((current) =>
        current.map((item) =>
          item.id === user.id ? { ...item, sessionCount: 0 } : item,
        ),
      );
      setNotice(
        `${user.name} 的 ${payload?.data?.revokedSessions ?? 0} 个 Session 已撤销。`,
      );
    } catch {
      setError("网络异常，请稍后重试。");
    } finally {
      setActing(null);
    }
  }

  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-line bg-surface p-5">
        <h2 className="text-2xl font-medium text-ink">筛选</h2>
        <form onSubmit={applyFilters} className="mt-4 grid gap-3 sm:grid-cols-3">
          <label className="block text-[13px] text-ink-muted sm:col-span-3">
            搜索昵称或邮箱
            <input
              type="search"
              value={q}
              onChange={(event) => setQ(event.target.value)}
              maxLength={100}
              placeholder="输入昵称或邮箱的一部分"
              className={`mt-1 min-h-11 w-full rounded-xl border border-line bg-surface-raised px-3 text-[15px] text-ink ${FOCUS_RING}`}
            />
          </label>
          <label className="block text-[13px] text-ink-muted">
            角色
            <select
              value={role}
              onChange={(event) => setRole(event.target.value)}
              className={`mt-1 min-h-11 w-full rounded-xl border border-line bg-surface-raised px-3 text-[15px] text-ink ${FOCUS_RING}`}
            >
              <option value="">全部</option>
              <option value="PLAYER">玩家</option>
              <option value="ADMIN">管理员</option>
            </select>
          </label>
          <label className="block text-[13px] text-ink-muted">
            状态
            <select
              value={status}
              onChange={(event) => setStatus(event.target.value)}
              className={`mt-1 min-h-11 w-full rounded-xl border border-line bg-surface-raised px-3 text-[15px] text-ink ${FOCUS_RING}`}
            >
              <option value="">全部</option>
              <option value="ACTIVE">正常</option>
              <option value="SUSPENDED">已封禁</option>
            </select>
          </label>
          <div className="flex flex-wrap items-end gap-2 sm:col-span-1">
            <button
              type="submit"
              className={`min-h-11 rounded-full bg-brand px-5 text-[15px] font-medium text-canvas ${FOCUS_RING}`}
            >
              查询
            </button>
            <button
              type="button"
              onClick={() => void resetFilters()}
              className={`min-h-11 rounded-full border border-line px-4 text-[15px] text-ink-muted ${FOCUS_RING}`}
            >
              重置
            </button>
          </div>
        </form>
      </section>

      {notice ? (
        <p
          role="status"
          className="rounded-xl border border-success/40 bg-success/10 px-4 py-3 text-[15px] text-success"
        >
          {notice}
        </p>
      ) : null}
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
          正在载入用户…
        </p>
      ) : users.length === 0 ? (
        <p className="rounded-2xl border border-line bg-surface px-5 py-6 text-[15px] text-ink-muted">
          没有匹配的用户。
        </p>
      ) : (
        <div className="space-y-3">
          {users.map((user) => {
            const isSelf = user.id === selfUserId;
            const busy = acting?.startsWith(`${user.id}:`) ?? false;
            return (
              <article
                key={user.id}
                className="rounded-2xl border border-line bg-surface p-4 sm:p-5"
              >
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h2 className="break-words text-lg font-medium text-ink">
                    {user.name}
                    {isSelf ? (
                      <span className="ml-2 rounded-full bg-brand/15 px-2 py-0.5 text-[11px] text-brand">
                        当前账号
                      </span>
                    ) : null}
                  </h2>
                  <span className="text-[11px] text-ink-muted">
                    注册于 {formatDate(user.createdAt)}
                  </span>
                </div>
                <p className="mt-1 break-all text-[13px] text-ink-muted">
                  {user.email}
                </p>
                <div className="mt-2 flex flex-wrap gap-1.5 text-[11px]">
                  <span
                    className={`rounded-full px-2 py-1 ${
                      user.role === "ADMIN"
                        ? "bg-brand/15 text-brand"
                        : "bg-surface-raised text-ink-muted"
                    }`}
                  >
                    {user.role === "ADMIN" ? "管理员" : "玩家"}
                  </span>
                  <span
                    className={`rounded-full px-2 py-1 ${
                      user.status === "ACTIVE"
                        ? "bg-success/15 text-success"
                        : "bg-danger/10 text-danger"
                    }`}
                  >
                    {user.status === "ACTIVE" ? "正常" : "已封禁"}
                  </span>
                  <span className="rounded-full bg-surface-raised px-2 py-1 text-ink-muted">
                    {user.isAnonymous ? "游客" : "注册"}
                  </span>
                  <span className="rounded-full bg-surface-raised px-2 py-1 text-ink-muted">
                    {user.twoFactorEnabled ? "2FA 已绑定" : "2FA 未绑定"}
                  </span>
                  <span className="rounded-full bg-surface-raised px-2 py-1 text-ink-muted">
                    会话 {user.sessionCount}
                  </span>
                </div>

                {isSelf ? (
                  <p className="mt-3 text-[12px] leading-5 text-ink-muted">
                    当前账号的角色、状态与会话操作请在管理员安全页处理。
                  </p>
                ) : (
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        void changeRole(
                          user,
                          user.role === "ADMIN" ? "PLAYER" : "ADMIN",
                        )
                      }
                      disabled={busy}
                      className={`min-h-11 rounded-full border border-line px-4 text-[13px] text-ink-muted disabled:opacity-50 ${FOCUS_RING}`}
                    >
                      {user.role === "ADMIN" ? "降为玩家" : "设为管理员"}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void changeStatus(
                          user,
                          user.status === "ACTIVE" ? "SUSPENDED" : "ACTIVE",
                        )
                      }
                      disabled={busy}
                      className={`min-h-11 rounded-full border px-4 text-[13px] disabled:opacity-50 ${
                        user.status === "ACTIVE"
                          ? "border-danger/40 text-danger"
                          : "border-success/40 text-success"
                      } ${FOCUS_RING}`}
                    >
                      {user.status === "ACTIVE" ? "封禁" : "恢复"}
                    </button>
                    <button
                      type="button"
                      onClick={() => void revokeSessions(user)}
                      disabled={busy || user.sessionCount === 0}
                      className={`min-h-11 rounded-full border border-line px-4 text-[13px] text-ink-muted disabled:opacity-50 ${FOCUS_RING}`}
                    >
                      撤销会话
                    </button>
                  </div>
                )}
              </article>
            );
          })}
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
