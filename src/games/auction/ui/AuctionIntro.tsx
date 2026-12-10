"use client";

import { useState } from "react";
import { FOCUS_RING } from "@/components/focus-ring";

const STEPS = [
  {
    title: "每轮一件怪奇藏品",
    body: "异闻拍卖行只收来路说不清的藏品。你会看到它的图、来历和估值区间；实际价值藏在区间里，落槌后才公开。",
    hint: "每轮还会给你一条私有情报，只对你可见。",
  },
  {
    title: "双方同时暗标",
    body: "输入 0 到当前现金之间的整数。提交前看不到对方出价，提交后也不能改。",
    hint: "情报用来修正估值；不要只看区间中点。",
  },
  {
    title: "价高者得",
    body: "出价最高且唯一的人得标，成交价从现金扣除；平局则流拍，这件藏品谁都拿不到。",
    hint: "出价 0 也是合法选择。",
  },
  {
    title: "5 轮后算总账",
    body: "现金 + 藏品实际价值 + 合约奖励 = 净资产，最高者获胜。",
    hint: "前期花太猛，后面可能只能看着别人出价。",
  },
] as const;

export function AuctionIntro({ onDone }: { onDone: () => void }) {
  const [step, setStep] = useState(0);
  const current = STEPS[step]!;
  const last = step === STEPS.length - 1;

  return (
    <div
      className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-black/70 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auction-intro-title"
    >
      <section className="w-full max-w-md rounded-2xl border border-line bg-surface p-6 shadow-2xl">
        <div className="flex items-center justify-between gap-3">
          <p className="text-xs tracking-[0.25em] text-brand">AUCTION · 60 秒上手</p>
          <span className="rounded-full border border-line px-2.5 py-1 text-[11px] text-ink-muted">
            {step + 1} / {STEPS.length}
          </span>
        </div>

        <h2
          id="auction-intro-title"
          className="mt-5 font-display text-2xl font-semibold text-ink"
        >
          {current.title}
        </h2>
        <p className="mt-3 text-[15px] leading-7 text-ink">{current.body}</p>
        <p className="mt-3 rounded-xl border border-line bg-surface-raised px-3 py-2 text-[13px] leading-6 text-ink-muted">
          {current.hint}
        </p>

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
            className={`min-h-11 rounded-full bg-brand px-5 text-[15px] font-medium text-surface transition-colors hover:bg-brand/85 ${FOCUS_RING}`}
          >
            {last ? "开始出价" : "下一步"}
          </button>
        </div>
      </section>
    </div>
  );
}
