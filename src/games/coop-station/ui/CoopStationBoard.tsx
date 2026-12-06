"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { CoopStationView } from "../rules/types";
import {
  acceptGameSnapshot,
  classifyGameSseProbe,
  parseGameReady,
} from "@/games/shared/game-sse-sync";
import {
  connectionIssueMessage,
  connectionPhaseLabel,
  type ConnectionPhase,
} from "@/components/rooms/connection-feedback";
import { useNetworkStatus } from "@/components/rooms/use-network-status";
import { fetchWrite } from "@/components/rooms/write-request";
import { FOCUS_RING } from "@/components/focus-ring";
import { GameForfeitButton } from "@/games/shared/GameForfeitButton";
import { CoopBoard } from "./CoopBoard";
import { CoopActionPanel } from "./CoopActionPanel";
import { CoopCluePanel } from "./CoopCluePanel";
import { CoopOutcome } from "./CoopOutcome";

interface GamePlayerDto {
  seat: number;
  displayName: string;
  isAnonymous: boolean;
}

interface GameDto {
  gameId: string;
  gameName: string;
  gameType: string;
  roomCode: string | null;
  status: "ACTIVE" | "FINISHED";
  revision: number;
  phase: string;
  finished: boolean;
  selfSeat: number;
  players: GamePlayerDto[];
  view: CoopStationView;
  outcome: { winnerSeats: number[]; reason: string } | null;
}

interface ApiEnvelope<T> {
  ok: boolean;
  data?: T;
  error?: { message?: string; code?: string };
}

type Connection =
  | "connecting"
  | "online"
  | "reconnecting"
  | "closed"
  | "forbidden"
  | "rate-limited"
  | "unavailable";

async function readError(response: Response): Promise<string> {
  const payload = (await response.json().catch(() => null)) as
    | ApiEnvelope<unknown>
    | null;
  return payload?.error?.message ?? "操作失败，请重试";
}

