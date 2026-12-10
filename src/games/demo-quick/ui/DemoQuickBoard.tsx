"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { DemoQuickView } from "../rules/state";
import {
  acceptGameSnapshot,
  classifyGameSseProbe,
  parseGameReady,
} from "./game-sse-sync";
import {
  connectionIssueMessage,
  connectionPhaseLabel,
  type ConnectionPhase,
} from "@/components/rooms/connection-feedback";
import { useNetworkStatus } from "@/components/rooms/use-network-status";
import { fetchWrite } from "@/components/rooms/write-request";
import { FOCUS_RING } from "@/components/focus-ring";
import { GameForfeitButton } from "@/games/shared/GameForfeitButton";

interface GamePlayerDto {
  seat: number;
  displayName: string;
  isAnonymous: boolean;
}

interface OutcomeDto {
  winnerSeats: number[];
  reason: string;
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
  view: DemoQuickView;
  outcome: OutcomeDto | null;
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

const CONTROL_TRANSITION =
  "transition-[color,background-color,border-color,text-decoration-color,fill,stroke,opacity,box-shadow,transform,translate,scale,rotate,filter,backdrop-filter]";

async function readError(response: Response): Promise<string> {
  const payload = (await response.json().catch(() => null)) as
    | ApiEnvelope<unknown>
    | null;
  return payload?.error?.message ?? "操作失败，请重试";
}

export function DemoQuickBoard({ gameId }: { gameId: string }) {
  const router = useRouter();
  const [game, setGame] = useState<GameDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [acting, setActing] = useState<number | null>(null);
  const [actionUncertain, setActionUncertain] = useState(false);
  const [connection, setConnection] = useState<Connection>("connecting");
  const isOnline = useNetworkStatus();
  const hasGame = game !== null;
  const gameFinished = Boolean(game?.finished) || connection === "closed";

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
        // 单调守卫：旧 GET 响应不能覆盖较新的 revision。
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

  /** onopen/ready/visibilitychange/手动刷新共用，避免重复 GET。 */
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
      // 离线导致的断开不是 Session/权限错误，交给网络恢复流程处理。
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
      // 若对局已结束但 game.updated 丢失，这次对账能补回终止态。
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
    // 离线时关闭当前 SSE；恢复后重新建连并走 onopen/ready 对账。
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
      // 重连后必须重新拉投影，不能只更新连接文案。
      void reconcile();
    };
    source.onerror = () => {
      if (closed || fatalRef.current) return;
      // EventSource 只有网络错误会自动重连；非 200 会 CLOSED 且不再重连。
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
      // 无论版本是否连续都做一次对账；revision 守卫会拒绝更旧的响应。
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

  async function playCard(card: number) {
    if (!game || gameFinished || acting !== null || actionUncertain) return;
    if (!isOnline || game.view.turnSeat !== game.selfSeat) return;

    setActing(card);
    setError("");
    try {
      const response = await fetchWrite(
        `/api/games/${encodeURIComponent(gameId)}/actions`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            actionId: crypto.randomUUID(),
            type: "play",
            payload: { card },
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
      // 服务端可能已应用该动作；不自动重发，要求用户刷新确认。
      setActionUncertain(true);
      setError("出牌结果未知，请点「刷新」确认后再操作。");
    } finally {
      setActing(null);
    }
  }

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
  const self = playersBySeat.get(game.selfSeat);
  const current = view.turnSeat === null
    ? null
    : playersBySeat.get(view.turnSeat);
  const yourTurn =
    !gameFinished &&
    view.turnSeat === game.selfSeat &&
    view.yourPendingCard === null;
  const canPlay =
    yourTurn && acting === null && !actionUncertain && isOnline;
  const hand = [...view.yourHand].sort((left, right) => right - left);
  const winnerNames =
    game.outcome?.winnerSeats
      .map((seat) => playersBySeat.get(seat)?.displayName ?? `座位 ${seat + 1}`)
      .join("、") ?? "";
  const latestRevealed =
    view.revealed.length > 0
      ? view.revealed[view.revealed.length - 1] ?? null
      : null;
  const latestRevealSummary = latestRevealed
    ? `第 ${latestRevealed.round} 轮已揭晓：座位 ${latestRevealed.winnerSeat + 1}（${
        playersBySeat.get(latestRevealed.winnerSeat)?.displayName ?? "玩家"
      }）以 ${latestRevealed.winningCard} 点获胜。`
    : "";
  const statusText = gameFinished
    ? "对局已结束"
    : yourTurn
      ? "轮到你出牌"
      : current
        ? `等待 ${current.displayName} 出牌`
        : "等待其他玩家出牌";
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
              DEMO · 规则实验 · QUICK GAME
            </p>
            <h1 className="mt-2 font-display text-3xl font-semibold text-ink sm:text-4xl">
              {game.gameName}
            </h1>
            <p className="mt-2 text-[15px] text-ink-muted">
              你是 {self?.displayName ?? `座位 ${game.selfSeat + 1}`} · 座位{" "}
              {game.selfSeat + 1} · 第 {view.round}/{view.totalRounds} 轮 ·{" "}
              {statusText}
            </p>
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
          <span>出牌结果未知，请点「刷新」确认后再操作。</span>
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
        <>
          <section
            role="status"
            aria-atomic="true"
            className="mt-4 rounded-2xl border border-brand/30 bg-brand/10 px-5 py-4"
          >
            <h2 className="text-2xl font-medium text-ink">
              {winnerNames ? `${winnerNames} 获胜` : "对局已结束"}
            </h2>
            <p className="mt-1 text-[15px] text-ink-muted">
              {game.outcome?.reason
                ? `${game.outcome.reason} · 三局暗牌已全部揭晓。`
                : "结果以「已揭晓」与「计分」为准。"}
            </p>
          </section>
          <div className="mt-3 flex flex-wrap gap-2">
            <Link
              href={game.roomCode ? `/rooms/${game.roomCode}` : "/rooms"}
              className={`inline-flex min-h-11 items-center rounded-full border border-brand/40 bg-brand/10 px-5 text-[15px] text-brand ${FOCUS_RING}`}
            >
              {game.roomCode ? "返回房间，再来一局" : "返回大厅"}
            </Link>
            <Link
              href={`/feedback?gameType=${encodeURIComponent(
                game.gameType,
              )}&gameId=${encodeURIComponent(game.gameId)}${
                game.roomCode
                  ? `&roomCode=${encodeURIComponent(game.roomCode)}`
                  : ""
              }&pagePath=${encodeURIComponent(`/games/${game.gameId}`)}`}
              className={`inline-flex min-h-11 items-center rounded-full border border-line px-5 text-[15px] text-ink-muted ${FOCUS_RING}`}
            >
              反馈这局
            </Link>
          </div>
        </>
      ) : null}

