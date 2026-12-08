"use client";

import { useState } from "react";
import { FOCUS_RING } from "@/components/focus-ring";

const STEPS = [
  {
    title: "先看今日日报",
    body: "每天酒馆会更新头条、传闻和队伍状态。日报是所有人共享的信息，也是讨论的起点。",
  },
  {
    title: "选择私人行动",
    body: "调查东区、找美禄/水织/希耶儿、休息、打工或分享情报。提交前，其他玩家看不到你的具体行动。",
  },
  {
    title: "投出团队决定",
    body: "每次行动同时选择“前往东区”或“留在酒馆”。全员提交后统一结算，进入下一天。",
  },
  {
    title: "第 5 天揭晓",
    body: "团队是否揭开真相，以及每个人的秘密目标是否完成，都会在最后一天公开。",
  },
] as const;

export function TavernIntro({ onDone }: { onDone: () => void }) {
  const [step, setStep] = useState(0);
  const current = STEPS[step]!;
  const last = step === STEPS.length - 1;

  return (
    <div
      className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-black/70 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="tavern-intro-title"
    >
      <section className="w-full max-w-md rounded-2xl border border-line bg-surface p-6 shadow-2xl">
        <div className="flex items-center justify-between gap-3">
          <p className="text-xs tracking-[0.25em] text-brand">HINOTI TAVERN · 5 日</p>
          <span className="rounded-full border border-line px-2.5 py-1 text-[11px] text-ink-muted">
            {step + 1} / {STEPS.length}
          </span>
        </div>
        <h2
          id="tavern-intro-title"
          className="mt-5 font-display text-2xl font-semibold text-ink"
        >
          {current.title}
        </h2>
        <p className="mt-3 text-[15px] leading-7 text-ink">{current.body}</p>
        <div className="mt-6 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onDone}
            className={`min-h-11 rounded-full px-4 text-[15px] text-ink-muted hover:text-ink ${FOCUS_RING}`}
          >
            跳过
          </button>
          <button
            type="button"
            autoFocus
            onClick={() => (last ? onDone() : setStep((value) => value + 1))}
            className={`min-h-11 rounded-full bg-brand px-5 text-[15px] font-medium text-surface hover:bg-brand/85 ${FOCUS_RING}`}
          >
            {last ? "进入酒馆" : "下一步"}
          </button>
        </div>
      </section>
    </div>
  );
}