export function CoopStationBoard({ gameId }: { gameId: string }) {
  const router = useRouter();
  const [game, setGame] = useState<GameDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [acting, setActing] = useState<string | null>(null);
  const [actionUncertain, setActionUncertain] = useState(false);
  const [connection, setConnection] = useState<Connection>("connecting");
  const isOnline = useNetworkStatus();
  const hasGame = game !== null;
  const gameFinished =
    Boolean(game?.finished) || Boolean(game?.view.finished) || connection === "closed";

  const revisionRef = useRef<number | null>(null);
  const reconcileRef = useRef<Promise<boolean> | null>(null);
  const fatalRef = useRef(false);
  const connectionBlockedRef = useRef(false);

  const refresh = useCallback(async (): Promise<boolean> => {
    try {
      const response = await fetch(`/api/games/${encodeURIComponent(gameId)}`, {
        cache: "no-store",
      });
      if (!response.ok) {
        if (response.status === 401) {
          router.push("/enter");
          return false;
        }
        if (response.status === 403 || response.status === 404) {
          revisionRef.current = null;
          setGame(null);
          setError(await readError(response));
          return false;
        }
        setError(await readError(response));
        return false;
      }
      const payload = (await response.json()) as ApiEnvelope<{ game: GameDto }>;
      const incoming = payload.data?.game;
      if (incoming) {
        if (
          revisionRef.current !== null &&
          incoming.revision < revisionRef.current
        ) {
          return true;
        }
        revisionRef.current = incoming.revision;
        setGame((current) => acceptGameSnapshot(current, incoming));
        setError("");
        return true;
      }
      return false;
    } catch {
      setError(
        typeof navigator !== "undefined" && !navigator.onLine
          ? "网络已断开，请恢复后重试。"
          : "网络异常，请稍后重试。",
      );
      return false;
    }
  }, [gameId, router]);

  const reconcile = useCallback((): Promise<boolean> => {
    if (reconcileRef.current) return reconcileRef.current;
    const run = refresh()
      .catch(() => false)
      .finally(() => {
        reconcileRef.current = null;
      });
    reconcileRef.current = run;
    return run;
  }, [refresh]);

  const confirmAction = useCallback(async () => {
    const confirmed = await reconcile();
    if (confirmed) {
      setActionUncertain(false);
      setError("");
    }
  }, [reconcile]);

  const classifyGameAccess = useCallback(async () => {
    try {
      const response = await fetch(`/api/games/${encodeURIComponent(gameId)}`, {
        cache: "no-store",
      });
      return classifyGameSseProbe(response.status);
    } catch {
      return "unavailable" as const;
    }
  }, [gameId]);

  const handleSseFailure = useCallback(
    async (source: EventSource) => {
      if (fatalRef.current) return;
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        setConnection("reconnecting");
        return;
      }
      fatalRef.current = true;
      source.close();
      setConnection("unavailable");

      const failure = await classifyGameAccess();
      if (failure === "unauthenticated") {
        router.push("/enter");
        return;
      }
      if (failure === "forbidden") {
        revisionRef.current = null;
        setGame(null);
        setConnection("forbidden");
        setError("你不是该对局玩家，或已失去访问权限。");
        return;
      }
      if (failure === "rate-limited") {
        setConnection("rate-limited");
        return;
      }
      setConnection("unavailable");
      void reconcile();
    },
    [classifyGameAccess, reconcile, router],
  );

  useEffect(() => {
    connectionBlockedRef.current =
      connection === "forbidden" ||
      connection === "rate-limited" ||
      connection === "unavailable";
  }, [connection]);

  useEffect(() => {
    let active = true;
    revisionRef.current = null;
    fatalRef.current = false;
    connectionBlockedRef.current = false;
    void (async () => {
      setLoading(true);
      setGame(null);
      setConnection("connecting");
      setActionUncertain(false);
      await refresh();
      if (active) setLoading(false);
    })();
    return () => {
      active = false;
    };
  }, [refresh]);

  useEffect(() => {
    if (
      !isOnline ||
      connectionBlockedRef.current ||
      !hasGame ||
      gameFinished
    ) {
      return;
    }

    let closed = false;
    fatalRef.current = false;
    const source = new EventSource(
      `/api/games/${encodeURIComponent(gameId)}/stream`,
    );
    const update = () => {
      void reconcile();
    };

    source.onopen = () => {
      if (closed) return;
      setConnection("online");
      void reconcile();
    };
    source.onerror = () => {
      if (closed || fatalRef.current) return;
      if (source.readyState === EventSource.CLOSED) {
        void handleSseFailure(source);
        return;
      }
      setConnection("reconnecting");
    };
    source.addEventListener("ready", (event) => {
      if (closed) return;
      setConnection("online");

      const ready = parseGameReady(event.data);
      if (ready?.revision !== undefined) {
        revisionRef.current =
          revisionRef.current === null
            ? ready.revision
            : Math.max(revisionRef.current, ready.revision);
      }

      if (ready?.finished === true || ready?.status === "FINISHED") {
        closed = true;
        fatalRef.current = true;
        setConnection("closed");
        source.close();
        void reconcile();
        return;
      }
      void reconcile();
    });
    source.addEventListener("game.updated", update);

    return () => {
      closed = true;
      source.close();
    };
  }, [
    isOnline,
    gameFinished,
    gameId,
    hasGame,
    reconcile,
    handleSseFailure,
  ]);

  useEffect(() => {
    if (!hasGame || gameFinished) return;
    const onVisible = () => {
      if (document.visibilityState === "visible") void reconcile();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [gameFinished, hasGame, reconcile]);

  const sendAction = useCallback(
    async (
      type: string,
      payload: Record<string, unknown>,
      key: string = type,
    ) => {
      if (!game || gameFinished || acting !== null || actionUncertain) return;
      if (!isOnline) {
        setError("网络已断开，恢复后再操作。");
        return;
      }
      if (game.view.turnSeat !== game.selfSeat) {
        setError("还没有轮到你行动。");
        return;
      }

      setActing(key);
      setError("");
      try {
        const response = await fetchWrite(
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
        if (!response.ok) {
          setError(await readError(response));
          await refresh();
          return;
        }
        await refresh();
      } catch {
        setActionUncertain(true);
        setError("行动结果未知，请点「刷新」确认后再操作。");
      } finally {
        setActing(null);
      }
    },
    [game, gameFinished, acting, actionUncertain, isOnline, gameId, refresh],
  );

  if (loading) {
    return (
      <main className="mx-auto flex min-h-screen max-w-5xl items-center justify-center px-6">
        <p className="text-[15px] text-ink-muted">正在载入对局…</p>
      </main>
    );
  }

  if (!game) {
    return (
      <main className="mx-auto flex min-h-screen max-w-xl flex-col items-center justify-center px-6 text-center">
        <h1 className="text-3xl font-semibold text-ink">对局不可用</h1>
        <p className="mt-3 text-[15px] text-ink-muted">
          {!isOnline
            ? "网络已断开，恢复后请重试。"
            : error || "对局不存在，或你不是该对局玩家。"}
        </p>
        <Link
          href="/rooms"
          className={`mt-8 min-h-11 rounded-full border border-brand/30 bg-brand/10 px-5 text-[15px] leading-[44px] text-brand ${FOCUS_RING}`}
        >
          返回房间入口
        </Link>
      </main>
    );
  }

  const view = game.view;
  const playersBySeat = new Map(
    game.players.map((player) => [player.seat, player]),
  );
  const playerName = (seat: number) =>
    playersBySeat.get(seat)?.displayName ?? `座位 ${seat + 1}`;
  const self = playersBySeat.get(game.selfSeat);
  const currentPlayer =
    view.turnSeat === null ? null : playersBySeat.get(view.turnSeat);
  const yourTurn = !gameFinished && view.turnSeat === game.selfSeat;
  const canAct =
    yourTurn && acting === null && !actionUncertain && isOnline;
  const canReveal = canAct && !view.hasRevealedThisRound;
  const revealing =
    acting !== null && acting.startsWith("reveal:")
      ? acting.slice("reveal:".length)
      : null;

  const statusText = gameFinished
    ? "对局已结束"
    : yourTurn
      ? "轮到你行动"
      : currentPlayer
        ? `等待 ${currentPlayer.displayName}`
        : "等待其他玩家";

  const connectionPhase: ConnectionPhase = gameFinished
    ? "closed"
    : !isOnline
      ? "offline"
      : connection;
  const connectionText = connectionPhaseLabel(connectionPhase);
  const issueMessage =
    !gameFinished &&
    (connection === "rate-limited" || connection === "unavailable")
      ? connectionIssueMessage(connection)
      : null;

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-6xl flex-col px-5 py-6 sm:px-8">
      <header className="border-b border-line pb-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            href={game.roomCode ? `/rooms/${game.roomCode}` : "/rooms"}
            className={`inline-flex min-h-11 items-center text-sm text-ink-muted hover:text-brand ${FOCUS_RING}`}
          >
            {game.roomCode ? "← 返回房间" : "← 返回大厅"}
          </Link>
          <span className="rounded-full border border-line px-3 py-1.5 text-xs text-ink-muted">
            {connectionText}
          </span>
        </div>
        <div className="mt-3 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs tracking-[0.25em] text-brand">
              CO-OP · ASYMMETRIC INFORMATION
            </p>
            <h1 className="mt-2 font-display text-3xl font-semibold text-ink sm:text-4xl">
              {game.gameName}
            </h1>
            <p className="mt-2 text-[15px] text-ink-muted">
              你是 {self?.displayName ?? `座位 ${game.selfSeat + 1}`} · 第{" "}
              {view.round}/{view.totalRounds} 回合 · 压力 {view.pressure}/
              {view.maxPressure} · {statusText}
            </p>
            {view.nextFaultRound !== null ? (
              <p className="mt-1 text-[13px] text-ink-muted">
                下一次故障：第 {view.nextFaultRound} 回合结束（压力 +1、泄漏、模块旋转）
              </p>
            ) : view.phase === "playing" ? (
              <p className="mt-1 text-[13px] text-ink-muted">
                本局不再触发故障；第 {view.totalRounds} 回合结束判定目标。
              </p>
            ) : null}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void confirmAction()}
              className={`min-h-11 rounded-full border border-line px-4 text-[15px] text-ink-muted hover:text-brand ${FOCUS_RING}`}
            >
              刷新
            </button>
            <GameForfeitButton
              gameId={game.gameId}
              roomCode={game.roomCode}
              finished={gameFinished}
              cooperative
              playerCount={game.players.length}
            />
          </div>
        </div>
      </header>

      {!isOnline ? (
        <p
          role="status"
          className="mt-4 rounded-xl border border-line bg-surface px-4 py-3 text-[15px] text-ink-muted"
        >
          网络已断开。恢复后会自动重新同步；写操作不会自动重试。
        </p>
      ) : null}
      {issueMessage ? (
        <p
          role="status"
          className="mt-4 rounded-xl border border-brand/30 bg-brand/10 px-4 py-3 text-[15px] text-brand"
        >
          {issueMessage}
        </p>
      ) : null}
      {actionUncertain && !gameFinished ? (
        <div
          role="alert"
          aria-atomic="true"
          className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-danger/30 bg-danger/5 px-4 py-3 text-[15px] text-danger"
        >
          <span>行动结果未知，请点「刷新」确认后再操作。</span>
          <button
            type="button"
            onClick={() => void confirmAction()}
            disabled={!isOnline}
            className={`min-h-11 rounded-full border border-danger/40 px-4 text-[15px] text-danger ${FOCUS_RING} disabled:opacity-60`}
          >
            刷新确认
          </button>
        </div>
      ) : null}
      {error && !actionUncertain ? (
        <p
          role="alert"
          aria-atomic="true"
          className="mt-4 rounded-xl border border-danger/30 bg-danger/5 px-4 py-3 text-[15px] text-danger"
        >
          {error} 可以点「刷新」重新同步。
        </p>
      ) : null}

      {gameFinished ? (
        <div className="mt-5 space-y-5">
          <CoopOutcome
            view={view}
            gameId={game.gameId}
            roomCode={game.roomCode}
            playerName={playerName}
          />
          <CoopBoard view={view} />
        </div>
      ) : (
        <div className="mt-5 grid flex-1 gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
          <div className="space-y-5">
            <CoopBoard view={view} />
            <CoopActionPanel
              view={view}
              canAct={canAct}
              acting={acting}
              onAction={(type, payload) => void sendAction(type, payload)}
            />
            <CoopCluePanel
              view={view}
              canReveal={canReveal}
              revealing={revealing}
              onReveal={(clueId) =>
                void sendAction("reveal", { clueId }, `reveal:${clueId}`)
              }
              playerName={playerName}
            />
          </div>

          <aside className="space-y-5">
            <section className="rounded-2xl border border-line bg-surface p-4">
              <h2 className="text-2xl font-medium text-ink">回合状态</h2>
              <p className="mt-2 text-[15px] text-ink">
                {yourTurn
                  ? "轮到你：可先公开 1 条线索，再执行 1 个棋盘行动。"
                  : statusText}
              </p>
              <div className="mt-3 grid grid-cols-2 gap-2 text-[13px] text-ink-muted">
                <p className="rounded-xl bg-surface-raised px-3 py-2">
                  回合
                  <span className="mt-1 block text-lg text-brand">
                    {view.round}/{view.totalRounds}
                  </span>
                </p>
                <p className="rounded-xl bg-surface-raised px-3 py-2">
                  压力
                  <span className="mt-1 block text-lg text-brand">
                    {view.pressure}/{view.maxPressure}
                  </span>
                </p>
                <p className="rounded-xl bg-surface-raised px-3 py-2">
                  故障
                  <span className="mt-1 block text-lg text-brand">
                    {view.faults}
                  </span>
                </p>
                <p className="rounded-xl bg-surface-raised px-3 py-2">
                  尚未公开
                  <span className="mt-1 block text-lg text-brand">
                    {view.clueCounts.reduce(
                      (total, item) => total + item.unshared,
                      0,
                    )}
                  </span>
                </p>
              </div>
              <p className="mt-3 text-[12px] leading-5 text-ink-muted">
                每回合起始座位后移一格；故障在偶数回合结束触发，压力到 3
                立即失败。
              </p>
            </section>

            <section className="rounded-2xl border border-line bg-surface p-4">
              <h2 className="text-2xl font-medium text-ink">安装授权</h2>
              <ul className="mt-2 space-y-2">
                {view.authorities.map((authority) => (
                  <li
                    key={authority.seat}
                    className="flex items-center justify-between gap-2 text-[13px] text-ink-muted"
                  >
                    <span>{playerName(authority.seat)}</span>
                    <span className="rounded-full bg-brand/10 px-2 py-1 text-brand">
                      {authority.modules.join(" / ")}
                    </span>
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-[12px] leading-5 text-ink-muted">
                从货舱安装必须由授权玩家执行；迁移已安装模块不要求授权。
              </p>
            </section>

            <section className="rounded-2xl border border-line bg-surface p-4">
              <h2 className="text-2xl font-medium text-ink">玩家</h2>
              <ul className="mt-2 space-y-2">
                {game.players.map((player) => {
                  const counts = view.clueCounts.find(
                    (item) => item.seat === player.seat,
                  );
                  return (
                    <li
                      key={player.seat}
                      className="rounded-xl bg-surface-raised px-3 py-2 text-[13px] text-ink-muted"
                    >
                      <span className="text-ink">
                        {player.displayName}
                        {player.seat === game.selfSeat ? "（你）" : ""}
                      </span>
                      <span className="mt-0.5 block">
                        座位 {player.seat + 1} · {counts?.unshared ?? 0} 条未公开
                        / {counts?.total ?? 0} 条
                      </span>
                    </li>
                  );
                })}
              </ul>
            </section>

            <section className="rounded-2xl border border-line bg-surface p-4">
              <h2 className="text-2xl font-medium text-ink">规则</h2>
              <ul className="mt-2 space-y-1.5 text-[13px] leading-5 text-ink-muted">
                <li>· 3 个目标区，每个区需要 1 个模块、1 个接口格和正确朝向。</li>
                <li>· 每人每回合 1 个棋盘行动；公开线索免费，每回合最多 1 条。</li>
                <li>· 模块安装权拆分；从货舱安装必须由授权玩家执行。</li>
                <li>· 偶数回合结束触发故障：压力 +1、泄漏、已安装模块旋转。</li>
                <li>· 需要撑过第 6 回合；第 6 回合故障前压力过高会立即失败，必要时提前维修。</li>
                <li>· 压力到 3 或 8 回合结束未完成全部目标则失败。</li>
              </ul>
            </section>

            <section className="rounded-2xl border border-line bg-surface p-4">
              <h2 className="text-2xl font-medium text-ink">公开动态</h2>
              <ul className="mt-2 space-y-1.5 text-[13px] leading-5 text-ink-muted">
                {view.log.slice(-8).map((line, index) => (
                  <li key={`${index}-${line}`}>{line}</li>
                ))}
              </ul>
            </section>
          </aside>
        </div>
      )}
    </main>
  );
}
