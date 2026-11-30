"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { FOCUS_RING } from "@/components/focus-ring";

interface InviteRedemption {
  id: string;
  email: string;
  status: string;
  userId: string | null;
  createdAt: string;
  consumedAt: string | null;
}

interface Invite {
  id: string;
  code: string;
  maxUses: number;
  usedCount: number;
  remaining: number;
  expiresAt: string | null;
  revokedAt: string | null;
  note: string | null;
  createdAt: string;
  redemptions: InviteRedemption[];
}

interface ApiEnvelope<T> {
  ok: boolean;
  data?: T;
  error?: { code?: string; message?: string };
}

function formatDate(value: string | null): string {
  if (!value) return "不过期";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString("zh-CN");
}

function redemptionLabel(status: string): string {
  if (status === "CONSUMED") return "已使用";
  if (status === "RELEASED") return "已释放";
  return "预占中";
}

function statusOf(invite: Invite): {
  label: string;
  className: string;
} {
  if (invite.revokedAt) {
    return { label: "已撤销", className: "bg-danger/10 text-danger" };
  }
  if (invite.expiresAt && new Date(invite.expiresAt).getTime() <= Date.now()) {
    return { label: "已过期", className: "bg-surface-raised text-ink-muted" };
  }
  if (invite.remaining <= 0) {
    return { label: "已用尽", className: "bg-surface-raised text-ink-muted" };
  }
  return { label: "可用", className: "bg-success/15 text-success" };
}

