"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { FOCUS_RING } from "@/components/focus-ring";
import {
  fetchWrite,
  WriteTimeoutError,
} from "@/components/rooms/write-request";

interface ApiEnvelope {
  error?: { message?: string };
  message?: string;
}

async function readError(response: Response): Promise<string> {
  const payload = (await response.json().catch(() => null)) as ApiEnvelope | null;
  return payload?.error?.message ?? payload?.message ?? "操作失败，请重试";
}

export function GameForfeitButton({
  gameId,
  roomCode,
  finished,
  cooperative = false,
  playerCount,
  practice = false,
}: {
  gameId: string;
  roomCode: string | null;
  finished: boolean;
  cooperative?: boolean;
  playerCount: number;
  practice?: boolean;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  if (finished) return null;

  const label = practice
    ? "结束练习"
    : cooperative
      ? "放弃本局"
      : playerCount > 2
        ? "退出并取消本局"
        : "认输并退出";
  const message = practice
    ? "结束后本局立即取消，结果会保留在历史记录中。确定？"
    : cooperative
      ? "放弃后本局立即取消，结果会保留在历史记录中。确定？"
      : playerCount > 2
        ? "退出后本局将立即取消，所有玩家结束。确定？"
        : "认输后本局立即结束，对手获胜。确定？";

  async function forfeit() {
    if (!window.confirm(message)) return;

    setPending(true);
    setError("");
    try {
      const response = await fetchWrite(
        `/api/games/${encodeURIComponent(gameId)}/forfeit`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: "{}",
        },
      );
      if (!response.ok) {
        setError(await readError(response));
        return;
      }
      router.push(roomCode ? `/rooms/${encodeURIComponent(roomCode)}` : "/rooms");
      router.refresh();
    } catch (cause) {
      setError(
        cause instanceof WriteTimeoutError
          ? "请求结果未知，请刷新确认。"
          : "网络异常，请稍后重试。",
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <button
        type="button"
        onClick={() => void forfeit()}
        disabled={pending}
        className={`min-h-11 rounded-full border border-danger/40 px-4 text-[15px] text-danger hover:bg-danger/10 disabled:opacity-60 ${FOCUS_RING}`}
      >
        {pending ? "结束中…" : label}
      </button>
      {error ? (
        <p className="max-w-56 text-right text-[12px] text-danger">{error}</p>
      ) : null}
    </div>
  );
}
