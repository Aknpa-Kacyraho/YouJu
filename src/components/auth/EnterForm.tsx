"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { FOCUS_RING } from "@/components/focus-ring";
import { siteConfig } from "@/content/site";

type Mode = "guest" | "login";

const COLOR_TRANSITION =
  "transition-[color,background-color,border-color,text-decoration-color,fill,stroke]";

export function EnterForm({ next }: { next?: string }) {
  const router = useRouter();
  const safeNext =
    next && next.startsWith("/") && !next.startsWith("//") ? next : "/rooms";
  const [mode, setMode] = useState<Mode>("guest");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [rememberMe, setRememberMe] = useState(true);
  const [twoFactor, setTwoFactor] = useState(false);
  const [trustDevice, setTrustDevice] = useState(true);
  const [useBackupCode, setUseBackupCode] = useState(false);
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function readError(response: Response): Promise<string> {
    if (response.status === 429) {
      return "尝试过于频繁，请等待约 1 分钟再试。";
    }
    const payload = (await response.json().catch(() => null)) as
      | { error?: { message?: string }; message?: string }
      | null;
    const message = payload?.error?.message ?? payload?.message;
    if (message && /too many requests/i.test(message)) {
      return "尝试过于频繁，请等待约 1 分钟再试。";
    }
    return message ?? "操作失败，请重试";
  }

  async function routeAfterSignIn() {
    try {
      const response = await fetch("/api/auth/me", { cache: "no-store" });
      if (response.ok) {
        const payload = (await response.json()) as {
          data?: { user?: { role?: string; twoFactorEnabled?: boolean } };
        };
        const user = payload.data?.user;
        if (user?.role === "ADMIN" && user.twoFactorEnabled === false) {
          router.push("/admin/security");
          router.refresh();
          return;
        }
      }
    } catch {
      // 读取身份失败不阻塞登录；管理 API 仍会在服务端强制 TOTP。
    }

    router.push(safeNext);
    router.refresh();
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError("");
    setPending(true);

    try {
      if (twoFactor) {
        const endpoint = useBackupCode
          ? "/api/auth/two-factor/verify-backup-code"
          : "/api/auth/two-factor/verify-totp";
        const response = await fetch(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ code, trustDevice }),
        });

        if (!response.ok) {
          if (response.status === 401 && twoFactor) {
            setError(
              "验证码不正确或已过期。请确认手机时间已自动同步，再试一次。",
            );
            return;
          }
          setError(await readError(response));
          return;
        }

        await routeAfterSignIn();
        return;
      }

      const endpoint =
        mode === "guest" ? "/api/auth/guest" : "/api/auth/sign-in/email";
      const body =
        mode === "guest" ? { name } : { email, password, rememberMe };

      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

      if (!response.ok) {
        setError(await readError(response));
        return;
      }

      if (mode === "guest") {
        const payload = (await response.json().catch(() => null)) as {
          data?: { nameUpdated?: boolean };
        } | null;
        if (payload?.data?.nameUpdated === false) {
          router.push(
            safeNext === "/rooms" ? "/rooms?notice=guest-name-unsaved" : safeNext,
          );
          router.refresh();
          return;
        }
      }

      if (mode === "login") {
        const payload = (await response.json().catch(() => null)) as {
          twoFactorRedirect?: boolean;
        } | null;
        if (payload?.twoFactorRedirect) {
          setTwoFactor(true);
          setUseBackupCode(false);
          setCode("");
          setPassword("");
          return;
        }
      }

      await routeAfterSignIn();
    } catch {
      setError("网络异常，请稍后重试");
    } finally {
      setPending(false);
    }
  }

  function resetTwoFactor() {
    setTwoFactor(false);
    setUseBackupCode(false);
    setCode("");
    setError("");
  }

  return (
    <div className="w-full rounded-2xl border border-line bg-surface p-6 sm:p-8">
      {twoFactor ? (
        <div className="rounded-xl border border-brand/30 bg-brand/10 px-4 py-3 text-[15px] text-ink">
          已通过密码验证。请输入{useBackupCode ? "恢复码" : "认证器中的 6 位验证码"}完成登录。
        </div>
      ) : (
        <div
          role="group"
          aria-label="登录方式"
          className="grid grid-cols-2 gap-2 rounded-xl border border-line bg-surface-raised p-1"
        >
          <button
            type="button"
            onClick={() => setMode("guest")}
            aria-pressed={mode === "guest"}
            className={`min-h-11 rounded-lg text-[15px] ${COLOR_TRANSITION} ${FOCUS_RING} ${
              mode === "guest" ? "bg-brand/15 text-brand" : "text-ink-muted"
            }`}
          >
            游客进入
          </button>
          <button
            type="button"
            onClick={() => setMode("login")}
            aria-pressed={mode === "login"}
            className={`min-h-11 rounded-lg text-[15px] ${COLOR_TRANSITION} ${FOCUS_RING} ${
              mode === "login" ? "bg-brand/15 text-brand" : "text-ink-muted"
            }`}
          >
            邮箱登录
          </button>
        </div>
      )}

      <form onSubmit={submit} className="mt-6 space-y-4">
        {twoFactor ? (
          <>
            <label className="block">
              <span className="text-[15px] text-ink-muted">
                {useBackupCode ? "恢复码" : "6 位验证码"}
              </span>
              <input
                value={code}
                onChange={(event) => setCode(event.target.value)}
                required
                autoFocus
                autoComplete="one-time-code"
                inputMode={useBackupCode ? "text" : "numeric"}
                maxLength={useBackupCode ? 32 : 6}
                className="mt-2 min-h-11 w-full rounded-xl border border-line bg-canvas px-3 font-mono text-lg tracking-[0.2em] text-ink focus:border-brand"
                placeholder={useBackupCode ? "xxxxx-xxxxx" : "123456"}
              />
            </label>
            <div className="flex flex-wrap items-center justify-between gap-2 text-[15px]">
              <button
                type="button"
                onClick={() => {
                  setUseBackupCode((value) => !value);
                  setCode("");
                  setError("");
                }}
                className="min-h-11 text-brand hover:underline"
              >
                {useBackupCode ? "改用验证器验证码" : "使用恢复码"}
              </button>
              <button
                type="button"
                onClick={resetTwoFactor}
                className="min-h-11 text-ink-muted hover:text-ink"
              >
                返回登录
              </button>
            </div>
            <label className="flex items-center gap-2 text-[14px] text-ink-muted">
              <input
                type="checkbox"
                checked={trustDevice}
                onChange={(event) => setTrustDevice(event.target.checked)}
              />
              在此设备上信任 30 天，期间不再要求验证码
            </label>
          </>
        ) : mode === "guest" ? (
          <label className="block">
            <span className="text-[15px] text-ink-muted">昵称</span>
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              minLength={2}
              maxLength={16}
              required
              autoComplete="nickname"
              className="mt-2 min-h-11 w-full rounded-xl border border-line bg-canvas px-3 text-ink focus:border-brand"
              placeholder="例如：夜航员"
            />
          </label>
        ) : (
          <>
            <label className="block">
              <span className="text-[15px] text-ink-muted">邮箱</span>
              <input
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                type="email"
                required
                autoComplete="email"
                className="mt-2 min-h-11 w-full rounded-xl border border-line bg-canvas px-3 text-ink focus:border-brand"
                placeholder="you@example.com"
              />
            </label>
            <label className="block">
              <span className="text-[15px] text-ink-muted">密码</span>
              <input
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                type="password"
                minLength={10}
                maxLength={128}
                required
                autoComplete="current-password"
                className="mt-2 min-h-11 w-full rounded-xl border border-line bg-canvas px-3 text-ink focus:border-brand"
                placeholder="至少 10 位"
              />
            </label>
            <label className="flex items-center gap-2 text-[14px] text-ink-muted">
              <input
                type="checkbox"
                checked={rememberMe}
                onChange={(event) => setRememberMe(event.target.checked)}
              />
              在此设备上记住登录 30 天
            </label>
          </>
        )}

        {error ? (
          <p
            role="alert"
            aria-atomic="true"
            className="rounded-xl border border-danger/30 bg-danger/5 px-3 py-2 text-[15px] text-danger"
          >
            {error}
          </p>
        ) : null}

        <button
          type="submit"
          disabled={pending}
          className={`min-h-11 w-full rounded-xl bg-brand px-4 text-[15px] font-medium text-canvas transition-opacity ${FOCUS_RING} disabled:opacity-60`}
        >
          {pending
            ? "处理中…"
            : twoFactor
              ? "验证并登录"
              : mode === "guest"
                ? "以游客身份进入"
                : "登录"}
        </button>
      </form>

      <p className="mt-4 text-center text-xs leading-5 text-ink-muted">
        继续即表示你已满 14 周岁，并已阅读同意{" "}
        <a
          href={`${siteConfig.url}/terms`}
          className="text-brand hover:underline"
        >
          用户协议
        </a>{" "}
        和{" "}
        <a
          href={`${siteConfig.url}/privacy`}
          className="text-brand hover:underline"
        >
          隐私政策
        </a>
        。
      </p>

      {twoFactor ? null : (
        <p className="mt-3 text-center text-[15px] text-ink-muted">
          已有邀请码？{" "}
          <Link href="/register" className="text-brand hover:underline">
            注册账号
          </Link>
        </p>
      )}
    </div>
  );
}
