"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { FOCUS_RING } from "@/components/focus-ring";

const TYPES = [
  { value: "BUG", label: "Bug / 故障" },
  { value: "IDEA", label: "玩法建议" },
  { value: "OTHER", label: "其他" },
] as const;

type FeedbackType = (typeof TYPES)[number]["value"];

interface ApiEnvelope {
  ok: boolean;
  error?: { message?: string; code?: string };
}

export function FeedbackForm({
  gameType,
  gameId,
  roomCode,
  pagePath,
  returnHref,
  isAnonymous,
}: {
  gameType: string;
  gameId: string;
  roomCode: string;
  pagePath: string;
  returnHref: string;
  isAnonymous: boolean;
}) {
  const router = useRouter();
  const [type, setType] = useState<FeedbackType>("BUG");
  const [body, setBody] = useState("");
  // 同一次提交（含网络失败后的重试）复用同一个幂等键。
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const [pending, setPending] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState("");

  const contextLabel = gameId
    ? `已关联对局 ${gameId.slice(0, 10)}${gameId.length > 10 ? "…" : ""}${
        roomCode ? ` · 房间 ${roomCode}` : ""
      }`
    : gameType
      ? `已关联游戏类型：${gameType}`
      : roomCode
        ? `已关联房间：${roomCode}`
        : "未关联具体对局；也可以直接描述问题。";

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (pending) return;
    setError("");
    setPending(true);
    try {
      const response = await fetch("/api/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          requestId,
          type,
          body,
          ...(gameType ? { gameType } : {}),
          ...(gameId ? { gameId } : {}),
          ...(roomCode ? { roomCode } : {}),
          pagePath: pagePath || window.location.pathname,
        }),
      });
      const payload = (await response.json().catch(() => null)) as
        | ApiEnvelope
        | null;
      if (response.status === 401) {
        router.push("/enter");
        return;
      }
      if (!response.ok) {
        setError(payload?.error?.message ?? "提交失败，请稍后再试");
        return;
      }
      setSubmitted(true);
      setBody("");
      setRequestId(crypto.randomUUID());
    } catch {
      setError("网络异常，请稍后再试。");
    } finally {
      setPending(false);
    }
  }

  if (submitted) {
    return (
      <section
        role="status"
        aria-live="polite"
        className="rounded-2xl border border-success/40 bg-success/10 p-6"
      >
        <h2 className="text-2xl font-medium text-ink">反馈已提交</h2>
        <p className="mt-2 text-[15px] leading-6 text-ink-muted">
          谢谢。反馈会带上当前对局上下文，方便我们定位问题；不会自动收集聊天内容或私有线索。
        </p>
        <div className="mt-5 flex flex-wrap gap-2">
          <Link
            href={returnHref}
            className={`min-h-11 rounded-full border border-brand/40 bg-brand/10 px-5 text-[15px] leading-[44px] text-brand ${FOCUS_RING}`}
          >
            返回
          </Link>
          <button
            type="button"
            onClick={() => setSubmitted(false)}
            className={`min-h-11 rounded-full border border-line px-5 text-[15px] text-ink-muted ${FOCUS_RING}`}
          >
            再写一条
          </button>
        </div>
      </section>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-5">
      <section className="rounded-2xl border border-line bg-surface p-5 sm:p-6">
        <label className="block text-[15px] font-medium text-ink" htmlFor="feedback-type">
          反馈类型
        </label>
        <select
          id="feedback-type"
          value={type}
          onChange={(event) => {
            setType(event.target.value as FeedbackType);
            setRequestId(crypto.randomUUID());
          }}
          disabled={pending}
          className={`mt-2 min-h-11 w-full rounded-xl border border-line bg-surface-raised px-3 text-[15px] text-ink ${FOCUS_RING}`}
        >
          {TYPES.map((item) => (
            <option key={item.value} value={item.value}>
              {item.label}
            </option>
          ))}
        </select>

        <label
          className="mt-4 block text-[15px] font-medium text-ink"
          htmlFor="feedback-body"
        >
          具体描述
        </label>
        <textarea
          id="feedback-body"
          value={body}
          onChange={(event) => {
            setBody(event.target.value);
            setRequestId(crypto.randomUUID());
          }}
          minLength={10}
          maxLength={1000}
          rows={7}
          required
          disabled={pending}
          placeholder="发生了什么？你做了什么操作？期望是什么？如果是玩法建议，也请说说哪一局、哪个环节让你觉得不好玩。"
          className={`mt-2 min-h-44 w-full resize-y rounded-xl border border-line bg-surface-raised px-3 py-3 text-[15px] leading-6 text-ink placeholder:text-ink-muted ${FOCUS_RING}`}
        />
        <div className="mt-1 flex items-center justify-between gap-2 text-xs text-ink-muted">
          <span>10–1000 字；不要填写密码或他人隐私。</span>
          <span>{body.length}/1000</span>
        </div>
      </section>

      <section className="rounded-2xl border border-line bg-surface p-5 text-[13px] leading-6 text-ink-muted sm:p-6">
        <p>{contextLabel}</p>
        <p className="mt-1">
          提交者：{isAnonymous ? "游客" : "注册玩家"}。系统会记录账号 ID、游戏类型、对局 ID
          和提交时间；不会记录聊天正文、私有线索或完整对局状态。
        </p>
      </section>

      {error ? (
        <p
          role="alert"
          aria-atomic="true"
          className="rounded-xl border border-danger/30 bg-danger/5 px-4 py-3 text-[15px] text-danger"
        >
          {error}
        </p>
      ) : null}

      <div className="flex flex-wrap gap-2">
        <button
          type="submit"
          disabled={pending || body.trim().length < 10}
          className={`min-h-11 rounded-full bg-brand px-6 text-[15px] font-medium text-canvas disabled:cursor-not-allowed disabled:opacity-50 ${FOCUS_RING}`}
        >
          {pending ? "提交中…" : "提交反馈"}
        </button>
        <Link
          href={returnHref}
          className={`min-h-11 rounded-full border border-line px-5 text-[15px] leading-[44px] text-ink-muted ${FOCUS_RING}`}
        >
          取消
        </Link>
      </div>
    </form>
  );
}
