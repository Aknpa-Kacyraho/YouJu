"use client";

import { useEffect } from "react";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // P0 只记录错误标识，不打印可能包含敏感数据的 message。
    console.error("app_error", error.digest ?? "unknown");
  }, [error]);

  return (
    <main className="grid min-h-screen place-items-center px-6">
      <div className="max-w-md text-center">
        <p className="text-sm tracking-[0.3em] text-danger">ERROR</p>
        <h1 className="mt-4 font-display text-3xl text-ink">出现了一点问题</h1>
        <p className="mt-3 text-sm leading-6 text-ink-muted">
          操作没有完成。可以重试；如果持续出现，请联系管理员。
        </p>
        <button
          type="button"
          onClick={reset}
          className="mt-8 inline-flex min-h-11 rounded-full border border-brand/30 bg-brand/10 px-5 py-2.5 text-sm text-brand transition-colors hover:bg-brand/15"
        >
          重试
        </button>
      </div>
    </main>
  );
}
