"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import type { ReversiView } from "../rules/types";
import { FOCUS_RING } from "@/components/focus-ring";
import { GameForfeitButton } from "@/games/shared/GameForfeitButton";
import { acceptGameSnapshot } from "@/games/shared/game-sse-sync";
import { resolveWinnerSeat } from "@/games/shared/outcome-winners";

interface GameDto {
  gameId: string;
  gameName: string;
  roomCode: string | null;
  revision: number;
  phase: string;
  finished: boolean;
  selfSeat: number;
  submittedSeats: number[];
  players: Array<{
    seat: number;
    displayName: string;
    isAnonymous: boolean;
  }>;
  view: ReversiView;
  winnerSeats?: number[];
  outcome?: {
    result?: string;
    reason?: string;
    winnerSeats?: number[];
  } | null;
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

function colorName(view: ReversiView, cell: number): string {
  if (cell === 1) return "黑子";
  if (cell === 2) return "白子";
  return "空位";
}

function seatColorName(view: ReversiView, seat: number): string {
  return seat === view.blackSeat ? "黑方" : "白方";
}

function discClassName(cell: number, lastMove: boolean): string {
  const base =
    "absolute inset-1 rounded-full border transition-transform sm:inset-1.5";
  const color =
    cell === 1
      ? "border-ink/25 bg-[#070b10]"
      : "border-line bg-ink";
  return `${base} ${color} ${lastMove ? "ring-2 ring-brand" : ""}`;
}

export function ReversiBoard({ gameId }: { gameId: string }) {
  const [game, setGame] = useState<GameDto | null>(null);
  const [error, setError] = useState("");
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
      const payload = (await response.json()) as ApiEnvelope<{
        game: GameDto;
      }>;
      if (payload.data?.game) {
        setGame((current) => acceptGameSnapshot(current, payload.data!.game));
        setError("");
      }
    } catch {
      setError("网络异常，请稍后重试。");
    }
  }, [gameId]);

  const view = game?.view;
  const finished = Boolean(game?.finished) || view?.phase === "finished";

  useEffect(() => {
    const kick = setTimeout(() => void refresh(), 0);
    if (finished) {
      return () => clearTimeout(kick);
    }
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, 1200);
    return () => {
      clearTimeout(kick);
      clearInterval(timer);
    };
  }, [refresh, finished]);

  const myTurn =
    Boolean(game && view) &&
    !finished &&
    view?.currentSeat === game?.selfSeat;
  const legalMoves = new Set(view?.legalMoves ?? []);
  const selfPlayer = game?.players.find(
    (player) => player.seat === game.selfSeat,
  );
  const lastMoveIndex = view?.lastMove?.index ?? null;
  const winnerSeat = resolveWinnerSeat(
    view?.winnerSeat ?? null,
    game?.winnerSeats ?? game?.outcome?.winnerSeats,
  );
  const winnerLabel =
    winnerSeat === null
      ? null
      : winnerSeat === game?.selfSeat
        ? "你"
        : (game?.players.find((player) => player.seat === winnerSeat)
            ?.displayName ??
          (view ? seatColorName(view, winnerSeat) : "对手"));

  const passNotice =
    !finished && view?.phase === "playing" && view.lastPassSeat !== null
      ? view.lastPassSeat === game?.selfSeat
        ? "你无合法落子，已自动跳过；等待对手。"
        : "对手无合法落子，已自动跳过；你继续落子。"
      : null;

  async function place(index: number) {
    if (!game || !view || !myTurn || submitting) return;
    if (!legalMoves.has(index)) return;
    setSubmitting(true);
    setError("");
    try {
      const response = await fetch(
        `/api/games/${encodeURIComponent(gameId)}/actions`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            actionId: crypto.randomUUID(),
            type: "place",
            payload: { index },
          }),
        },
      );
      if (!response.ok) {
        setError(await readError(response));
      } else {
        await refresh();
      }
    } catch {
      setError("网络异常，请稍后重试。");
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

  const whiteSeat =
    view.seatOrder.find((seat) => seat !== view.blackSeat) ??
    view.blackSeat;
  const myColor = seatColorName(view, game.selfSeat);
  const turnLabel = myTurn
    ? "轮到你落子"
    : finished
      ? "对局已结束"
      : "等待对手落子";

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-3xl flex-col gap-6 px-3 py-6 sm:px-8">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link href="/rooms" className="text-sm text-ink-muted hover:text-brand">
            ← 返回房间
          </Link>
          <p className="mt-3 text-xs tracking-[0.25em] text-brand">REVERSI</p>
          <h1 className="mt-2 font-display text-3xl font-semibold text-ink">
            黑白棋
          </h1>
          <p className="mt-2 text-[15px] text-ink-muted">
            你执{myColor} · {turnLabel}
          </p>
        </div>
        <GameForfeitButton
          gameId={gameId}
          roomCode={game.roomCode}
          finished={finished}
          playerCount={game.players.length}
          practice={false}
        />
      </header>

      <section className="grid grid-cols-2 gap-2 sm:gap-4">
        {[1, 2].map((color) => {
          const seat = color === 1 ? view.blackSeat : whiteSeat;
          const active =
            !finished && view.currentSeat === seat && view.phase === "playing";
          const score = color === 1 ? view.scores.black : view.scores.white;
          return (
            <div
              key={color}
              className={`rounded-2xl border px-4 py-3 ${
                active
                  ? "border-brand/50 bg-brand/10"
                  : "border-line bg-surface"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2 text-[13px] text-ink-muted">
                  <span
                    aria-hidden="true"
                    className={`size-3.5 rounded-full border ${
                      color === 1
                        ? "border-ink/25 bg-[#070b10]"
                        : "border-line bg-ink"
                    }`}
                  />
                  {color === 1 ? "黑方" : "白方"}
                </span>
                <span className="text-xl font-semibold tabular-nums text-ink">
                  {score}
                </span>
              </div>
              <p className="mt-1 text-[12px] text-ink-muted">
                {seat === game.selfSeat ? "你" : "对手"}
                {active ? " · 当前回合" : ""}
              </p>
            </div>
          );
        })}
      </section>

      <section className="-mx-3 rounded-3xl border border-line bg-surface p-0 sm:mx-0 sm:p-4">
        <div className="mx-auto w-full max-w-lg overflow-hidden rounded-2xl border border-[#0b2a25] bg-[#0f2f29]">
          <div className="grid grid-cols-8 gap-0 sm:gap-1.5">
            {view.board.map((cell, index) => {
              const isLegal = myTurn && legalMoves.has(index);
              const row = Math.floor(index / 8) + 1;
              const column = (index % 8) + 1;
              const owner = colorName(view, cell);
              const label = `第 ${row} 行第 ${column} 列，${owner}${
                isLegal ? "，可落子" : ""
              }`;
              return (
                <button
                  key={index}
                  type="button"
                  onClick={() => void place(index)}
                  disabled={!isLegal || submitting}
                  aria-label={label}
                  className={`relative aspect-square border border-[#0b2a25] bg-[#16473f] transition-colors ${FOCUS_RING} ${
                    isLegal ? "cursor-pointer hover:bg-[#1d5b50]" : "cursor-default"
                  }`}
                >
                  {cell !== 0 ? (
                    <span
                      aria-hidden="true"
                      className={discClassName(cell, lastMoveIndex === index)}
                    />
                  ) : isLegal ? (
                    <span
                      aria-hidden="true"
                      className="absolute inset-0 m-auto size-2.5 rounded-full bg-brand shadow-[0_0_12px_rgba(201,164,106,0.7)]"
                    />
                  ) : null}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      <section className="rounded-2xl border border-line bg-surface p-4 sm:p-5">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-[14px] text-ink-muted">
          {game.players.map((player) => {
            const color = seatColorName(view, player.seat);
            return (
              <span key={player.seat} className="inline-flex items-center gap-2">
                <span
                  aria-hidden="true"
                  className={`size-3 rounded-full border ${
                    player.seat === view.blackSeat
                      ? "border-ink/25 bg-[#070b10]"
                      : "border-line bg-ink"
                  }`}
                />
                {player.displayName}
                {player.seat === game.selfSeat ? "（你）" : ""} · {color}
              </span>
            );
          })}
        </div>

        {passNotice ? (
          <p className="mt-3 rounded-lg border border-brand/30 bg-brand/10 px-3 py-2 text-[13px] leading-6 text-brand">
            {passNotice}
          </p>
        ) : null}

        {finished ? (
          <div className="mt-4 border-t border-line pt-4">
            <h2 className="text-xl font-medium text-ink">
              {game.outcome?.result === "CANCELLED"
                ? "对局已取消"
                : winnerSeat !== null
                  ? `${winnerLabel}获胜`
                  : "平局"}
            </h2>
            <p className="mt-1 text-[14px] leading-6 text-ink-muted">
              {game.outcome?.reason ??
                `黑方 ${view.scores.black} : ${view.scores.white} 白方`}
            </p>
            <div className="mt-4 flex flex-wrap gap-3">
              {game.roomCode ? (
                <Link
                  href={`/rooms/${encodeURIComponent(game.roomCode)}`}
                  className="inline-flex min-h-11 items-center rounded-full border border-brand/40 bg-brand/10 px-5 text-[15px] text-brand"
                >
                  返回房间
                </Link>
              ) : (
                <Link
                  href="/rooms"
                  className="inline-flex min-h-11 items-center rounded-full border border-brand/40 bg-brand/10 px-5 text-[15px] text-brand"
                >
                  返回房间入口
                </Link>
              )}
              <Link
                href="/leaderboard"
                className="inline-flex min-h-11 items-center rounded-full border border-line px-5 text-[15px] text-ink-muted hover:text-brand"
              >
                查看总排行榜
              </Link>
            </div>
          </div>
        ) : (
          <p className="mt-3 text-[14px] text-ink-muted">
            点击带金点的空格落子；落子后，被夹住的对方棋子会翻成你的颜色。
          </p>
        )}

        {selfPlayer?.isAnonymous ? (
          <p className="mt-3 text-[13px] leading-6 text-ink-muted">
            游客可以正常游玩，但对局不计入总排行榜；注册玩家才会进入排名。
          </p>
        ) : null}

        {error ? (
          <p role="alert" className="mt-3 text-[13px] text-danger">
            {error}
          </p>
        ) : null}
      </section>
    </main>
  );
}
