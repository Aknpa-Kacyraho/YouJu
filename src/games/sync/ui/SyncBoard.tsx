"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { Direction, SyncView } from "../rules/types";
import { FOCUS_RING } from "@/components/focus-ring";
import { GameForfeitButton } from "@/games/shared/GameForfeitButton";

interface GameDto {
  gameId: string;
  gameName: string;
  roomCode: string | null;
  revision: number;
  phase: string;
  finished: boolean;
  selfSeat: number;
  submittedSeats: number[];
  view: SyncView;
  outcome?: { result?: string; reason?: string } | null;
}

interface ApiEnvelope<T> {
  ok: boolean;
  data?: T;
  error?: { message?: string; code?: string };
}

type Slot =
  | { type: "move"; dir: Direction }
  | { type: "collect" }
  | { type: "interfere"; target: number }
  | { type: "shield" }
  | { type: "wait" }
  | null;

const DIRECTIONS: Array<[Direction, string]> = [
  ["up", "上"],
  ["down", "下"],
  ["left", "左"],
  ["right", "右"],
];

function cellAt(row: number, col: number): string {
  return String.fromCharCode(65 + col) + (row + 1);
}

async function readError(response: Response): Promise<string> {
  const payload = (await response.json().catch(() => null)) as
    | ApiEnvelope<unknown>
    | null;
  return payload?.error?.message ?? "操作失败，请重试";
}