export function AdminInvitesPanel() {
  const router = useRouter();
  const [invites, setInvites] = useState<Invite[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [maxUses, setMaxUses] = useState("1");
  const [expiresAt, setExpiresAt] = useState("");
  const [note, setNote] = useState("");
  const [created, setCreated] = useState<Invite | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [revoking, setRevoking] = useState<string | null>(null);

  const load = useCallback(async () => {
    const response = await fetch("/api/admin/invites", { cache: "no-store" });
    if (response.status === 401) {
      router.push("/enter");
      return null;
    }
    const payload = (await response.json().catch(() => null)) as
      | ApiEnvelope<{ invites: Invite[] }>
      | null;
    if (!response.ok || !payload?.data) {
      if (response.status === 403) {
        setError("需要管理员且已完成 TOTP 二次验证。");
      } else {
        setError(payload?.error?.message ?? "读取邀请码失败，请重试。");
      }
      return null;
    }
    return payload.data.invites;
  }, [router]);

  useEffect(() => {
    let active = true;
    void (async () => {
      setLoading(true);
      const items = await load();
      if (!active) return;
      if (items) {
        setInvites(items);
        setError("");
      }
      setLoading(false);
    })();
    return () => {
      active = false;
    };
  }, [load]);

  async function refresh() {
    setError("");
    const items = await load();
    if (items) setInvites(items);
  }

  async function create(event: FormEvent) {
    event.preventDefault();
    if (pending) return;
    const uses = Number(maxUses);
    if (!Number.isInteger(uses) || uses < 1 || uses > 100) {
      setError("使用次数必须是 1～100 的整数。");
      return;
    }
    let isoExpires: string | null = null;
    if (expiresAt) {
      const parsed = new Date(expiresAt);
      if (Number.isNaN(parsed.getTime()) || parsed.getTime() <= Date.now()) {
        setError("过期时间必须晚于当前时间。");
        return;
      }
      isoExpires = parsed.toISOString();
    }

    setError("");
    setPending(true);
    try {
      const response = await fetch("/api/admin/invites", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          maxUses: uses,
          expiresAt: isoExpires,
          note: note.trim() || null,
        }),
      });
      if (response.status === 401) {
        router.push("/enter");
        return;
      }
      const payload = (await response.json().catch(() => null)) as
        | ApiEnvelope<{ invite: Invite }>
        | null;
      if (!response.ok || !payload?.data?.invite) {
        setError(payload?.error?.message ?? "创建邀请码失败，请重试。");
        return;
      }
      const invite = payload.data.invite;
      setInvites((current) => [invite, ...current]);
      setCreated(invite);
      setMaxUses("1");
      setExpiresAt("");
      setNote("");
    } catch {
      setError("网络异常，请稍后重试。");
    } finally {
      setPending(false);
    }
  }

  async function revoke(invite: Invite) {
    if (revoking || invite.revokedAt) return;
    const confirmed = window.confirm(
      "撤销后该邀请码不能再用于注册。已注册的账号不受影响。确定撤销？",
    );
    if (!confirmed) return;

    setError("");
    setRevoking(invite.id);
    try {
      const response = await fetch(
        `/api/admin/invites/${encodeURIComponent(invite.id)}/revoke`,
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
        | ApiEnvelope<{ revoked: boolean }>
        | null;
      if (!response.ok) {
        setError(payload?.error?.message ?? "撤销失败，请重试。");
        return;
      }
      setInvites((current) =>
        current.map((item) =>
          item.id === invite.id
            ? { ...item, revokedAt: new Date().toISOString() }
            : item,
        ),
      );
    } catch {
      setError("网络异常，请稍后重试。");
    } finally {
      setRevoking(null);
    }
  }

  async function copy(code: string) {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(code);
      window.setTimeout(() => setCopied(null), 1600);
    } catch {
      setError("复制失败，请手动选中邀请码。");
    }
  }

  if (loading) {
    return (
      <p className="rounded-2xl border border-line bg-surface px-5 py-6 text-[15px] text-ink-muted">
        正在载入邀请码…
      </p>
    );
  }

  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-line bg-surface p-5">
        <h2 className="text-2xl font-medium text-ink">创建邀请码</h2>
        <form onSubmit={create} className="mt-4 grid gap-4 sm:grid-cols-2">
          <label className="block text-[15px] text-ink">
            使用次数（1～100）
            <input
              type="number"
              min={1}
              max={100}
              step={1}
              required
              value={maxUses}
              onChange={(event) => setMaxUses(event.target.value)}
              disabled={pending}
              className={`mt-1 min-h-11 w-full rounded-xl border border-line bg-surface-raised px-3 text-[15px] text-ink ${FOCUS_RING}`}
            />
          </label>
          <label className="block text-[15px] text-ink">
            过期时间（可选）
            <input
              type="datetime-local"
              value={expiresAt}
              onChange={(event) => setExpiresAt(event.target.value)}
              disabled={pending}
              className={`mt-1 min-h-11 w-full rounded-xl border border-line bg-surface-raised px-3 text-[15px] text-ink ${FOCUS_RING}`}
            />
          </label>
          <label className="block text-[15px] text-ink sm:col-span-2">
            备注（可选，≤200 字）
            <input
              type="text"
              maxLength={200}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              disabled={pending}
              placeholder="发给谁、用于什么"
              className={`mt-1 min-h-11 w-full rounded-xl border border-line bg-surface-raised px-3 text-[15px] text-ink ${FOCUS_RING}`}
            />
          </label>
          <div className="flex flex-wrap gap-2 sm:col-span-2">
            <button
              type="submit"
              disabled={pending}
              className={`min-h-11 rounded-full bg-brand px-6 text-[15px] font-medium text-canvas disabled:opacity-60 ${FOCUS_RING}`}
            >
              {pending ? "创建中…" : "创建邀请码"}
            </button>
            <button
              type="button"
              onClick={() => void refresh()}
              className={`min-h-11 rounded-full border border-line px-5 text-[15px] text-ink-muted ${FOCUS_RING}`}
            >
              刷新列表
            </button>
          </div>
        </form>

        {created ? (
          <div className="mt-4 rounded-xl border border-success/40 bg-success/10 p-4">
            <p className="text-[15px] text-ink">邀请码已创建</p>
            <div className="mt-2 flex flex-wrap items-center gap-3">
              <code className="break-all rounded-lg bg-canvas px-3 py-2 font-mono text-lg tracking-widest text-ink">
                {created.code}
              </code>
              <button
                type="button"
                onClick={() => void copy(created.code)}
                className={`min-h-11 rounded-full border border-success/40 px-4 text-[15px] text-success ${FOCUS_RING}`}
              >
                {copied === created.code ? "已复制" : "复制"}
              </button>
            </div>
            <p className="mt-2 text-[13px] text-ink-muted">
              剩余 {created.remaining} / {created.maxUses} 次 ·{" "}
              {formatDate(created.expiresAt)}
            </p>
          </div>
        ) : null}

        {error ? (
          <p
            role="alert"
            aria-atomic="true"
            className="mt-4 rounded-xl border border-danger/30 bg-danger/5 px-4 py-3 text-[15px] text-danger"
          >
            {error}
          </p>
        ) : null}
      </section>

      <section aria-label="邀请码列表" className="space-y-3">
        {invites.length === 0 ? (
          <p className="rounded-2xl border border-line bg-surface px-5 py-6 text-[15px] text-ink-muted">
            还没有邀请码。创建一个发给朋友。
          </p>
        ) : (
          invites.map((invite) => {
            const status = statusOf(invite);
            return (
              <article
                key={invite.id}
                className="rounded-2xl border border-line bg-surface p-4 sm:p-5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <code className="break-all font-mono text-lg tracking-widest text-ink">
                    {invite.code}
                  </code>
                  <span
                    className={`rounded-full px-2.5 py-1 text-[11px] ${status.className}`}
                  >
                    {status.label}
                  </span>
                </div>
                <p className="mt-2 text-[13px] text-ink-muted">
                  剩余 {invite.remaining} / {invite.maxUses} 次 · 创建于{" "}
                  {formatDate(invite.createdAt)} ·{" "}
                  {invite.expiresAt
                    ? `过期 ${formatDate(invite.expiresAt)}`
                    : "不过期"}
                </p>
                {invite.note ? (
                  <p className="mt-1 break-words text-[13px] text-ink-muted">
                    备注：{invite.note}
                  </p>
                ) : null}

                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => void copy(invite.code)}
                    className={`min-h-11 rounded-full border border-line px-4 text-[13px] text-ink-muted ${FOCUS_RING}`}
                  >
                    {copied === invite.code ? "已复制" : "复制"}
                  </button>
                  {!invite.revokedAt ? (
                    <button
                      type="button"
                      onClick={() => void revoke(invite)}
                      disabled={revoking === invite.id}
                      className={`min-h-11 rounded-full border border-danger/40 px-4 text-[13px] text-danger disabled:opacity-50 ${FOCUS_RING}`}
                    >
                      {revoking === invite.id ? "撤销中…" : "撤销"}
                    </button>
                  ) : null}
                </div>

                {(invite.redemptions?.length ?? 0) > 0 ? (
                  <details className="mt-3">
                    <summary className="cursor-pointer text-[13px] text-ink-muted">
                      兑换记录（{invite.redemptions.length}）
                    </summary>
                    <ul className="mt-2 space-y-1.5">
                      {invite.redemptions.map((redemption) => (
                        <li
                          key={redemption.id}
                          className="flex flex-wrap justify-between gap-2 text-[12px] text-ink-muted"
                        >
                          <span className="break-all">{redemption.email}</span>
                          <span>
                            {redemptionLabel(redemption.status)} ·{" "}
                            {formatDate(redemption.createdAt)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </details>
                ) : null}
              </article>
            );
          })
        )}
      </section>
    </div>
  );
}
