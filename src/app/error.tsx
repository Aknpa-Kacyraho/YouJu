"use client";

import { useEffect } from "react";
import Link from "next/link";

// 中性焦点环：显式覆盖全局品牌金焦点，不依赖个人站/游局 layout。
const FOCUS_RING =
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[3px] focus-visible:outline-ink";

export default function RootError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  useEffect(() => {
    // 根级错误可能来自任一产品；标题保持中性。
    document.title = "出错了";
    // 只记录错误标识，不打印可能包含敏感信息的 message。
    console.error("app_error", error.digest ?? "unknown");
  }, [error]);

  return (
    <main className="grid min-h-screen place-items-center bg-canvas px-6 py-12 text-ink">
      <div className="w-full max-w-md text-center">
        <p className="text-xs tracking-[0.3em] text-ink-muted">ERROR</p>
        <h1 className="mt-4 text-2xl font-medium text-ink sm:text-3xl">
          页面暂时无法显示。
        </h1>
        <p className="mt-3 text-sm leading-6 text-ink-muted">
          可以重试；如果仍然出现，请稍后再来。
        </p>
        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={retry}
            className={`inline-flex min-h-11 min-w-11 items-center justify-center rounded-full border border-line bg-surface-raised px-5 text-sm text-ink transition-colors hover:bg-surface ${FOCUS_RING}`}
          >
            重试
          </button>
          <Link
            href="/"
            className={`inline-flex min-h-11 min-w-11 items-center justify-center rounded-full border border-line px-5 text-sm text-ink-muted transition-colors hover:text-ink ${FOCUS_RING}`}
          >
            回到首页
          </Link>
        </div>
      </div>
    </main>
  );
}
