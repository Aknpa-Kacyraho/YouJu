"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { CatMouseView, Direction } from "../rules/types";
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
  view: CatMouseView;
  outcome?: { result?: string; reason?: string } | null;
}

interface ApiEnvelope<T> {
  ok: boolean;
  data?: T;
  error?: { message?: string; code?: string };
}

const DIRECTIONS: Array<[Direction, string]> = [
  ["up", "上"],
  ["down", "下"],
  ["left", "左"],
  ["right", "右"],
  ["stay", "停留"],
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

export function CatMouseBoard({ gameId }: { gameId: string }) {
  const [game, setGame] = useState<GameDto | null>(null);
  const [error, setError] = useState("");
  const [dir, setDir] = useState<Direction>("up");
  const [fake, setFake] = useState(false);
  const [trace, setTrace] = useState<Direction>("up");
  const [target, setTarget] = useState("C3");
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
  const isMouse = view?.role === "mouse";
  const submitted = game?.submittedSeats.includes(game.selfSeat) ?? false;
  const finished = Boolean(game?.finished) || view?.phase === "finished";

  const cells = useMemo(() => {
    const list: string[] = [];
    for (let row = 0; row < 5; row += 1) {
      for (let col = 0; col < 5; col += 1) list.push(cellAt(row, col));
    }
    return list;
  }, []);

  async function submit(type: string, payload: Record<string, unknown>) {
    if (!game || submitting) return;
    setSubmitting(true);
    try {
      const response = await fetch(
        `/api/games/${encodeURIComponent(gameId)}/actions`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            actionId: crypto.randomUUID(),
            type,
            payload,
          }),
        },
      );
      if (!response.ok) setError(await readError(response));
      await refresh();
    } finally {
      setSubmitting(false);
    }
  }

  async function submitMouse() {
    await submit("mouse-move", { dir, fake, trace: fake ? trace : dir });
    setFake(false);
  }

  async function submitCatMove() {
    await submit("cat-move", { dir });
  }

  async function submitCatSearch() {
    const value = target.trim().toUpperCase();
    if (!/^[A-E][1-5]$/.test(value)) {
      setError("搜查目标需为 A1–E5");
      return;
    }
    await submit("cat-search", { target: value });
  }

  if (!game || !view) {
    return (
      <main className="mx-auto flex min-h-screen max-w-xl flex-col items-center justify-center px-6 text-center">
        <p className="text-[15px] text-ink-muted">
          {error || "正在读取对局…"}
        </p>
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
    <main className="mx-auto flex min-h-screen w-full max-w-5xl flex-col gap-6 px-5 py-6 sm:px-8">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link
            href="/rooms"
            className="text-sm text-ink-muted hover:text-brand"
          >
            ← 返回房间
          </Link>
          <p className="mt-3 text-xs tracking-[0.25em] text-brand">
            CAT &amp; MOUSE
          </p>
          <h1 className="mt-2 font-display text-3xl font-semibold text-ink">
            猫鼠
          </h1>
          <p className="mt-2 text-[15px] text-ink-muted">
            你是{isMouse ? "逃跑者" : "追捕者"} · 第 {view.round}/
            {view.totalRounds} 轮 ·{" "}
            {finished
              ? "对局已结束"
              : submitted
                ? "已提交，等待对方"
                : "轮到你选择行动"}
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
            playerCount={2}
          />
        </div>
      </header>

      {error ? (
        <p className="rounded-xl border border-danger/40 bg-danger/10 px-4 py-3 text-[15px] text-danger">
          {error}
        </p>
      ) : null}

      <section className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div>
          <div className="flex items-center justify-between">
            <h2 className="text-2xl font-medium text-ink">空间站</h2>
            <p className="text-[13px] text-ink-muted">
              {isMouse
                ? `秘密出口：${view.exit}`
                : `痕迹：${view.lastTrace ? view.lastTrace : "无"}`}
            </p>
          </div>
          <div className="mt-3 grid grid-cols-5 gap-1.5 sm:gap-2">
            {cells.map((cell) => {
              const obstacle = cell === "B2" || cell === "D4";
              const isCat = view.catCell === cell;
              const isMouseHere = view.mouseCell === cell;
              const isExit = isMouse && view.exit === cell;
              const isYou = view.you === cell;
              return (
                <div
                  key={cell}
                  className={`relative flex aspect-square items-center justify-center rounded-lg border text-[12px] ${
                    obstacle
                      ? "border-line/60 bg-surface-raised text-ink-muted/50"
                      : "border-line bg-surface text-ink-muted"
                  } ${isYou ? "ring-2 ring-brand" : ""} ${
                    isExit ? "border-ok/70 text-ok" : ""
                  }`}
                >
                  <span>{cell}</span>
                  {obstacle ? (
                    <span className="absolute bottom-1 text-[10px] text-ink-muted/60">
                      障
                    </span>
                  ) : null}
                  {isCat ? (
                    <span className="absolute right-1 top-1 text-[11px] text-danger">
                      猫
                    </span>
                  ) : null}
                  {isMouseHere ? (
                    <span className="absolute bottom-1 text-[11px] text-brand">
                      鼠
                    </span>
                  ) : null}
                  {isExit ? (
                    <span className="absolute left-1 top-1 text-[10px]">出</span>
                  ) : null}
                </div>
              );
            })}
          </div>
          <p className="mt-3 text-[12px] leading-5 text-ink-muted">
            追捕者位置公开；逃跑者位置只对自己可见。搜查结果只给追捕者。
          </p>
        </div>

        <div className="flex flex-col gap-4">
          {finished ? (
            <section className="rounded-2xl border border-line bg-surface p-4">
              <h2 className="text-xl font-medium text-ink">
                {game.outcome?.result === "CANCELLED"
                  ? "本局已取消"
                  : view.outcome?.won
                    ? "你赢了"
                    : "你输了"}
              </h2>
              <p className="mt-2 text-[14px] text-ink-muted">
                {game.outcome?.result === "CANCELLED"
                  ? game.outcome.reason
                  : view.outcome?.reason}
              </p>
              {game.outcome?.result === "CANCELLED" ? null : (
                <p className="mt-2 text-[13px] text-ink-muted">
                  出口：{view.outcome?.exit}
                </p>
              )}
            </section>
          ) : submitted ? (
            <section className="rounded-2xl border border-line bg-surface p-4">
              <p className="text-[15px] text-ink-muted">
                已提交，等待对方。对方提交后会自动结算。
              </p>
            </section>
          ) : isMouse ? (
            <section className="rounded-2xl border border-line bg-surface p-4">
              <h2 className="text-xl font-medium text-ink">你的行动</h2>
              <div className="mt-3 grid grid-cols-3 gap-2">
                {DIRECTIONS.map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => setDir(value)}
                    className={`min-h-11 rounded-full border px-3 text-[14px] ${
                      dir === value
                        ? "border-brand text-brand"
                        : "border-line text-ink-muted"
                    } ${FOCUS_RING}`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <label className="mt-4 flex items-center gap-2 text-[13px] text-ink-muted">
                <input
                  type="checkbox"
                  checked={fake}
                  disabled={(view.fakes ?? 0) <= 0}
                  onChange={(event) => setFake(event.target.checked)}
                />
                使用假痕迹（剩余 {view.fakes ?? 0} 次）
              </label>
              {fake ? (
                <div className="mt-2 grid grid-cols-3 gap-2">
                  {DIRECTIONS.filter(([value]) => value !== "stay").map(
                    ([value, label]) => (
                      <button
                        key={value}
                        type="button"
                        onClick={() => setTrace(value)}
                        className={`min-h-11 rounded-full border px-3 text-[14px] ${
                          trace === value
                            ? "border-brand text-brand"
                            : "border-line text-ink-muted"
                        } ${FOCUS_RING}`}
                      >
                        假 {label}
                      </button>
                    ),
                  )}
                </div>
              ) : null}
              <button
                type="button"
                disabled={submitting}
                onClick={() => void submitMouse()}
                className={`mt-4 min-h-11 w-full rounded-full bg-brand px-4 text-[15px] font-semibold text-[#1a1408] disabled:opacity-50 ${FOCUS_RING}`}
              >
                提交行动
              </button>
            </section>
          ) : (
            <section className="rounded-2xl border border-line bg-surface p-4">
              <h2 className="text-xl font-medium text-ink">你的行动</h2>
              <p className="mt-2 text-[13px] text-ink-muted">
                剩余搜查 {view.searches} 次
              </p>
              <div className="mt-3 grid grid-cols-3 gap-2">
                {DIRECTIONS.map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => setDir(value)}
                    className={`min-h-11 rounded-full border px-3 text-[14px] ${
                      dir === value
                        ? "border-brand text-brand"
                        : "border-line text-ink-muted"
                    } ${FOCUS_RING}`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                disabled={submitting}
                onClick={() => void submitCatMove()}
                className={`mt-4 min-h-11 w-full rounded-full border border-line px-4 text-[15px] text-ink disabled:opacity-50 ${FOCUS_RING}`}
              >
                移动
              </button>
              <div className="mt-4 flex gap-2">
                <input
                  value={target}
                  onChange={(event) => setTarget(event.target.value.toUpperCase())}
                  maxLength={2}
                  placeholder="C3"
                  className="min-h-11 w-24 rounded-full border border-line bg-surface-raised px-4 text-[15px] text-ink"
                />
                <button
                  type="button"
                  disabled={submitting || (view.searches ?? 0) <= 0}
                  onClick={() => void submitCatSearch()}
                  className={`min-h-11 flex-1 rounded-full border border-line px-4 text-[15px] text-ink disabled:opacity-50 ${FOCUS_RING}`}
                >
                  搜查
                </button>
              </div>
              {view.searchHistory.length ? (
                <div className="mt-3 border-t border-line/50 pt-2 text-[12px] text-ink-muted">
                  {view.searchHistory.slice(-3).map((entry) => (
                    <p key={`${entry.round}-${entry.target}`}>
                      第 {entry.round} 轮 {entry.target}：
                      {entry.result === "hot" ? "热" : "冷"}
                    </p>
                  ))}
                </div>
              ) : null}
            </section>
          )}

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
        </div>
      </section>
    </main>
  );
}
