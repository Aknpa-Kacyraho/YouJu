"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { FOCUS_RING } from "@/components/focus-ring";

type Rating = "GOOD" | "OK" | "BAD";

const OPTIONS: Array<{ value: Rating; label: string }> = [
  { value: "GOOD", label: "好玩，愿意再来一局" },
  { value: "OK", label: "一般，没什么特别感觉" },
  { value: "BAD", label: "不好玩，不太想继续" },
];

interface ApiEnvelope {
  error?: { message?: string };
  message?: string;
}

async function readError(response: Response): Promise<string> {
  const payload = (await response.json().catch(() => null)) as ApiEnvelope | null;
  if (response.status === 429) return "今天已经评价过这局，或提交过于频繁。";
  return payload?.error?.message ?? payload?.message ?? "提交失败，请稍后重试。";
}

export function GameFunFeedback({
  gameId,
  gameType,
  roomCode,
  selfSeat,
  finished,
  cancelled = false,
  practice = false,
}: {
  gameId: string;
  gameType: string;
  roomCode: string | null;
  selfSeat: number;
  finished: boolean;
  cancelled?: boolean;
  practice?: boolean;
}) {
  const router = useRouter();
  const [rating, setRating] = useState<Rating | null>(null);
  const [pending, setPending] = useState<Rating | null>(null);
  const [error, setError] = useState("");

  if (!finished || cancelled || practice) return null;

  const query = new URLSearchParams({ gameType, gameId });
  if (roomCode) query.set("roomCode", roomCode);
  const feedbackHref = `/feedback?${query.toString()}&pagePath=${encodeURIComponent(`/games/${gameId}`)}`;

  async function submit(value: Rating) {
    if (pending || rating) return;
    setPending(value);
    setError("");
    try {
      const response = await fetch("/api/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          requestId: `fun:${gameId}:s${selfSeat}`,
          type: "FUN",
          body: value,
          gameType,
          gameId,
          ...(roomCode ? { roomCode } : {}),
          pagePath: `/games/${gameId}`,
        }),
      });
      if (response.status === 401) {
        router.push("/enter");
        return;
      }
      if (!response.ok) {
        setError(await readError(response));
        return;
      }
      setRating(value);
    } catch {
      setError("网络异常，请稍后重试。");
    } finally {
      setPending(null);
    }
  }

  return (
    <section className="rounded-2xl border border-brand/25 bg-brand/5 p-4">
      <h2 className="text-xl font-medium text-ink">这局玩起来怎么样？</h2>
      <p className="mt-1 text-[13px] leading-5 text-ink-muted">
        一句话就够，帮助判断这个方向是否值得继续。不会影响结算。
      </p>

      {rating ? (
        <p className="mt-3 text-[15px] text-brand" role="status">
          已记录，谢谢。你的评价会影响下一步是否继续做 2 人《落槌》。
        </p>
      ) : (
        <div className="mt-3 flex flex-wrap gap-2">
          {OPTIONS.map((option) => (
            <button
              key={option.value}
              type="button"
              disabled={pending !== null}
              aria-pressed={rating === option.value}
              onClick={() => void submit(option.value)}
              className={`min-h-11 rounded-full border px-4 text-[14px] disabled:opacity-60 ${
                pending === option.value
                  ? "border-brand bg-brand/15 text-brand"
                  : "border-line text-ink-muted hover:border-brand/40 hover:text-brand"
              } ${FOCUS_RING}`}
            >
              {pending === option.value ? "提交中…" : option.label}
            </button>
          ))}
        </div>
      )}

      {error ? (
        <p className="mt-2 text-[13px] text-danger" role="alert">
          {error}
        </p>
      ) : null}

      <Link
        href={feedbackHref}
        className={`mt-3 inline-flex min-h-11 items-center text-[13px] text-ink-muted hover:text-brand ${FOCUS_RING}`}
      >
        想补充一句？
      </Link>
    </section>
  );
}
