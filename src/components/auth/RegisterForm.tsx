"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { FOCUS_RING } from "@/components/focus-ring";
import { siteConfig } from "@/content/site";

export function RegisterForm() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [inviteCode, setInviteCode] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function readError(response: Response): Promise<string> {
    const payload = (await response.json().catch(() => null)) as
      | { error?: { message?: string }; message?: string }
      | null;
    return payload?.error?.message ?? payload?.message ?? "注册失败，请检查信息";
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError("");
    setPending(true);

    try {
      const response = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, email, password, inviteCode }),
      });

      if (!response.ok) {
        setError(await readError(response));
        return;
      }

      router.push("/rooms");
      router.refresh();
    } catch {
      setError("网络异常，请稍后重试");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="w-full rounded-2xl border border-line bg-surface p-6 sm:p-8">
      <form onSubmit={submit} className="space-y-4">
        <label className="block">
          <span className="text-[15px] text-ink-muted">昵称</span>
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            minLength={2}
            maxLength={16}
            required
            className="mt-2 min-h-11 w-full rounded-xl border border-line bg-canvas px-3 text-ink focus:border-brand"
            placeholder="例如：夜航员"
          />
        </label>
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
            autoComplete="new-password"
            className="mt-2 min-h-11 w-full rounded-xl border border-line bg-canvas px-3 text-ink focus:border-brand"
            placeholder="至少 10 位"
          />
        </label>
        <label className="block">
          <span className="text-[15px] text-ink-muted">邀请码</span>
          <input
            value={inviteCode}
            onChange={(event) => setInviteCode(event.target.value)}
            required
            maxLength={32}
            className="mt-2 min-h-11 w-full rounded-xl border border-line bg-canvas px-3 font-mono uppercase tracking-wider text-ink focus:border-brand"
            placeholder="XXXX-XXXX"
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
          {pending ? "注册中…" : "注册并进入"}
        </button>
      </form>

      <label className="mt-4 flex items-start gap-2 text-left text-xs leading-5 text-ink-muted">
        <input
          type="checkbox"
          required
          className="mt-1 size-4 shrink-0 accent-brand"
        />
        <span>
          我已满 14 周岁，并已阅读同意{" "}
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
        </span>
      </label>

      <p className="mt-3 text-center text-[15px] text-ink-muted">
        已有账号？{" "}
        <Link href="/enter" className="text-brand hover:underline">
          返回登录
        </Link>
      </p>
    </div>
  );
}
