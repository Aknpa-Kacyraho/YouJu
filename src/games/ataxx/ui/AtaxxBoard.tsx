"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import type { AtaxxColor, AtaxxView } from "../rules/types";
import { FOCUS_RING } from "@/components/focus-ring";
import { GameForfeitButton } from "@/games/shared/GameForfeitButton";
import { acceptGameSnapshot } from "@/games/shared/game-sse-sync";
import { resolveWinnerSeats } from "@/games/shared/outcome-winners";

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
  view: AtaxxView;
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

const COLOR_LABELS = ["金方", "红方", "青方", "绿方"] as const;

function colorLabel(color: AtaxxColor): string {
  return COLOR_LABELS[color - 1]!;
}

function colorForSeat(view: AtaxxView, seat: number): AtaxxColor | null {
  const index = view.seatOrder.indexOf(seat);
  if (index < 0) return null;
  return (index + 1) as AtaxxColor;
}

function cellColorClass(cell: AtaxxView["board"][number]): string {
  if (cell === 1) return "bg-brand";
  if (cell === 2) return "bg-cipher";
  if (cell === 3) return "bg-islands";
  if (cell === 4) return "bg-success";
  return "";
}

function colorDotClass(color: AtaxxColor): string {
  if (color === 1) return "bg-brand";
  if (color === 2) return "bg-cipher";
  if (color === 3) return "bg-islands";
  return "bg-success";
}

async function readError(response: Response): Promise<string> {
  const payload = (await response.json().catch(() => null)) as
    | ApiEnvelope<unknown>
    | null;
  return payload?.error?.message ?? "操作失败，请重试";
}

