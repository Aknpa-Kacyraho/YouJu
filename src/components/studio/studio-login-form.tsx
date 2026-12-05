"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { FOCUS_RING } from "@/components/focus-ring";

type Step = "password" | "totp";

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

export function StudioLoginForm() {
  const router = useRouter();
  const [step, setStep] = useState<Step>("password");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [useBackupCode, setUseBackupCode] = useState(false);
  const [code, setCode] = useState("");
  const [trustDevice, setTrustDevice] = useState(true);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError("");
    setPending(true);

    try {
      if (step === "totp") {
        const endpoint = useBackupCode
          ? "/studio/api/auth/two-factor/verify-backup-code"
          : "/studio/api/auth/two-factor/verify-totp";
        const response = await fetch(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "same-origin",
          body: JSON.stringify({ code, trustDevice }),
        });

        if (!response.ok) {
          if (response.status === 401 && step === "totp") {
            setError(
              "验证码不正确或已过期。请确认手机时间已自动同步，再试一次。",
            );
            return;
          }
          setError(await readError(response));
          return;
        }

        router.push("/studio");
        router.refresh();
        return;
      }

      const response = await fetch("/studio/api/auth/sign-in/email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ email, password }),
      });

      if (!response.ok) {
        setError(await readError(response));
        return;
      }

      const payload = (await response.json().catch(() => null)) as {
        twoFactorRedirect?: boolean;
      } | null;

      if (payload?.twoFactorRedirect) {
        setStep("totp");
        setUseBackupCode(false);
        setCode("");
        setPassword("");
        return;
      }

      router.push("/studio");
      router.refresh();
    } catch {
      setError("网络异常，请稍后重试");
    } finally {
      setPending(false);
    }
  }

  function backToPassword() {
    setStep("password");
    setUseBackupCode(false);
    setCode("");
    setError("");
  }

  return (
    <div className="w-full rounded-2xl border border-line bg-surface p-6 sm:p-8">
      {step === "totp" ? (
        <div className="rounded-xl border border-brand/30 bg-brand/10 px-4 py-3 text-[15px] text-ink">
          密码已验证。请输入
          {useBackupCode ? "恢复码" : "认证器中的 6 位验证码"}完成 Studio 登录。
        </div>
      ) : (
        <p className="text-[15px] leading-7 text-ink-muted">
          使用你的管理员邮箱和密码。Studio 会单独建立根域会话，不会改变游局登录状态。
        </p>
      )}

      <form onSubmit={submit} className="mt-6 space-y-4">
        {step === "totp" ? (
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
                onClick={backToPassword}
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
            : step === "totp"
              ? "验证并登录"
              : "登录 Studio"}
        </button>
      </form>
    </div>
  );
}