      <div className="mt-6 grid flex-1 gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="space-y-5">
          <section className="rounded-2xl border border-line bg-surface p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-2xl font-medium text-ink">你的手牌</h2>
              <span className="rounded-full bg-brand/15 px-2.5 py-1 text-[11px] text-brand">
                仅你可见
              </span>
            </div>
            <p className="mt-2 text-[15px] text-ink-muted">
              每轮打出一张暗牌；所有玩家出牌后统一揭晓，最高牌赢得本轮。
            </p>

            {view.yourPendingCard !== null ? (
              <p className="mt-4 rounded-xl border border-brand/30 bg-brand/10 px-4 py-3 text-[15px] text-brand">
                你本轮已出暗牌 {view.yourPendingCard} 点，等待其他玩家。
              </p>
            ) : null}

            <div className="mt-5 grid grid-cols-3 gap-3">
              {hand.map((card) => (
                <button
                  key={card}
                  type="button"
                  onClick={() => void playCard(card)}
                  disabled={!canPlay}
                  aria-label={`打出 ${card} 点`}
                  className={`group flex min-h-24 flex-col items-center justify-center rounded-2xl border border-line bg-surface-raised px-2 py-4 text-ink ${CONTROL_TRANSITION} ${FOCUS_RING} hover:border-brand/50 hover:bg-brand/10 disabled:cursor-not-allowed disabled:opacity-40`}
                >
                  <span className="text-4xl text-brand">
                    {card}
                  </span>
                  <span className="mt-1 text-xs text-ink-muted">
                    {acting === card ? "出牌中…" : "点"}
                  </span>
                </button>
              ))}
            </div>

            {hand.length === 0 && view.yourPendingCard === null ? (
              <p className="mt-5 text-[15px] text-ink-muted">
                {gameFinished
                  ? "你的手牌已全部打出，对局已结束。"
                  : "你的手牌已全部打出。等待本轮揭晓或对局结束。"}
              </p>
            ) : null}

            {!yourTurn && !gameFinished && view.yourPendingCard === null ? (
              <p className="mt-4 text-sm text-ink-muted">
                还没轮到你。轮到你时手牌按钮会自动启用。
              </p>
            ) : null}
          </section>