export function AtaxxBoard({ gameId }: { gameId: string }) {
  const [game, setGame] = useState<GameDto | null>(null);
  const [selectedFrom, setSelectedFrom] = useState<number | null>(null);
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

  const myColor = game && view ? colorForSeat(view, game.selfSeat) : null;
  const myTurn =
    Boolean(game && view && myColor !== null) &&
    !finished &&
    view?.currentSeat === game?.selfSeat;
  const legalMoves = view?.legalMoves ?? [];
  const movableFrom = new Set(legalMoves.map((move) => move.from));
  const selectedMoves =
    selectedFrom === null
      ? []
      : legalMoves.filter((move) => move.from === selectedFrom);
  const selectedValid = selectedMoves.length > 0;
  const selected = selectedValid ? selectedFrom : null;
  const destinationMap = new Map(
    selectedMoves.map((move) => [move.to, move] as const),
  );
  const lastMoveTo = view?.lastMove?.to ?? null;
  const playerName = (seat: number) =>
    game?.players.find((player) => player.seat === seat)?.displayName ??
    (view ? (colorForSeat(view, seat) ? colorLabel(colorForSeat(view, seat)!) : "玩家") : "玩家");
  const winnerSeats = resolveWinnerSeats(
    view?.winnerSeats ?? [],
    game?.winnerSeats ?? game?.outcome?.winnerSeats,
  );
  const winnerNames = winnerSeats.map((seat) =>
    seat === game?.selfSeat ? "你" : playerName(seat),
  );
  const winnerLabel =
    winnerNames.length === 1 ? winnerNames[0]! : null;
  const resultTitle =
    game?.outcome?.result === "CANCELLED"
      ? "对局已取消"
      : winnerLabel !== null
        ? `${winnerLabel}获胜`
        : winnerSeats.length > 1
          ? `${winnerNames.join("、")}并列第一`
          : "平局";
  const skippedNames = view?.skippedSeats.map(playerName) ?? [];

  async function move(from: number, to: number) {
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
            type: "move",
            payload: { from, to },
          }),
        },
      );
      if (!response.ok) {
        setError(await readError(response));
      } else {
        setSelectedFrom(null);
        await refresh();
      }
    } catch {
      setError("网络异常，请稍后重试。");
    } finally {
      setSubmitting(false);
    }
  }

  function clickCell(index: number) {
    if (!game || !view || !myTurn || submitting) return;
    const cell = view.board[index]!;
    if (cell === myColor) {
      if (movableFrom.has(index)) {
        setSelectedFrom(index === selected ? null : index);
      }
      return;
    }
    if (selected !== null) {
      const destination = destinationMap.get(index);
      if (destination) {
        void move(destination.from, destination.to);
      }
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

  const turnLabel = myTurn
    ? legalMoves.length === 0
      ? "当前无合法行动，等待自动跳过"
      : selected !== null
        ? "选择目标格"
        : "选择一枚己方棋子"
    : finished
      ? "对局已结束"
      : "等待对手行动";

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-3xl flex-col gap-6 px-3 py-6 sm:px-8">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link href="/rooms" className="text-sm text-ink-muted hover:text-brand">
            ← 返回房间
          </Link>
          <p className="mt-3 text-xs tracking-[0.25em] text-brand">ATAXX</p>
          <h1 className="mt-2 font-display text-3xl font-semibold text-ink">
            翻色棋
          </h1>
          <p className="mt-2 text-[15px] text-ink-muted">
            你执{myColor ? colorLabel(myColor) : "未知"} · {turnLabel}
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

      <section className="grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3">
        {view.scores.map((score) => {
          const active =
            !finished && view.currentSeat === score.seat;
          const eliminated = score.count === 0;
          return (
            <div
              key={score.seat}
              className={`rounded-2xl border px-3 py-2.5 ${
                active
                  ? "border-brand/50 bg-brand/10"
                  : "border-line bg-surface"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex min-w-0 items-center gap-1.5 text-[12px] text-ink-muted">
                  <span
                    aria-hidden="true"
                    className={`size-3 rounded-full ${colorDotClass(score.color)}`}
                  />
                  <span className="truncate">{colorLabel(score.color)}</span>
                </span>
                <span className="text-lg font-semibold tabular-nums text-ink">
                  {score.count}
                </span>
              </div>
              <p className="mt-0.5 truncate text-[11px] text-ink-muted">
                {score.seat === game.selfSeat ? "你" : playerName(score.seat)}
                {eliminated ? " · 已淘汰" : active ? " · 当前回合" : ""}
              </p>
            </div>
          );
        })}
      </section>

      <section className="-mx-3 rounded-3xl border border-line bg-surface p-0 sm:mx-0 sm:p-4">
        <div className="mx-auto w-full max-w-lg overflow-hidden rounded-2xl border border-[#0b2a25] bg-[#0f2f29]">
          <div className="grid grid-cols-7 gap-0 sm:gap-1.5">
            {view.board.map((cell, index) => {
              const isOwnMovable =
                myTurn && cell === myColor && movableFrom.has(index);
              const isDestination = myTurn && destinationMap.has(index);
              const interactive = isOwnMovable || isDestination;
              const row = Math.floor(index / 7) + 1;
              const column = (index % 7) + 1;
              const owner =
                cell === 0
                  ? "空位"
                  : colorLabel(cell as AtaxxColor);
              const label = `第 ${row} 行第 ${column} 列，${owner}${
                isOwnMovable ? "，可选中" : ""
              }${isDestination ? "，可移动到这里" : ""}`;
              return (
                <button
                  key={index}
                  type="button"
                  onClick={() => clickCell(index)}
                  disabled={!interactive || submitting}
                  aria-label={label}
                  className={`relative aspect-square border border-[#0b2a25] bg-[#16473f] transition-colors ${FOCUS_RING} ${
                    interactive ? "cursor-pointer hover:bg-[#1d5b50]" : ""
                  } ${
                    selected === index
                      ? "ring-2 ring-ink ring-inset"
                      : lastMoveTo === index
                        ? "ring-2 ring-brand ring-inset"
                        : ""
                  }`}
                >
                  {cell !== 0 ? (
                    <span
                      aria-hidden="true"
                      className={`absolute inset-1.5 grid place-items-center rounded-full border border-ink/20 text-[10px] font-semibold text-canvas/80 shadow-sm ${cellColorClass(cell)}`}
                    >
                      {cell}
                    </span>
                  ) : null}
                  {isDestination ? (
                    <span
                      aria-hidden="true"
                      className={`absolute inset-0 m-auto rounded-full border-2 border-ink/40 ${
                        destinationMap.get(index)?.kind === "jump"
                          ? "size-4 bg-brand"
                          : "size-2.5 bg-ink"
                      }`}
                    />
                  ) : null}
                  {isOwnMovable && selected !== index ? (
                    <span
                      aria-hidden="true"
                      className="absolute inset-x-0 bottom-1 mx-auto size-1 rounded-full bg-ink/70"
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
            const color = colorForSeat(view, player.seat);
            if (!color) return null;
            return (
              <span key={player.seat} className="inline-flex items-center gap-2">
                <span
                  aria-hidden="true"
                  className={`size-3 rounded-full ${colorDotClass(color)}`}
                />
                {player.displayName}
                {player.seat === game.selfSeat ? "（你）" : ""} ·{" "}
                {colorLabel(color)}
              </span>
            );
          })}
        </div>

        {skippedNames.length > 0 && !finished ? (
          <p className="mt-3 rounded-lg border border-brand/30 bg-brand/10 px-3 py-2 text-[13px] leading-6 text-brand">
            {skippedNames.join("、")} 无合法行动，已自动跳过。
          </p>
        ) : null}

        {finished ? (
          <div className="mt-4 border-t border-line pt-4">
            <h2 className="text-xl font-medium text-ink">
              {resultTitle}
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
            先点一枚带圆点的己方棋子，再点目标格。相邻移动是克隆（原棋保留），隔两格移动是跳跃（原棋移走）；落点周围的对方棋子会翻色。
          </p>
        )}

        {game.players.find((player) => player.seat === game.selfSeat)
          ?.isAnonymous ? (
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
