"use client";

import { useEffect, type CSSProperties } from "react";
import Link from "next/link";
import { siteConfig } from "@/content/site";

// 一次性错误态布局与 44px 触控；不改 hub.css，避免影响个人站 v1 共用样式。
const actionStyle: CSSProperties = {
  minHeight: 44,
  minWidth: 44,
};

const actionsStyle: CSSProperties = {
  display: "flex",
  flexWrap: "wrap",
  justifyContent: "center",
  gap: 24,
  marginTop: 10,
};

const retryStyle: CSSProperties = {
  ...actionStyle,
  border: 0,
  background: "none",
  padding: 0,
  fontFamily: "inherit",
  cursor: "pointer",
};

export default function SiteError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  useEffect(() => {
    // 根级 metadata 可能回退到游局标题；错误页在个人站 layout 内，显式校正。
    document.title = siteConfig.title;
    // 只记录错误标识，不打印可能包含敏感信息的 message。
    console.error("site_error", error.digest ?? "unknown");
  }, [error]);

  return (
    <div className="hub-page hub-not-found">
      <p className="hub-status">ERROR</p>
      <h1>这里暂时出了点问题。</h1>
      <p>页面没有完成。可以重试；如果仍然出现，稍后再来。</p>
      <div style={actionsStyle}>
        <button
          type="button"
          onClick={retry}
          className="hub-text-link hub-text-link--strong"
          style={retryStyle}
        >
          重试
        </button>
        <Link className="hub-text-link" href="/" style={actionStyle}>
          回到首页
        </Link>
      </div>
    </div>
  );
}
