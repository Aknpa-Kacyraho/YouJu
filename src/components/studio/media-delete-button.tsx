"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export function MediaDeleteButton({
  id,
  inUse,
}: {
  id: string;
  inUse: boolean;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function remove() {
    if (inUse) return;
    if (!window.confirm("确认删除这张图片？此操作不可恢复。")) return;
    setPending(true);
    setError("");
    try {
      const response = await fetch(`/studio/api/media/${id}`, {
        method: "DELETE",
      });
      const payload = (await response.json().catch(() => null)) as
        | {
            error?: {
              message?: string;
              details?: { references?: string[] };
            };
          }
        | null;
      if (!response.ok) {
        const refs = payload?.error?.details?.references;
        setError(
          refs && refs.length > 0
            ? `${payload?.error?.message ?? "无法删除"}：${refs.join("；")}`
            : (payload?.error?.message ?? "删除失败，请重试"),
        );
        return;
      }
      router.refresh();
    } catch {
      setError("网络异常，请稍后重试");
    } finally {
      setPending(false);
    }
  }

  return (
    <div>
      <button
        type="button"
        onClick={remove}
        disabled={pending || inUse}
        title={inUse ? "正在被内容使用，不能删除" : undefined}
        className="min-h-11 rounded-full border border-danger/40 px-4 text-sm text-danger disabled:opacity-40"
      >
        {inUse ? "使用中" : pending ? "删除中…" : "删除"}
      </button>
      {error ? (
        <p role="alert" className="mt-2 max-w-xs text-xs leading-5 text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}
