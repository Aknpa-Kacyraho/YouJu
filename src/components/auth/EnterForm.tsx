"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";

type Mode = "guest" | "login";

export function EnterForm() {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>("guest");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function readError(response: Response): Promise<string> {
    const payload = (await response.json().catch(() => null)) as
      | { error?: { message?: string }; message?: string }
      | null;
    return payload?.error?.message ?? payload?.message ?? "操作失败，请重试";
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError("");
    setPending(true);

    try {
      const endpoint =
        mode === "guest" ? "/api/auth/guest" : "/api/auth/sign-in/email";
      const body =
        mode === "guest"
          ? { name }
          : { email, password };

      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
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
      <div className="grid grid-cols-2 gap-2 rounded-xl border border-line bg-surface-raised p-1">
        <button
          type="button"
          onClick={() => setMode("guest")}
          className={`min-h-10 rounded-lg text-sm transition-colors ${
            mode === "guest" ? "bg-brand/15 text-brand" : "text-ink-muted"
          }`}
        >
          游客进入
        </button>
        <button
          type="button"
          onClick={() => setMode("login")}
          className={`min-h-10 rounded-lg text-sm transition-colors ${
            mode === "login" ? "bg-brand/15 text-brand" : "text-ink-muted"
          }`}
        >
          邮箱登录
        </button>
      </div>

      <form onSubmit={submit} className="mt-6 space-y-4">
        {mode === "guest" ? (
          <label className="block">
            <span className="text-sm text-ink-muted">昵称</span>
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              minLength={2}
              maxLength={16}
              required
              autoComplete="nickname"
              className="mt-2 min-h-11 w-full rounded-xl border border-line bg-canvas px-3 text-ink outline-none focus:border-brand"
              placeholder="例如：夜航员"
            />
          </label>
        ) : (
          <>
            <label className="block">
              <span className="text-sm text-ink-muted">邮箱</span>
              <input
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                type="email"
                required
                autoComplete="email"
                className="mt-2 min-h-11 w-full rounded-xl border border-line bg-canvas px-3 text-ink outline-none focus:border-brand"
                placeholder="you@example.com"
              />
            </label>
            <label className="block">
              <span className="text-sm text-ink-muted">密码</span>
              <input
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                type="password"
                minLength={10}
                maxLength={128}
                required
                autoComplete="current-password"
                className="mt-2 min-h-11 w-full rounded-xl border border-line bg-canvas px-3 text-ink outline-none focus:border-brand"
                placeholder="至少 10 位"
              />
            </label>
          </>
        )}

        {error ? (
          <p className="rounded-xl border border-danger/30 bg-danger/10 px-3 py-2 text-sm text-danger">
            {error}
          </p>
        ) : null}

        <button
          type="submit"
          disabled={pending}
          className="min-h-11 w-full rounded-xl bg-brand px-4 text-sm font-medium text-canvas transition-opacity disabled:opacity-60"
        >
          {pending ? "处理中…" : mode === "guest" ? "以游客身份进入" : "登录"}
        </button>
      </form>

      <p className="mt-5 text-center text-sm text-ink-muted">
        已有邀请码？{" "}
        <Link href="/register" className="text-brand hover:underline">
          注册账号
        </Link>
      </p>
    </div>
  );
}
