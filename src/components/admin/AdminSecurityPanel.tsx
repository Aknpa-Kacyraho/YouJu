"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { FOCUS_RING } from "@/components/focus-ring";

interface EnablePayload {
  totpURI?: string;
  backupCodes?: string[];
  message?: string;
  error?: { message?: string };
}

function errorMessage(payload: unknown, fallback: string): string {
  if (!payload || typeof payload !== "object") return fallback;
  const value = payload as {
    message?: unknown;
    error?: { message?: unknown };
  };
  if (typeof value.error?.message === "string") return value.error.message;
  if (typeof value.message === "string") return value.message;
  return fallback;
}

function parseSecret(uri: string): string | null {
  try {
    return new URL(uri).searchParams.get("secret");
  } catch {
    return null;
  }
}

export function AdminSecurityPanel({
  enabled,
  email,
  basePath = "/api/auth",
}: {
  enabled: boolean;
  email: string;
  basePath?: string;
}) {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [totpURI, setTotpURI] = useState<string | null>(null);
  const [backupCodes, setBackupCodes] = useState<string[]>([]);
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [verified, setVerified] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);

  if (enabled || verified) {
    return (
      <section className="rounded-2xl border border-line bg-surface p-6 sm:p-8">
        <p className="text-[15px] font-medium text-brand">TOTP 已启用</p>
        <p className="mt-3 text-[15px] leading-7 text-ink-muted">
          管理 API 现在要求已完成 TOTP 验证的 Session。每次登录都会重新验证，
          不使用“信任设备”。
        </p>
        <div className="mt-5 rounded-xl border border-line bg-canvas p-4">
          <p className="text-[15px] text-ink">恢复码已生成并加密保存。</p>
          <p className="mt-2 text-[15px] leading-6 text-ink-muted">
            如果验证器或恢复码丢失，请在受控终端执行：
          </p>
          <code className="mt-3 block break-all rounded-lg bg-surface-raised px-3 py-2 font-mono text-xs text-ink">
            npm run admin:reset-2fa -- {email}
          </code>
          <p className="mt-3 text-xs leading-5 text-ink-muted">
            重置会清除 TOTP、恢复码和该管理员全部 Session，并写入审计。
          </p>
        </div>
      </section>
    );
  }

  async function startSetup(event: FormEvent) {
    event.preventDefault();
    setError("");
    setPending(true);

    try {
      const response = await fetch(`${basePath}/two-factor/enable`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      const payload = (await response.json().catch(() => null)) as
        | EnablePayload
        | null;

      if (!response.ok) {
        setError(errorMessage(payload, "无法开始绑定，请确认密码"));
        return;
      }
      if (!payload?.totpURI || !Array.isArray(payload.backupCodes)) {
        setError("服务器返回的绑定信息不完整，请重试");
        return;
      }

      setTotpURI(payload.totpURI);
      setBackupCodes(payload.backupCodes);
      setPassword("");
    } catch {
      setError("网络异常，请稍后重试");
    } finally {
      setPending(false);
    }
  }

  async function verify(event: FormEvent) {
    event.preventDefault();
    setError("");
    setPending(true);

    try {
      const response = await fetch(`${basePath}/two-factor/verify-totp`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code }),
      });
      const payload = await response.json().catch(() => null);

      if (!response.ok) {
        setError(errorMessage(payload, "验证码不正确，请重试"));
        return;
      }

      setCode("");
      setTotpURI(null);
      setBackupCodes([]);
      setVerified(true);
      router.refresh();
    } catch {
      setError("网络异常，请稍后重试");
    } finally {
      setPending(false);
    }
  }

  async function copy(value: string, label: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(label);
    } catch {
      setError("复制失败，请手动选择文本");
    }
  }

  const secret = totpURI ? parseSecret(totpURI) : null;

  if (!totpURI) {
    return (
      <section className="rounded-2xl border border-line bg-surface p-6 sm:p-8">
        <p className="text-[15px] font-medium text-ink">首次绑定</p>
        <p className="mt-3 text-[15px] leading-7 text-ink-muted">
          输入当前密码后，服务器会生成 TOTP secret 和一次性恢复码。
          恢复码只显示一次，请离线保存。
        </p>
        <form onSubmit={startSetup} className="mt-6 max-w-md space-y-4">
          <label className="block">
            <span className="text-[15px] text-ink-muted">当前密码</span>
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
            {pending ? "生成中…" : "生成 TOTP 与恢复码"}
          </button>
        </form>
      </section>
    );
  }

  return (
    <section className="rounded-2xl border border-line bg-surface p-6 sm:p-8">
      <p
        role="status"
        aria-live="polite"
        aria-atomic="true"
        className="sr-only"
      >
        {copied === "secret"
          ? "密钥已复制"
          : copied === "codes"
            ? "恢复码已复制"
            : ""}
      </p>
      <p className="text-[15px] font-medium text-ink">完成绑定</p>

      <div className="mt-5 space-y-5">
        <div>
          <p className="text-[15px] text-ink">
            1. 在认证器中手动添加以下密钥
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <code className="min-w-0 break-all rounded-lg bg-canvas px-3 py-2 font-mono text-[15px] text-ink">
              {secret ?? totpURI}
            </code>
            <button
              type="button"
              onClick={() => copy(secret ?? totpURI, "secret")}
              className={`min-h-11 rounded-xl border border-line px-3 text-[15px] text-ink-muted hover:text-ink ${FOCUS_RING}`}
            >
              {copied === "secret" ? "已复制" : "复制"}
            </button>
          </div>
          <details className="mt-2 text-xs text-ink-muted">
            <summary
              className={`inline-flex min-h-11 cursor-pointer items-center ${FOCUS_RING}`}
            >
              查看完整 otpauth URI
            </summary>
            <code className="mt-2 block break-all rounded-lg bg-canvas px-3 py-2 font-mono">
              {totpURI}
            </code>
          </details>
        </div>

        <div>
          <p className="text-[15px] text-ink">2. 保存一次性恢复码</p>
          <p className="mt-1 text-xs leading-5 text-ink-muted">
            每个恢复码只能使用一次；离开本页后不会再显示。
            不要写入聊天、日志或 localStorage。
          </p>
          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
            {backupCodes.map((backupCode) => (
              <code
                key={backupCode}
                className="rounded-lg border border-line bg-canvas px-2 py-2 text-center font-mono text-xs text-ink"
              >
                {backupCode}
              </code>
            ))}
          </div>
          <button
            type="button"
            onClick={() => copy(backupCodes.join("\n"), "codes")}
            className={`mt-3 min-h-11 rounded-xl border border-line px-3 text-[15px] text-ink-muted hover:text-ink ${FOCUS_RING}`}
          >
            {copied === "codes" ? "已复制" : "复制全部恢复码"}
          </button>
        </div>

        <form onSubmit={verify} className="max-w-md space-y-3">
          <label className="block">
            <span className="text-[15px] text-ink">3. 输入 6 位验证码</span>
            <input
              value={code}
              onChange={(event) => setCode(event.target.value)}
              required
              autoComplete="one-time-code"
              inputMode="numeric"
              maxLength={6}
              className="mt-2 min-h-11 w-full rounded-xl border border-line bg-canvas px-3 font-mono text-lg tracking-[0.2em] text-ink focus:border-brand"
              placeholder="123456"
            />
          </label>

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
            {pending ? "验证中…" : "验证并启用"}
          </button>
        </form>
      </div>
    </section>
  );
}