          {!gameFinished ? (
            <section className="rounded-2xl border border-line bg-surface p-5 sm:p-6">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-2xl font-medium text-ink">本轮出牌</h2>
                <span className="text-xs text-ink-muted">
                  {view.playedSeats.length}/{game.players.length} 人已出
                </span>
              </div>
              <ul className="mt-4 grid gap-2 sm:grid-cols-2">
                {game.players.map((player) => {
                  const played = view.playedSeats.includes(player.seat);
                  const isTurn = view.turnSeat === player.seat;
                  return (
                    <li
                      key={player.seat}
                      className="flex items-center justify-between gap-3 rounded-xl bg-surface-raised px-3 py-3"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-[15px] text-ink">
                          {player.displayName}
                          {player.seat === game.selfSeat ? "（你）" : ""}
                        </p>
                        <p className="mt-0.5 text-xs text-ink-muted">
                          座位 {player.seat + 1} ·{" "}
                          {player.isAnonymous ? "游客" : "注册玩家"} ·{" "}
                          {view.scores[String(player.seat)] ?? 0} 胜
                        </p>
                      </div>
                      <span
                        className={`shrink-0 rounded-full px-2 py-1 text-[11px] ${
                          played
                            ? "bg-brand/15 text-brand"
                            : isTurn
                              ? "bg-success/15 text-success"
                              : "border border-line text-ink-muted"
                        }`}
                      >
                        {played ? "已出牌" : isTurn ? "出牌中" : "等待"}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </section>
          ) : null}

          <section className="rounded-2xl border border-line bg-surface p-5 sm:p-6">
            <h2 className="text-2xl font-medium text-ink">已揭晓</h2>
            {!gameFinished && latestRevealSummary ? (
              <p
                role="status"
                aria-live="polite"
                aria-atomic="true"
                className="sr-only"
              >
                {latestRevealSummary}
              </p>
            ) : null}
            {view.revealed.length === 0 ? (
              <p className="mt-3 text-[15px] text-ink-muted">
                第一轮尚未揭晓。暗牌会在所有玩家出牌后公开。
              </p>
            ) : (
              <ul className="mt-4 space-y-3">
                {view.revealed.map((round) => (
                  <li
                    key={round.round}
                    className="rounded-xl bg-surface-raised px-4 py-3"
                  >
                    <p className="text-[15px] text-ink">
                      第 {round.round} 轮 · 座位 {round.winnerSeat + 1}（
                      {playersBySeat.get(round.winnerSeat)?.displayName ??
                        "玩家"}
                      ）以 {round.winningCard} 点获胜
                    </p>
                    <p className="mt-1 text-sm leading-5 text-ink-muted">
                      {round.plays
                        .map(
                          (play) =>
                            `${playersBySeat.get(play.seat)?.displayName ?? `座位 ${play.seat + 1}`} ${play.card} 点`,
                        )
                        .join(" · ")}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <aside className="space-y-5">
          <section className="rounded-2xl border border-line bg-surface p-5">
            <h2 className="text-2xl font-medium text-ink">规则</h2>
            <ul className="mt-3 space-y-2 text-[15px] leading-6 text-ink-muted">
              <li>· 4～6 人，共 3 轮。</li>
              <li>· 每人 3 张私有暗牌，牌值不重复。</li>
              <li>· 每轮按座位顺序各出一张暗牌。</li>
              <li>· 全部出完后揭晓，最高牌赢 1 胜局。</li>
              <li>· 3 轮后胜局最多者获胜，允许并列。</li>
            </ul>
          </section>

          <section className="rounded-2xl border border-line bg-surface p-5">
            <h2 className="text-2xl font-medium text-ink">公开动态</h2>
            <ul className="mt-3 space-y-2 text-sm leading-5 text-ink-muted">
              {view.log.slice(-8).map((line, index) => (
                <li key={`${index}-${line}`}>{line}</li>
              ))}
            </ul>
          </section>

          <section className="rounded-2xl border border-line bg-surface p-5">
            <h2 className="text-2xl font-medium text-ink">计分</h2>
            <ul className="mt-3 space-y-2 text-[15px]">
              {game.players.map((player) => (
                <li
                  key={player.seat}
                  className="flex items-center justify-between gap-3 text-ink-muted"
                >
                  <span className="truncate">
                    {player.displayName}
                    {player.seat === game.selfSeat ? "（你）" : ""}
                  </span>
                  <span className="text-lg text-brand">
                    {view.scores[String(player.seat)] ?? 0}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        </aside>
      </div>
    </main>
  );
}