export function SyncBoard({ gameId }: { gameId: string }) {
  const [game, setGame] = useState<GameDto | null>(null);
  const [error, setError] = useState("");
  const [slots, setSlots] = useState<Slot[]>([null, null, null]);
  const [submitting, setSubmitting] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const response = await fetch(`/api/games/${encodeURIComponent(gameId)}`, {
        cache: "no-store",
      });
      if (!response.ok) {
        setError(await readError(response));
        return;
      }
      const payload = (await response.json()) as ApiEnvelope<{ game: GameDto }>;
      if (payload.data?.game) {
        setGame(payload.data.game);
        setError("");
      }
    } catch {
      setError("网络异常，请稍后重试。");
    }
  }, [gameId]);

  useEffect(() => {
    const kick = setTimeout(() => void refresh(), 0);
    const timer = setInterval(() => void refresh(), 1200);
    return () => {
      clearTimeout(kick);
      clearInterval(timer);
    };
  }, [refresh]);

  const view = game?.view;
  const submitted = game?.submittedSeats.includes(game.selfSeat) ?? false;
  const finished = Boolean(game?.finished) || view?.phase === "finished";

  const cells = useMemo(() => {
    const list: string[] = [];
    for (let row = 0; row < 5; row += 1) {
      for (let col = 0; col < 5; col += 1) list.push(cellAt(row, col));
    }
    return list;
  }, []);

  function setSlot(index: number, slot: Slot) {
    setSlots((current) =>
      current.map((item, itemIndex) => (itemIndex === index ? slot : item)),
    );
  }

  async function submit() {
    if (!view || submitting) return;
    const items = slots.filter(Boolean);
    if (items.length !== 3) {
      setError("请选择 3 个行动");
      return;
    }
    setSubmitting(true);
    try {
      const response = await fetch(
        `/api/games/${encodeURIComponent(gameId)}/actions`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            actionId: crypto.randomUUID(),
            type: "sync-round",
            payload: { items },
          }),
        },
      );
      if (!response.ok) setError(await readError(response));
      else setSlots([null, null, null]);
      await refresh();
    } finally {
      setSubmitting(false);
    }
  }

  function renderSlot(index: number) {
    const slot = slots[index];
    return (
      <div key={index} className="rounded-2xl border border-line bg-surface p-3">
        <p className="text-[13px] text-ink-muted">
          行动 {index + 1}：
          {slot
            ? slot.type === "move"
              ? `移动${slot.dir}`
              : slot.type === "interfere"
                ? `干扰座位 ${slot.target + 1}`
                : slot.type === "collect"
                  ? "收集"
                  : slot.type === "shield"
                    ? "护盾"
                    : "等待"
            : "未选择"}
        </p>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {(
            [
              ["move", "移动"],
              ["collect", "收集"],
              ["interfere", "干扰"],
              ["shield", "护盾"],
              ["wait", "等待"],
            ] as const
          ).map(([type, label]) => (
            <button
              key={type}
              type="button"
              onClick={() =>
                setSlot(
                  index,
                  type === "move"
                    ? { type: "move", dir: "up" }
                    : type === "interfere"
                      ? { type: "interfere", target: firstOtherSeat(view!, game!.selfSeat) }
                      : { type },
                )
              }
              className={`min-h-11 rounded-full border px-3 text-[13px] ${
                slot?.type === type
                  ? "border-brand text-brand"
                  : "border-line text-ink-muted"
              } ${FOCUS_RING}`}
            >
              {label}
            </button>
          ))}
        </div>
        {slot?.type === "move" ? (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {DIRECTIONS.map(([dir, label]) => (
              <button
                key={dir}
                type="button"
                onClick={() => setSlot(index, { type: "move", dir })}
                className={`min-h-11 rounded-full border px-3 text-[13px] ${
                  slot.dir === dir
                    ? "border-brand text-brand"
                    : "border-line text-ink-muted"
                } ${FOCUS_RING}`}
              >
                {label}
              </button>
            ))}
          </div>
        ) : null}
        {slot?.type === "interfere" ? (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {view!.players
              .filter((player) => player.seat !== game!.selfSeat)
              .map((player) => (
                <button
                  key={player.seat}
                  type="button"
                  onClick={() =>
                    setSlot(index, { type: "interfere", target: player.seat })
                  }
                  className={`min-h-11 rounded-full border px-3 text-[13px] ${
                    slot.target === player.seat
                      ? "border-brand text-brand"
                      : "border-line text-ink-muted"
                  } ${FOCUS_RING}`}
                >
                  座位 {player.seat + 1}
                </button>
              ))}
          </div>
        ) : null}
      </div>
    );
  }

  if (!game || !view) {
    return (
      <main className="mx-auto flex min-h-screen max-w-xl flex-col items-center justify-center px-6 text-center">
        <p className="text-[15px] text-ink-muted">{error || "正在读取对局…"}</p>
        <Link
          href="/rooms"
          className="mt-8 min-h-11 rounded-full border border-brand/30 bg-brand/10 px-5 text-[15px] leading-[44px] text-brand"
        >
          返回房间
        </Link>
      </main>
    );
  }

  const resolvedRound = finished ? view.totalRounds : view.round - 1;
  const roundStart = view.log.lastIndexOf(`第 ${resolvedRound} 轮开始`);
  const nextStart = view.log.indexOf(
    `第 ${resolvedRound + 1} 轮开始`,
    roundStart + 1,
  );
  const lastRoundEvents =
    resolvedRound >= 1 && roundStart >= 0
      ? view.log
          .slice(roundStart + 1, nextStart >= 0 ? nextStart : undefined)
          .filter((line) => !line.startsWith("对局结束"))
          .slice(-8)
      : [];

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-5xl flex-col gap-6 px-5 py-6 sm:px-8">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link href="/rooms" className="text-sm text-ink-muted hover:text-brand">
            ← 返回房间
          </Link>
          <p className="mt-3 text-xs tracking-[0.25em] text-brand">SYNC</p>
          <h1 className="mt-2 font-display text-3xl font-semibold text-ink">同步</h1>
          <p className="mt-2 text-[15px] text-ink-muted">
            第 {view.round}/{view.totalRounds} 轮 ·{" "}
            {finished
              ? "对局已结束"
              : submitted
                ? "已提交，等待其他玩家"
                : "选择 3 个行动"}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void refresh()}
            className={`min-h-11 rounded-full border border-line px-4 text-[15px] text-ink-muted hover:text-brand ${FOCUS_RING}`}
          >
            刷新
          </button>
          <GameForfeitButton
            gameId={game.gameId}
            roomCode={game.roomCode ?? null}
            finished={finished}
            playerCount={view.players.length}
          />
        </div>
      </header>

      {error ? (
        <p className="rounded-xl border border-danger/40 bg-danger/10 px-4 py-3 text-[15px] text-danger">
          {error}
        </p>
      ) : null}

      <section className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div>
          <div className="flex items-center justify-between">
            <h2 className="text-2xl font-medium text-ink">地图</h2>
            <p className="text-[13px] text-ink-muted">
              你的目标：{view.goal?.text ?? "—"}
            </p>
          </div>
          <div className="mt-3 grid grid-cols-5 gap-1.5 sm:gap-2">
            {cells.map((cell) => {
              const resource = view.resources.find((item) => item.cell === cell);
              const here = view.players.filter((player) => player.cell === cell);
              const isYou = view.players.find(
                (player) => player.seat === game.selfSeat,
              )?.cell === cell;
              return (
                <div
                  key={cell}
                  className={`relative flex aspect-square flex-col items-center justify-center rounded-lg border bg-surface text-[12px] text-ink-muted ${
                    isYou ? "ring-2 ring-brand" : "border-line"
                  }`}
                >
                  <span>{cell}</span>
                  {resource ? (
                    <span className="text-ok">+{resource.value}</span>
                  ) : null}
                  {here.length ? (
                    <span className="text-brand">
                      {here.map((player) => player.seat + 1).join(",")}
                    </span>
                  ) : null}
                </div>
              );
            })}
          </div>
          <p className="mt-3 text-[12px] leading-5 text-ink-muted">
            绿色 +N 是资源格，数字是座位号；资源每轮刷新。结算顺序：移动 → 碰撞 → 护盾 → 干扰 → 收集。碰撞会让双方回到原位并取消收集。
          </p>
        </div>

        <div className="flex flex-col gap-3">
          {finished ? (
            <section className="rounded-2xl border border-line bg-surface p-4">
              <h2 className="text-xl font-medium text-ink">
                {game.outcome?.result === "CANCELLED" ? "本局已取消" : "结算"}
              </h2>
              {game.outcome?.result === "CANCELLED" ? (
                <p className="mt-2 text-[14px] text-ink-muted">
                  {game.outcome.reason}
                </p>
              ) : (
                <div className="mt-2 space-y-1 text-[14px] text-ink-muted">
                  {view.outcome?.ranking.map((entry) => (
                    <p key={entry.seat}>
                      座位 {entry.seat + 1}：{entry.total} 分
                      {entry.goalDone ? "（目标达成）" : "（目标未达成）"}
                    </p>
                  ))}
                </div>
              )}
            </section>
          ) : submitted ? (
            <section className="rounded-2xl border border-line bg-surface p-4">
              <p className="text-[15px] text-ink-muted">
                已提交，等待其他玩家。全员提交后统一结算。
              </p>
            </section>
          ) : (
            <>
              {renderSlot(0)}
              {renderSlot(1)}
              {renderSlot(2)}
              <button
                type="button"
                disabled={submitting}
                onClick={() => void submit()}
                className={`min-h-11 w-full rounded-full bg-brand px-4 text-[15px] font-semibold text-[#1a1408] disabled:opacity-50 ${FOCUS_RING}`}
              >
                提交行动
              </button>
            </>
          )}

          <section className="rounded-2xl border border-line bg-surface p-4">
            <h2 className="text-lg font-medium text-ink">分数</h2>
            <div className="mt-2 space-y-1 text-[14px] text-ink-muted">
              {view.players.map((player) => (
                <p key={player.seat}>
                  座位 {player.seat + 1}
                  {player.seat === game.selfSeat ? "（你）" : ""}：{player.score} 分
                </p>
              ))}
            </div>
          </section>

          {lastRoundEvents.length > 0 ? (
            <section className="rounded-2xl border border-line bg-surface p-4">
              <h2 className="text-lg font-medium text-ink">
                第 {resolvedRound} 轮结算
              </h2>
              <div className="mt-2 space-y-1 text-[13px] leading-5">
                {lastRoundEvents.map((line, index) => {
                  const tone = line.includes("碰撞")
                    ? "text-danger"
                    : line.includes("干扰")
                      ? "text-brand"
                      : line.includes("收集")
                        ? "text-ok"
                        : "text-ink-muted";
                  return (
                    <p key={`${index}-${line}`} className={tone}>
                      {line}
                    </p>
                  );
                })}
              </div>
            </section>
          ) : null}

          <section className="rounded-2xl border border-line bg-surface p-4">
            <h2 className="text-lg font-medium text-ink">记录</h2>
            <div className="mt-2 max-h-40 overflow-auto text-[13px] text-ink-muted">
              {view.log.slice(-8).map((line, index) => (
                <p key={`${index}-${line}`} className="border-b border-line/40 py-1">
                  {line}
                </p>
              ))}
            </div>
          </section>
        </div>
      </section>
    </main>
  );
}

function firstOtherSeat(view: SyncView, selfSeat: number): number {
  return view.players.find((player) => player.seat !== selfSeat)?.seat ?? 0;
}
