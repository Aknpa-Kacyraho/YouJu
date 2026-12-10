"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  ARTILLERY_MAX_FORTIFY,
  type ArtilleryAmmoType,
  type ArtilleryView,
} from "../rules/types";
import { ARTILLERY_AMMO_LABEL } from "../rules/actions";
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
  view: ArtilleryView;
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

const COLORS = ["#c9a46a", "#c2544d", "#3fa6a0", "#4fae86"] as const;

function seatColor(view: ArtilleryView, seat: number): string {
  const index = view.seatOrder.indexOf(seat);
  return COLORS[index >= 0 ? index % COLORS.length : 0]!;
}

function seatLabel(view: ArtilleryView, seat: number): string {
  const index = view.seatOrder.indexOf(seat);
  return ["金方", "红方", "青方", "绿方"][index] ?? "玩家";
}

async function readError(response: Response): Promise<string> {
  const payload = (await response.json().catch(() => null)) as
    | ApiEnvelope<unknown>
    | null;
  return payload?.error?.message ?? "操作失败，请重试";
}

export function ArtilleryBoard({ gameId }: { gameId: string }) {
  const [game, setGame] = useState<GameDto | null>(null);
  const [angle, setAngle] = useState<number | null>(null);
  const [power, setPower] = useState<number | null>(null);
  const [ammo, setAmmo] = useState<ArtilleryAmmoType>("standard");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [building, setBuilding] = useState(false);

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

  const myTank = view?.tanks.find((tank) => tank.seat === game?.selfSeat);
  const myTurn =
    Boolean(game && view && myTank) &&
    !finished &&
    view?.currentSeat === game?.selfSeat &&
    (myTank?.hp ?? 0) > 0;
  const effectiveAngle =
    angle ?? (myTank && myTank.x > 50 ? 135 : 45);
  const effectivePower = power ?? 40;
  const winnerSeats = resolveWinnerSeats(
    view?.winnerSeats ?? [],
    game?.winnerSeats ?? game?.outcome?.winnerSeats,
  );
  const winnerNames = winnerSeats.map((seat) =>
    seat === game?.selfSeat
      ? "你"
      : (game?.players.find((player) => player.seat === seat)
          ?.displayName ??
        (view ? seatLabel(view, seat) : "对手")),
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
  const damageText = view?.lastShot?.damages.length
    ? view.lastShot.damages
        .map((damage) => {
          const name =
            game?.players.find((player) => player.seat === damage.seat)
              ?.displayName ?? `座位 ${damage.seat + 1}`;
          const parts: string[] = [];
          if (damage.amount > 0) parts.push(`HP -${damage.amount}`);
          if (damage.fortify > 0) parts.push(`工事 -${damage.fortify}`);
          return `${name} ${parts.join(" / ")}`;
        })
        .join("，")
    : "未命中";

  async function fire() {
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
            type: "fire",
            payload: {
              angle: effectiveAngle,
              power: effectivePower,
              ammo,
            },
          }),
        },
      );
      if (!response.ok) {
        setError(await readError(response));
      } else {
        setAngle(null);
        setPower(null);
        setNotice("");
        if (ammo !== "standard") setAmmo("standard");
        await refresh();
      }
    } catch {
      setError("网络异常，请稍后重试。");
    } finally {
      setSubmitting(false);
    }
  }

  async function build() {
    if (!game || !view || !myTurn || building) return;
    setBuilding(true);
    setError("");
    try {
      const response = await fetch(
        `/api/games/${encodeURIComponent(gameId)}/actions`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            actionId: crypto.randomUUID(),
            type: "build",
            payload: {},
          }),
        },
      );
      if (!response.ok) {
        setError(await readError(response));
      } else {
        setNotice("工事已修复。");
        await refresh();
      }
    } catch {
      setError("网络异常，请稍后重试。");
    } finally {
      setBuilding(false);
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

  const terrainPoints = view.terrain
    .map((height, x) => `${x},${height}`)
    .join(" ");
  const pathPoints = view.lastShot
    ? view.lastShot.path.map((point) => `${point.x},${point.y}`).join(" ")
    : "";
  const myMuzzle = myTank
    ? { x: myTank.x, y: myTank.y - 4 }
    : null;
  const aimEnd = myMuzzle
    ? {
        x:
          myMuzzle.x +
          Math.cos((effectiveAngle * Math.PI) / 180) * 8,
        y:
          myMuzzle.y -
          Math.sin((effectiveAngle * Math.PI) / 180) * 8,
      }
    : null;
  const turnLabel = myTurn
    ? "轮到你开炮"
    : finished
      ? "对局已结束"
      : "等待对手开炮";

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-3xl flex-col gap-6 px-3 py-6 sm:px-8">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link href="/rooms" className="text-sm text-ink-muted hover:text-brand">
            ← 返回房间
          </Link>
          <p className="mt-3 text-xs tracking-[0.25em] text-brand">ARTILLERY</p>
          <h1 className="mt-2 font-display text-3xl font-semibold text-ink">
            炮术
          </h1>
          <p className="mt-2 text-[15px] text-ink-muted">
            你执{myTank ? seatLabel(view, game.selfSeat) : "未知"} · {turnLabel}
          </p>
        </div>
        <div className="flex w-full justify-end sm:w-auto">
          <GameForfeitButton
            gameId={gameId}
            roomCode={game.roomCode}
            finished={finished}
            playerCount={game.players.length}
            practice={false}
          />
        </div>
      </header>

      <section className="grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3">
        {view.tanks.map((tank) => {
          const active = !finished && view.currentSeat === tank.seat;
          const dead = tank.hp <= 0;
          return (
            <div
              key={tank.seat}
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
                    className="size-3 rounded-full"
                    style={{ backgroundColor: seatColor(view, tank.seat) }}
                  />
                  <span className="truncate">
                    {seatLabel(view, tank.seat)}
                  </span>
                </span>
                <span className="text-right leading-tight">
                  <span className="block text-lg font-semibold tabular-nums text-ink">
                    {tank.hp}
                  </span>
                  <span className="block text-[10px] tabular-nums text-islands">
                    工事 {tank.fortify}
                  </span>
                </span>
              </div>
              <p className="mt-0.5 truncate text-[11px] text-ink-muted">
                {tank.seat === game.selfSeat
                  ? "你"
                  : (game.players.find((player) => player.seat === tank.seat)
                      ?.displayName ?? "对手")}
                {dead ? " · 已击毁" : active ? " · 当前回合" : ""}
              </p>
            </div>
          );
        })}
      </section>

      <section className="rounded-3xl border border-line bg-surface p-2 sm:p-4">
        <div className="overflow-hidden rounded-2xl border border-[#0b2a25] bg-[#0f2f29]">
          <svg
            viewBox="0 0 100 60"
            role="img"
            aria-label="炮术战场"
            className="h-auto w-full"
          >
            <polygon
              points={`0,60 ${terrainPoints} 100,60`}
              fill="#16473f"
            />
            <polyline
              points={terrainPoints}
              fill="none"
              stroke="#2a6a5e"
              strokeWidth="0.8"
            />

            {pathPoints ? (
              <g key={`trace-${game.revision}`}>
                <polyline
                  points={pathPoints}
                  fill="none"
                  stroke="#e6c17a"
                  strokeWidth="0.7"
                  pathLength={1}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="artillery-trace"
                />
              </g>
            ) : null}

            {view.lastShot ? (
              <g key={`blast-${game.revision}`} pointerEvents="none">
                <circle
                  cx={view.lastShot.explosion.x}
                  cy={view.lastShot.explosion.y}
                  r="2.6"
                  fill="#ffd7a0"
                  className="artillery-flash"
                />
                <circle
                  cx={view.lastShot.explosion.x}
                  cy={view.lastShot.explosion.y}
                  r="6"
                  fill="none"
                  stroke="#e05b5b"
                  strokeWidth="0.9"
                  className="artillery-blast"
                />
                <circle
                  cx={view.lastShot.explosion.x}
                  cy={view.lastShot.explosion.y}
                  r="1.3"
                  fill="#e05b5b"
                  opacity="0.9"
                />
                {view.lastShot.damages.map((damage, index) => (
                  <text
                    key={damage.seat}
                    x={view.lastShot!.explosion.x}
                    y={view.lastShot!.explosion.y - 5 - index * 3.4}
                    textAnchor="middle"
                    fontSize="3.4"
                    fontWeight="700"
                    fill="#ffd7a0"
                    className="artillery-damage"
                  >
                    -{damage.amount + damage.fortify}
                  </text>
                ))}
              </g>
            ) : null}

            {view.tanks.map((tank) => {
              const color = seatColor(view, tank.seat);
              const dead = tank.hp <= 0;
              const active = !finished && view.currentSeat === tank.seat;
              const hpWidth = (tank.hp / 100) * 8;
              return (
                <g key={tank.seat} opacity={dead ? 0.45 : 1}>
                  <rect
                    x={tank.x - 2.5}
                    y={tank.y - 4}
                    width="5"
                    height="4"
                    rx="1"
                    fill={dead ? "#56616d" : color}
                    stroke={active ? "#e6edf3" : "#0b2a25"}
                    strokeWidth={active ? "0.7" : "0.3"}
                  />
                  <line
                    x1={tank.x}
                    y1={tank.y - 3.5}
                    x2={tank.x + (tank.x < 50 ? 2.4 : -2.4)}
                    y2={tank.y - 5.2}
                    stroke={dead ? "#56616d" : color}
                    strokeWidth="0.8"
                  />
                  <rect
                    x={tank.x - 4}
                    y={tank.y - 9.6}
                    width="8"
                    height="0.9"
                    rx="0.45"
                    fill="#0b2a25"
                  />
                  <rect
                    x={tank.x - 4}
                    y={tank.y - 9.6}
                    width={(tank.fortify / ARTILLERY_MAX_FORTIFY) * 8}
                    height="0.9"
                    rx="0.45"
                    fill="#3fa6a0"
                  />
                  <rect
                    x={tank.x - 4}
                    y={tank.y - 8}
                    width="8"
                    height="1.2"
                    rx="0.6"
                    fill="#0b2a25"
                  />
                  <rect
                    x={tank.x - 4}
                    y={tank.y - 8}
                    width={hpWidth}
                    height="1.2"
                    rx="0.6"
                    fill={dead ? "#56616d" : "#4fae86"}
                  />
                  {dead ? (
                    <text
                      x={tank.x}
                      y={tank.y - 3}
                      textAnchor="middle"
                      fontSize="3"
                      fill="#e6edf3"
                    >
                      ×
                    </text>
                  ) : null}
                </g>
              );
            })}

            {myTurn && myMuzzle && aimEnd ? (
              <line
                x1={myMuzzle.x}
                y1={myMuzzle.y}
                x2={aimEnd.x}
                y2={aimEnd.y}
                stroke="#e6edf3"
                strokeWidth="0.7"
                strokeDasharray="1.2 1"
              />
            ) : null}
          </svg>
        </div>
      </section>

      <section className="rounded-2xl border border-line bg-surface p-4 sm:p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2 text-[13px] text-ink-muted">
          <span>
            第 {Math.min(view.shotCount + 1, view.maxShots)} /{" "}
            {view.maxShots} 发
          </span>
          <span>
            {view.lastShot
              ? `上一发：${seatLabel(view, view.lastShot.seat)} · ${ARTILLERY_AMMO_LABEL[view.lastShot.ammo]} · ${view.lastShot.angle}° / ${view.lastShot.power}`
              : "还没有开炮"}
          </span>
        </div>

        <div className="mt-3 grid gap-4 sm:grid-cols-2">
          <label className="block text-[13px] text-ink-muted">
            <span className="flex items-center justify-between">
              角度
              <span className="tabular-nums text-ink">
                {effectiveAngle}°
              </span>
            </span>
            <input
              type="range"
              min={0}
              max={180}
              step={1}
              value={effectiveAngle}
              onChange={(event) => setAngle(Number(event.target.value))}
              disabled={!myTurn || submitting}
              className="mt-2 min-h-11 w-full accent-brand"
              aria-label="炮口角度"
            />
          </label>
          <label className="block text-[13px] text-ink-muted">
            <span className="flex items-center justify-between">
              力度
              <span className="tabular-nums text-ink">
                {effectivePower}
              </span>
            </span>
            <input
              type="range"
              min={10}
              max={100}
              step={1}
              value={effectivePower}
              onChange={(event) => setPower(Number(event.target.value))}
              disabled={!myTurn || submitting}
              className="mt-2 min-h-11 w-full accent-brand"
              aria-label="开炮力度"
            />
          </label>
        </div>

        <div className="mt-3">
          <p className="text-[13px] text-ink-muted">弹药</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {(["standard", "heavy", "digger"] as const).map((type) => {
              const stock =
                type === "standard" ? null : (myTank?.ammo[type] ?? 0);
              const disabled =
                !myTurn ||
                submitting ||
                building ||
                (stock !== null && stock <= 0);
              return (
                <button
                  key={type}
                  type="button"
                  onClick={() => setAmmo(type)}
                  aria-pressed={ammo === type}
                  disabled={disabled}
                  className={`min-h-11 rounded-full border px-4 text-[13px] disabled:opacity-40 ${
                    ammo === type
                      ? "border-brand bg-brand/15 text-brand"
                      : "border-line text-ink-muted hover:border-brand/40 hover:text-brand"
                  } ${FOCUS_RING}`}
                >
                  {ARTILLERY_AMMO_LABEL[type]}
                  {stock !== null ? ` × ${stock}` : ""}
                </button>
              );
            })}
          </div>
          <p className="mt-1 text-[12px] leading-5 text-ink-muted">
            重弹：大范围高伤。钻地弹：无视工事，炸出深坑。标准弹不单独计数。
          </p>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => void fire()}
            disabled={!myTurn || submitting || building}
            className={`min-h-11 rounded-full border border-brand/50 bg-brand/15 px-6 text-[15px] text-brand disabled:opacity-50 ${FOCUS_RING}`}
          >
            {submitting ? "开炮中…" : "开炮"}
          </button>
          {myTurn &&
          myTank &&
          myTank.canBuild &&
          myTank.fortify < ARTILLERY_MAX_FORTIFY ? (
            <button
              type="button"
              onClick={() => void build()}
              disabled={building || submitting}
              className={`min-h-11 rounded-full border border-islands/50 bg-islands/10 px-5 text-[14px] text-islands disabled:opacity-50 ${FOCUS_RING}`}
            >
              {building
                ? "修筑中…"
                : `修筑工事 +${ARTILLERY_MAX_FORTIFY - myTank.fortify}`}
            </button>
          ) : null}
          <p className="text-[13px] text-ink-muted">
            {notice
              ? notice
              : view.lastShot
                ? `爆炸结果：${damageText}`
                : "0° 向右，90° 向上，180° 向左；允许自伤。"}
          </p>
        </div>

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
        ) : null}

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
