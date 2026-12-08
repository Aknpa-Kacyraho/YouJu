"use client";

import Link from "next/link";
import { GameFunFeedback } from "@/games/shared/GameFunFeedback";
import { FOCUS_RING } from "@/components/focus-ring";
import type { TavernView } from "../rules/types";

const ENDING_TITLES: Record<string, string> = {
  "truth-all": "真相与每个人",
  "truth-partial": "真相，但有人空手而归",
  "mist-team": "共同守住的秘密",
  "mist-broken": "散场后的迷雾",
};

const CHARACTERS = [
  {
    key: "mira",
    name: "苍星美禄",
    role: "学生会长",
    image: "/games/hinoti-tavern/portraits/mira.webp",
  },
  {
    key: "mizuori",
    name: "照上水织",
    role: "S 级探索者",
    image: "/games/hinoti-tavern/portraits/mizuori.webp",
  },
  {
    key: "shiel",
    name: "希耶儿",
    role: "DemonsGear 2 号",
    image: "/games/hinoti-tavern/portraits/shiel.webp",
  },
] as const;

function dots(value: number) {
  return (
    <span className="inline-flex gap-1" aria-label={`关系 ${value} / 5`}>
      {Array.from({ length: 5 }, (_, index) => (
        <span
          key={index}
          className={`size-1.5 rounded-full ${index < value ? "bg-brand" : "bg-line"}`}
        />
      ))}
    </span>
  );
}

export function TavernEnding({
  gameId,
  roomCode,
  selfSeat,
  cancelled,
  reason,
  view,
  playerNames,
}: {
  gameId: string;
  roomCode: string | null;
  selfSeat: number;
  cancelled: boolean;
  reason?: string;
  view: TavernView;
  playerNames: Map<number, string>;
}) {
  const outcome = view.outcome;
  const title = cancelled
    ? "本局已取消"
    : outcome
      ? (ENDING_TITLES[outcome.ending] ?? "对局结束")
      : "对局结束";
  const relationshipEntries = CHARACTERS.map((character) => ({
    ...character,
    value: view.you.relationships[character.key],
  })).sort((left, right) => right.value - left.value);
  const closest = relationshipEntries[0]!;

  return (
    <main className="relative mx-auto flex min-h-screen w-full max-w-5xl flex-col gap-5 px-4 py-5 sm:px-8">
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 -z-10"
        style={{
          background:
            "radial-gradient(900px 500px at 18% 0%, rgba(201,164,106,0.16), transparent 60%), radial-gradient(800px 500px at 90% 8%, rgba(80,120,180,0.14), transparent 55%), linear-gradient(180deg, #0d1526 0%, #0a101c 55%, #070b12 100%)",
        }}
      />

      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-4">
        <Link
          href={roomCode ? `/rooms/${roomCode}` : "/rooms"}
          className={`inline-flex min-h-11 items-center text-sm text-ink-muted hover:text-brand ${FOCUS_RING}`}
        >
          ← 返回房间
        </Link>
        <p className="text-[11px] tracking-[0.25em] text-brand">HINOTI TAVERN · 终幕</p>
      </header>

      <section className="rounded-3xl border border-brand/30 bg-surface/80 p-5 shadow-2xl sm:p-7">
        <p className="text-[11px] tracking-[0.24em] text-brand">第五夜 · 散场之前</p>
        <h1 className="mt-2 font-display text-3xl font-semibold text-ink sm:text-4xl">
          {title}
        </h1>
        <p className="mt-3 max-w-2xl text-[15px] leading-7 text-ink-muted">
          {cancelled ? reason : outcome?.reason}
        </p>

        <div className="mt-6 grid gap-3 sm:grid-cols-3">
          {relationshipEntries.map((character) => (
            <article
              key={character.key}
              className={`overflow-hidden rounded-2xl border bg-surface-raised ${
                character.key === closest.key && closest.value > 0
                  ? "border-brand/60"
                  : "border-line"
              }`}
            >
              <div className="relative h-48">
                <img
                  src={character.image}
                  alt={character.name}
                  decoding="async"
                  className="h-full w-full object-cover object-[center_16%]"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-surface via-transparent to-transparent" />
                {character.key === closest.key && closest.value > 0 ? (
                  <span className="absolute left-3 top-3 rounded-full border border-brand/50 bg-black/35 px-2.5 py-1 text-[10px] text-brand backdrop-blur">
                    这一局，你离她最近
                  </span>
                ) : null}
              </div>
              <div className="p-3">
                <p className="text-[15px] font-medium text-ink">{character.name}</p>
                <p className="mt-0.5 text-[11px] text-ink-muted">{character.role}</p>
                <p className="mt-2 flex items-center gap-2 text-[11px] text-brand">
                  关系 {dots(character.value)}
                </p>
              </div>
            </article>
          ))}
        </div>

        <div className="mt-6 grid gap-5 md:grid-cols-2">
          <div>
            <p className="text-[11px] tracking-[0.18em] text-ink-muted">团队后日谈</p>
            <div className="mt-2 space-y-1 text-[15px] leading-7 text-ink">
              {outcome?.epilogue.map((line, index) => (
                <p key={`${index}-${line}`}>{line}</p>
              ))}
            </div>
          </div>
          <div className="rounded-2xl border border-brand/25 bg-brand/5 p-4">
            <p className="text-[11px] tracking-[0.18em] text-brand">你的后日谈</p>
            <div className="mt-2 space-y-1 text-[14px] leading-6 text-ink">
              {view.you.personalEpilogue.map((line, index) => (
                <p key={`${index}-${line}`}>{line}</p>
              ))}
            </div>
          </div>
        </div>

        <div className="mt-5 grid gap-1 text-[14px] text-ink-muted sm:grid-cols-2">
          {outcome?.goals.map((entry) => (
            <p key={entry.seat}>
              {playerNames.get(entry.seat) ?? `座位 ${entry.seat + 1}`}：
              {entry.done ? "秘密目标完成" : "秘密目标未完成"}
            </p>
          ))}
        </div>

        <p className="mt-4 text-[13px] text-ink-muted">
          最终线索 {view.resources.clues} · 资金 ¥
          {view.resources.funds.toLocaleString("ja-JP")} · 体力 {view.resources.stamina} ·
          情报 {view.resources.intel}
        </p>

        <div className="mt-5 flex flex-wrap gap-3">
          <Link
            href={roomCode ? `/rooms/${roomCode}` : "/rooms"}
            className="inline-flex min-h-11 items-center rounded-full bg-brand px-5 text-[15px] font-medium text-surface hover:bg-brand/85"
          >
            {roomCode ? "返回房间，再来一局" : "返回大厅"}
          </Link>
          <Link
            href="/me"
            className="inline-flex min-h-11 items-center rounded-full border border-line px-5 text-[15px] text-ink-muted hover:text-brand"
          >
            我的对局
          </Link>
        </div>

        <div className="mt-5 border-t border-line/60 pt-4">
          <GameFunFeedback
            gameId={gameId}
            gameType="hinoti-tavern"
            roomCode={roomCode}
            selfSeat={selfSeat}
            finished
            cancelled={cancelled}
          />
        </div>
      </section>
    </main>
  );
}
