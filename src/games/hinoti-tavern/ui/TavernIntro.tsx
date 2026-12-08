"use client";

import { useState } from "react";
import { FOCUS_RING } from "@/components/focus-ring";

const STEPS = [
  {
    eyebrow: "第一夜 · 推门",
    title: "日之地酒馆，今晚也亮着灯",
    body: "学园都市的夜风里带着一点魔力味。你推开门，苍星美禄从公告板前抬起头，像是已经等了很久。",
    image: "/games/hinoti-tavern/portraits/mira.webp",
    position: "center 20%",
  },
  {
    eyebrow: "你是 · 新注册探索者",
    title: "五天，一台 DiveGear，三个人",
    body: "东区旧校舍出现异常魔力。你可以在酒馆里接近美禄、水织和希耶儿，也可以先查清真相。五天之后，你会知道自己更在意哪一边。",
    image: "/games/hinoti-tavern/portraits/sorcier.webp",
    position: "center 18%",
  },
  {
    eyebrow: "每天 · 一次选择",
    title: "今晚，和谁坐一会儿",
    body: "读日报，选一个私人行动，再投出团队决定。找角色互动会进入一段只属于你们的场景；你的回应会改变关系，也会被她们记住。",
    image: "/games/hinoti-tavern/portraits/mizuori.webp",
    position: "center 20%",
  },
  {
    eyebrow: "第五夜 · 散场之前",
    title: "酒馆会记住你们的选择",
    body: "团队是否揭开真相，每个人的秘密目标是否完成，以及你和谁留下了未说完的话，都会在最后一夜揭晓。",
    image: "/games/hinoti-tavern/portraits/shiel.webp",
    position: "center 22%",
  },
] as const;

export function TavernIntro({ onDone }: { onDone: () => void }) {
  const [step, setStep] = useState(0);
  const current = STEPS[step]!;
  const last = step === STEPS.length - 1;

  return (
    <div
      className="fixed inset-0 z-50 overflow-y-auto bg-black/80 p-3 backdrop-blur-sm sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="tavern-intro-title"
    >
      <div className="mx-auto flex min-h-full max-w-3xl items-center">
        <section className="grid w-full overflow-hidden rounded-3xl border border-line bg-surface shadow-2xl md:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
          <div className="relative h-48 md:h-auto md:min-h-[380px]">
            <img
              src={current.image}
              alt=""
              decoding="async"
              className="absolute inset-0 h-full w-full object-cover"
              style={{ objectPosition: current.position }}
            />
            <div
              className="absolute inset-0"
              style={{
                background:
                  "linear-gradient(180deg, rgba(7,11,18,0.04) 0%, rgba(7,11,18,0.12) 55%, rgba(7,11,18,0.88) 100%)",
              }}
            />
            <p className="absolute bottom-4 left-5 text-[11px] tracking-[0.22em] text-white/70">
              日之地酒馆 · 5 日
            </p>
          </div>
          <div className="flex flex-col p-5 sm:p-7">
            <div className="flex items-center justify-between gap-3">
              <p className="text-[11px] tracking-[0.22em] text-brand">
                {current.eyebrow}
              </p>
              <span className="text-[11px] text-ink-muted">
                {step + 1} / {STEPS.length}
              </span>
            </div>
            <h2
              id="tavern-intro-title"
              className="mt-4 font-display text-2xl font-semibold leading-snug text-ink"
            >
              {current.title}
            </h2>
            <p className="mt-3 text-[15px] leading-7 text-ink-muted">
              {current.body}
            </p>
            <div className="mt-6 flex gap-1.5" aria-hidden="true">
              {STEPS.map((_, index) => (
                <span
                  key={index}
                  className={`h-1 flex-1 rounded-full ${index <= step ? "bg-brand" : "bg-line"}`}
                />
              ))}
            </div>
            <div className="mt-5 flex items-center justify-between gap-3">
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
          </div>
        </section>
      </div>
    </div>
  );
}
