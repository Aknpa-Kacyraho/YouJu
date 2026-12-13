"use client";

import Link from "next/link";
import Image from "next/image";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import type { AuctionView } from "../rules/types";
import { FOCUS_RING } from "@/components/focus-ring";
import { GameForfeitButton } from "@/games/shared/GameForfeitButton";
import { GameFunFeedback } from "@/games/shared/GameFunFeedback";
import { AuctionIntro } from "./AuctionIntro";

interface GameDto {
  gameId: string;
  gameName: string;
  roomCode: string | null;
  revision: number;
  phase: string;
  finished: boolean;
  selfSeat: number;
  submittedSeats: number[];
  isPractice?: boolean;
  players: Array<{ seat: number; displayName: string }>;
  view: AuctionView;
  outcome?: { result?: string; reason?: string } | null;
}

interface ApiEnvelope<T> {
  ok: boolean;
  data?: T;
  error?: { message?: string; code?: string };
}

async function readError(response: Response): Promise<string> {
  const payload = (await response.json().catch(() => null)) as
    | ApiEnvelope<unknown>
    | null;
  return payload?.error?.message ?? "操作失败，请重试";
}

const subscribeNoop = () => () => {};
const getClientSnapshot = () => true;
const getServerSnapshot = () => false;

export function AuctionBoard({ gameId }: { gameId: string }) {
  const [game, setGame] = useState<GameDto | null>(null);
  const [error, setError] = useState("");
  const [amount, setAmount] = useState("");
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

  const view = game?.view;
  const submitted = game?.submittedSeats.includes(game.selfSeat) ?? false;
  const finished = Boolean(game?.finished) || view?.phase === "finished";

  useEffect(() => {
    const kick = setTimeout(() => void refresh(), 0);
    if (finished) {
      return () => clearTimeout(kick);
    }
    const timer = setInterval(() => void refresh(), 1200);
    return () => {
      clearTimeout(kick);
      clearInterval(timer);
    };
  }, [refresh, finished]);
  const lastResult = view?.lastResult ?? null;
  const lastBidLine =
    lastResult && view
      ? [...view.log]
          .reverse()
          .find((line) =>
            line.startsWith(`第 ${lastResult.round} 轮：`),
          ) ?? ""
      : "";
  const yourBid = lastResult
    ? new RegExp(`座位 ${(game?.selfSeat ?? 0) + 1} 出价 (\\d+)`).exec(
        lastBidLine,
      )?.[1] ?? null
    : null;
  const youWon = Boolean(
    lastResult &&
      game &&
      lastResult.winner === game.selfSeat,
  );
  const profit =
    youWon && lastResult ? lastResult.actual - lastResult.price : 0;
  const playerNames = new Map(
    game?.players.map((player) => [player.seat, player.displayName]) ?? [],
  );
  const introKey = `auction-intro:${gameId}`;
  const mounted = useSyncExternalStore(
    subscribeNoop,
    getClientSnapshot,
    getServerSnapshot,
  );
  const [introDismissed, setIntroDismissed] = useState(() => {
    if (typeof window === "undefined") return true;
    try {
      return Boolean(window.localStorage.getItem(introKey));
    } catch {
      return false;
    }
  });
  const showIntro =
    mounted &&
    !introDismissed &&
    !finished &&
    !submitted &&
    view?.round === 1;

  function dismissIntro() {
    try {
      window.localStorage.setItem(introKey, "1");
    } catch {
      // 隐私模式下 localStorage 可能不可用；本次关闭即可。
    }
    setIntroDismissed(true);
  }

  async function submit() {
    if (!view || submitting) return;
    if (amount.trim() === "") {
      setError("请输入出价");
      return;
    }
    const value = Number(amount);
    if (!Number.isInteger(value) || value < 0 || value > view.you.cash) {
      setError("出价必须是 0 到现金之间的整数");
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
            type: "bid",
            payload: { amount: value },
          }),
        },
      );
      if (!response.ok) {
        setError(await readError(response));
      } else {
        // 下一轮不要沿用上一轮出价，避免误提交。
        setAmount("");
      }
      await refresh();
    } finally {
      setSubmitting(false);
    }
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

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-4xl flex-col gap-6 px-5 py-6 sm:px-8">
      {showIntro ? <AuctionIntro onDone={dismissIntro} /> : null}
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link href="/rooms" className="text-sm text-ink-muted hover:text-brand">
            ← 返回房间
          </Link>
          <p className="mt-3 text-xs tracking-[0.25em] text-brand">
            AUCTION · 异闻收藏
          </p>
          <h1 className="mt-2 font-display text-3xl font-semibold text-ink">落槌</h1>
          <p className="mt-2 text-[15px] text-ink-muted">
            第 {view.round}/{view.totalRounds} 轮 ·{" "}
            {finished
              ? "对局已结束"
              : submitted
                ? "已出价，等待其他玩家"
                : "输入你的暗标"}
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
            practice={game.isPractice}
          />
        </div>
      </header>

      {game.isPractice ? (
        <p className="rounded-xl border border-islands/30 bg-islands/10 px-4 py-3 text-[14px] leading-6 text-islands">
          练习局 · 对手是系统机器人，不会读取你的出价；本局不计入赛后评价。
        </p>
      ) : null}

      {error ? (
        <p className="rounded-xl border border-danger/40 bg-danger/10 px-4 py-3 text-[15px] text-danger">
          {error}
        </p>
      ) : null}

      <section className="grid gap-4 sm:grid-cols-2">
        {view.lot ? (
        <article className="overflow-hidden rounded-2xl border border-line bg-surface p-4">
          <h2 className="text-xl font-medium text-ink">本轮拍品</h2>
          {view.lot ? (
            <>
              <div className="relative mt-3 overflow-hidden rounded-xl border border-line/70 bg-canvas">
                {view.lot.image ? (
                  <Image
                    src={view.lot.image}
                    alt={view.lot.name}
                    width={512}
                    height={512}
                    className="aspect-square w-full object-cover"
                    priority
                    unoptimized
                  />
                ) : (
                  <div className="flex aspect-square w-full items-center justify-center bg-surface-raised text-4xl text-ink-muted">
                    ?
                  </div>
                )}
                <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-surface via-transparent to-transparent" />
                <div className="absolute inset-x-0 bottom-0 p-4">
                  <p className="text-[11px] tracking-[0.18em] text-brand">
                    第 {view.round} 件 · {view.lot.category}
                  </p>
                  <h3 className="mt-1 font-display text-2xl font-semibold text-ink">
                    {view.lot.name}
                  </h3>
                </div>
              </div>
              <p className="mt-3 text-[14px] leading-6 text-ink-muted">
                {view.lot.description}
              </p>
              <p className="mt-2 border-l-2 border-brand/40 pl-3 text-[13px] italic leading-6 text-ink-muted">
                「{view.lot.quote}」
              </p>
              <div className="mt-3 grid grid-cols-2 gap-2">
                <div className="rounded-xl bg-surface-raised px-3 py-2">
                  <p className="text-[11px] text-ink-muted">估值区间</p>
                  <p className="mt-0.5 text-[15px] font-medium text-ink">
                    {view.lot.low}–{view.lot.high}
                  </p>
                </div>
                <div className="rounded-xl border border-brand/40 bg-brand/5 px-3 py-2">
                  <p className="text-[11px] text-brand/80">你的情报</p>
                  <p className="mt-0.5 text-[13px] leading-5 text-brand">
                    {view.lot.info}
                  </p>
                </div>
              </div>
            </>
          ) : null}
        </article>
        ) : null}

        <article className="rounded-2xl border border-line bg-surface p-4">
          <h2 className="text-xl font-medium text-ink">你的状态</h2>
          <p className="mt-2 text-[15px] text-ink">现金 {view.you.cash}</p>
          <p className="mt-1 text-[14px] text-ink-muted">
            藏品：{view.you.items.length ? view.you.items.map((item) => `${item.name}(${item.value})`).join("、") : "无"}
          </p>
          <p className="mt-1 text-[14px] text-brand">
            合约：{view.you.contract.text}（+{view.you.contract.reward}）
          </p>
        </article>
      </section>

      {finished ? (
        <>
          <section className="rounded-2xl border border-line bg-surface p-4">
            <h2 className="text-xl font-medium text-ink">
              {game.outcome?.result === "CANCELLED" ? "本局已取消" : "结算"}
            </h2>
            {game.outcome?.result === "CANCELLED" ? (
              <p className="mt-2 text-[14px] text-ink-muted">
                {game.outcome.reason}
              </p>
            ) : (
              <>
                <div className="mt-2 space-y-1 text-[14px] text-ink-muted">
                  {view.outcome?.ranking.map((entry) => (
                    <p key={entry.seat}>
                      座位 {entry.seat + 1}：净资产 {entry.netWorth}（现金 {entry.cash} +
                      藏品 {entry.itemsValue}
                      {entry.contractDone ? ` + 合约 ${entry.contractReward}` : ""}）
                    </p>
                  ))}
                </div>
                {view.you.items.length ? (
                  <div className="mt-4">
                    <h3 className="text-[14px] font-medium text-ink">你的收藏</h3>
                    <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
                      {view.you.items.map((item, index) => (
                        <div
                          key={`${item.itemId}-${index}`}
                          className="overflow-hidden rounded-xl border border-line bg-canvas"
                        >
                          {item.image ? (
                            <Image
                              src={item.image}
                              alt={item.name}
                              width={160}
                              height={160}
                              className="aspect-square w-full object-cover"
                              unoptimized
                            />
                          ) : null}
                          <div className="p-2">
                            <p className="text-[13px] text-ink">{item.name}</p>
                            <p className="text-[12px] text-ink-muted">
                              价值 {item.value}
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : null}
              </>
            )}
          </section>
          <GameFunFeedback
            gameId={game.gameId}
            gameType="auction"
            roomCode={game.roomCode ?? null}
            selfSeat={game.selfSeat}
            finished={finished}
            cancelled={game.outcome?.result === "CANCELLED"}
            practice={game.isPractice}
          />
        </>
      ) : submitted ? (
        <section className="rounded-2xl border border-brand/30 bg-surface p-4">
          <h2 className="text-xl font-medium text-ink">已提交暗标</h2>
          <p className="mt-1 text-[15px] text-ink-muted">
            等待其他玩家。全员出价后统一揭晓，出价不会提前公开。
          </p>
        </section>
      ) : (
        <section className="rounded-2xl border border-brand/30 bg-surface p-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-xl font-medium text-ink">本轮出价</h2>
            <p className="text-[13px] text-ink-muted">
              现金 {view.you.cash} · 暗标，全员提交后揭晓
            </p>
          </div>
          <label className="mt-3 block text-[14px] text-ink-muted" htmlFor="bid">
            出价（0–{view.you.cash}）
          </label>
          <div className="mt-2 flex gap-2">
            <input
              id="bid"
              type="number"
              min={0}
              max={view.you.cash}
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
              className="min-h-11 w-32 rounded-full border border-line bg-surface-raised px-4 text-[15px] text-ink"
            />
            <button
              type="button"
              disabled={submitting}
              onClick={() => void submit()}
              className={`min-h-11 flex-1 rounded-full bg-brand px-4 text-[15px] font-semibold text-[#1a1408] disabled:opacity-50 ${FOCUS_RING}`}
            >
              提交暗标
            </button>
          </div>
        </section>
      )}

      {lastResult ? (
        <section className="rounded-2xl border border-line bg-surface p-4">
          <div className="flex flex-wrap items-center gap-3">
            {lastResult.image ? (
              <Image
                src={lastResult.image}
                alt={lastResult.name}
                width={64}
                height={64}
                className="h-16 w-16 rounded-xl border border-line object-cover"
                unoptimized
              />
            ) : null}
            <div className="min-w-0">
              <h2 className="text-xl font-medium text-ink">
                上一轮结果 · {lastResult.name}
              </h2>
              <p className="mt-0.5 text-[12px] text-ink-muted">
                第 {lastResult.round} 轮 · {lastResult.category}
              </p>
            </div>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div className="rounded-xl bg-surface-raised px-3 py-2">
              <p className="text-[11px] text-ink-muted">你的出价</p>
              <p className="mt-0.5 text-lg font-medium text-ink">
                {yourBid ?? "—"}
              </p>
            </div>
            <div className="rounded-xl bg-surface-raised px-3 py-2">
              <p className="text-[11px] text-ink-muted">成交价</p>
              <p className="mt-0.5 text-lg font-medium text-ink">
                {lastResult.winner === null ? "流拍" : lastResult.price}
              </p>
            </div>
            <div className="rounded-xl bg-surface-raised px-3 py-2">
              <p className="text-[11px] text-ink-muted">实际价值</p>
              <p className="mt-0.5 text-lg font-medium text-ink">
                {lastResult.actual}
              </p>
            </div>
            <div className="rounded-xl bg-surface-raised px-3 py-2">
              <p className="text-[11px] text-ink-muted">本轮盈亏</p>
              <p
                className={`mt-0.5 text-lg font-medium ${
                  !youWon
                    ? "text-ink-muted"
                    : profit >= 0
                      ? "text-ok"
                      : "text-danger"
                }`}
              >
                {!youWon
                  ? "未得标"
                  : `${profit >= 0 ? "+" : ""}${profit}`}
              </p>
            </div>
          </div>
          <p className="mt-3 text-[13px] leading-6 text-ink-muted">
            {lastResult.winner === null
              ? "本轮流拍：最高价相同或无人出价，拍品移出本局，没有人扣款。"
              : youWon
                ? `你以 ${lastResult.price} 得标，实际价值 ${lastResult.actual}，账面${profit >= 0 ? "盈利" : "亏损"} ${Math.abs(profit)}。`
                : `你未得标，没有现金支出；成交价 ${lastResult.price}，实际价值 ${lastResult.actual}，成交方${lastResult.price <= lastResult.actual ? "拿到了账面收益" : "出价高于实际价值"}。`}
          </p>
          {lastBidLine ? (
            <p className="mt-2 rounded-lg bg-canvas/60 px-3 py-2 text-[12px] leading-5 text-ink-muted">
              出价记录：{lastBidLine}
            </p>
          ) : null}
        </section>
      ) : null}

      <section className="rounded-2xl border border-line bg-surface p-4">
        <h2 className="text-lg font-medium text-ink">玩家</h2>
        <div className="mt-2 grid gap-1 text-[14px] text-ink-muted sm:grid-cols-2">
          {view.players.map((player) => (
            <p key={player.seat}>
              {playerNames.get(player.seat) ?? `座位 ${player.seat + 1}`}
              {player.seat === game.selfSeat ? "（你）" : ""}：现金{" "}
              {player.cash} · {player.itemCount} 件藏品
            </p>
          ))}
        </div>
      </section>

      <section className="rounded-2xl border border-line bg-surface p-4">
        <h2 className="text-lg font-medium text-ink">记录</h2>
        <div className="mt-2 max-h-48 overflow-auto text-[13px] text-ink-muted">
          {view.log.slice(-10).map((line, index) => (
            <p key={`${index}-${line}`} className="border-b border-line/40 py-1">
              {line}
            </p>
          ))}
        </div>
      </section>
    </main>
  );
}
