"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export function StarfallAuthorizeForm({
  state,
  codeChallenge,
  redirectUri,
}: {
  state: string;
  codeChallenge: string;
  redirectUri: string;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function approve() {
    setError("");
    setPending(true);
    try {
      const response = await fetch("/api/integrations/starfall/approve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ state, codeChallenge, redirectUri }),
      });
      const payload = (await response.json().catch(() => null)) as
        | { ok?: boolean; data?: { redirectUrl?: string }; error?: { message?: string } }
        | null;
      if (!response.ok || !payload?.data?.redirectUrl) {
        setError(payload?.error?.message ?? "授权失败，请重试");
        return;
      }
      window.location.assign(payload.data.redirectUrl);
    } catch {
      setError("网络错误，请重试");
    } finally {
      setPending(false);
    }
  }

  function cancel() {
    try {
      const origin = new URL(redirectUri).origin;
      window.location.assign(origin);
    } catch {
      router.push("/");
    }
  }

  return (
    <div className="mt-6">
      {error && (
        <p className="mb-3 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      )}
      <div className="flex flex-col gap-2 sm:flex-row">
        <button
          type="button"
          onClick={approve}
          disabled={pending}
          className="min-h-11 flex-1 rounded-xl bg-ink px-4 text-sm font-medium text-white transition hover:bg-ink/90 disabled:opacity-50"
        >
          {pending ? "授权中…" : "同意并继续"}
        </button>
        <button
          type="button"
          onClick={cancel}
          disabled={pending}
          className="min-h-11 rounded-xl border border-ink/15 px-4 text-sm text-ink-muted transition hover:text-ink"
        >
          取消
        </button>
      </div>
      <p className="mt-3 text-[11px] leading-5 text-ink-muted">
        你可以随时在星渡公会退出登录；退出不会影响游局账号。
      </p>
    </div>
  );
}
