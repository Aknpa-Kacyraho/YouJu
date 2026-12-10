"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import type { ConnectFourView } from "../rules/types";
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
  view: ConnectFourView;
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

const COLUMNS = [0, 1, 2, 3, 4, 5, 6];
const ROWS = 6;

function seatName(view: ConnectFourView, seat: number): string {
  return seat === view.seatOrder[0] ? "红方" : "黄方";
}

function cellClassName(
  cell: ConnectFourView["board"][number],
  winning: boolean,
  lastMove: boolean,
): string {
  const base =
    "aspect-square rounded-full border border-line/60 transition-colors";
  const color =
    cell === 1
      ? "bg-cipher"
      : cell === 2
        ? "bg-brand"
        : "bg-surface-raised";
  const highlight = winning
    ? "ring-2 ring-success ring-offset-2 ring-offset-surface"
    : lastMove
      ? "ring-1 ring-ink/50 ring-offset-1 ring-offset-surface"
      : "";
  return `${base} ${color} ${highlight}`;
}

export function ConnectFourBoard({ gameId }: { gameId: string }) {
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

  const selfPlayer = game?.players.find(
    (player) => player.seat === game.selfSeat,
  );
  const lastMove = view?.moves[view.moves.length - 1] ?? null;
  const winningCells = new Set(view?.winningCells ?? []);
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
            ?.displayName ?? (view ? seatName(view, winnerSeat) : "对手"));

  async function drop(column: number) {
    if (!game || !view || !myTurn || submitting) return;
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
            type: "drop",
            payload: { column },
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

  const myColor = seatName(view, game.selfSeat);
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
          <p className="mt-3 text-xs tracking-[0.25em] text-brand">
            CONNECT FOUR
          </p>
          <h1 className="mt-2 font-display text-3xl font-semibold text-ink">
            四子棋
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

      <section
        aria-label="四子棋棋盘"
        className="rounded-3xl border border-line bg-surface p-2 sm:p-4"
      >
        <div className="mx-auto w-full max-w-md">
          <div className="mb-2 grid grid-cols-7 gap-1 sm:gap-2">
            {COLUMNS.map((column) => {
              const full = view.board[column] !== 0;
              const disabled = !myTurn || full || submitting;
              return (
                <button
                  key={column}
                  type="button"
                  onClick={() => void drop(column)}
                  disabled={disabled}
                  aria-label={`在第 ${column + 1} 列落子`}
                  className={`flex min-h-11 items-center justify-center rounded-lg border text-sm transition-colors ${FOCUS_RING} ${
                    disabled
                      ? "border-line/50 text-ink-muted/40"
                      : "border-brand/40 text-brand hover:bg-brand/10"
                  }`}
                >
                  ↓
                </button>
              );
            })}
          </div>

          <div
            role="grid"
            aria-label="四子棋棋盘"
            aria-rowcount={ROWS}
            aria-colcount={7}
            className="grid grid-cols-7 gap-1 rounded-2xl bg-surface-raised p-1 sm:gap-2 sm:p-3"
          >
            {view.board.map((cell, index) => {
              const row = Math.floor(index / 7);
              const column = index % 7;
              const owner =
                cell === 0 ? "空位" : seatName(view, view.seatOrder[cell - 1]!);
              return (
                <div
                  key={index}
                  role="gridcell"
                  aria-label={`第 ${row + 1} 行第 ${column + 1} 列，${owner}`}
                  className={cellClassName(
                    cell,
                    winningCells.has(index),
                    lastMove?.row === row && lastMove?.column === column,
                  )}
                >
                  {cell !== 0 ? (
                    <span
                      aria-hidden="true"
                      className="grid h-full w-full place-items-center text-[11px] font-semibold text-canvas/80"
                    >
                      {cell}
                    </span>
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      <section className="rounded-2xl border border-line bg-surface p-4 sm:p-5">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-[14px] text-ink-muted">
          {game.players.map((player) => {
            const color = seatName(view, player.seat);
            const isSelf = player.seat === game.selfSeat;
            return (
              <span key={player.seat} className="inline-flex items-center gap-2">
                <span
                  aria-hidden="true"
                  className={`size-3 rounded-full ${
                    player.seat === view.seatOrder[0] ? "bg-cipher" : "bg-brand"
                  }`}
                />
                {player.displayName}
                {isSelf ? "（你）" : ""} · {color}
              </span>
            );
          })}
        </div>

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
              {game.outcome?.reason ?? "本局已结束。"}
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
            点击列上方的箭头落子；横、竖或斜线先连成四子者获胜。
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
