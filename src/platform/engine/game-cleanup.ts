import { logger, safeError } from "@/lib/logger";
import { prisma } from "@/platform/db/client";
import { gameHub } from "@/platform/realtime/game-hub";
import { ROOM_STATUS } from "@/platform/rooms/constants";
import { endGame } from "./game-abandon";
import { isPracticeBot } from "./bots";
import { requireGameDefinition } from "./definitions";
import { GAME_LIFECYCLE } from "./constants";

interface ActiveGame {
  id: string;
  gameType: string;
  revision: number;
  updatedAt: Date;
  room: { code: string; status: string } | null;
  players: Array<{ userId: string; seat: number }>;
  actionSubmissions: Array<{ createdAt: Date }>;
  actions: Array<{ createdAt: Date }>;
}

const emptySince = new Map<string, number>();
const offlineSince = new Map<string, Map<string, number>>();
let readyAt = Number.POSITIVE_INFINITY;
let running = false;

function clearGameState(gameId: string): void {
  emptySince.delete(gameId);
  offlineSince.delete(gameId);
}

function lastActivityAt(game: ActiveGame): number {
  return Math.max(
    game.updatedAt.getTime(),
    game.actionSubmissions[0]?.createdAt.getTime() ?? 0,
    game.actions[0]?.createdAt.getTime() ?? 0,
  );
}

async function endInactiveGame(
  game: ActiveGame,
  input: {
    result: "FORFEIT" | "CANCELLED";
    endReason: "ALL_DISCONNECTED" | "INACTIVITY_TIMEOUT";
    reason: string;
    winnerSeats?: number[];
  },
): Promise<void> {
  await endGame({
    gameId: game.id,
    result: input.result,
    endReason: input.endReason,
    reason: input.reason,
    winnerSeats: input.winnerSeats,
    expectedRevision: game.revision,
  });
  clearGameState(game.id);
  logger.info("game_lifecycle_ended", {
    gameId: game.id,
    gameType: game.gameType,
    reason: input.endReason,
  });
}

async function scan(now: number): Promise<void> {
  if (running || now < readyAt) return;
  running = true;
  try {
    const presenceTtlMs = GAME_LIFECYCLE.presenceTtlMs;
    gameHub.prunePresence(now, presenceTtlMs);
    const games: ActiveGame[] = await prisma.game.findMany({
      where: {
        status: "ACTIVE",
        mode: "QUICK",
      },
      select: {
        id: true,
        gameType: true,
        revision: true,
        updatedAt: true,
        room: { select: { code: true, status: true } },
        players: { select: { userId: true, seat: true } },
        actionSubmissions: {
          select: { createdAt: true },
          orderBy: { createdAt: "desc" },
          take: 1,
        },
        actions: {
          select: { createdAt: true },
          orderBy: { createdAt: "desc" },
          take: 1,
        },
      },
    });

    if (games.length > 0) {
      logger.info("game_lifecycle_scan", { count: games.length });
    }

    const activeIds = new Set(games.map((game) => game.id));
    for (const gameId of emptySince.keys()) {
      if (!activeIds.has(gameId)) clearGameState(gameId);
    }
    for (const gameId of offlineSince.keys()) {
      if (!activeIds.has(gameId)) clearGameState(gameId);
    }

    for (const game of games) {
      let lifecycle: "match" | "daily" = "match";
      try {
        lifecycle = requireGameDefinition(game.gameType).meta.lifecycle ?? "match";
      } catch {
        // 未知游戏类型仍按快速局清理，避免永久挂起。
      }
      const isDaily = lifecycle === "daily";

      if (!game.room || game.room.status !== ROOM_STATUS.IN_GAME) {
        if (
          !isDaily &&
          now - lastActivityAt(game) >= GAME_LIFECYCLE.staleActivityMs
        ) {
          await endInactiveGame(game, {
            result: "CANCELLED",
            endReason: "INACTIVITY_TIMEOUT",
            reason: "对局状态异常，自动结束",
          });
        } else {
          clearGameState(game.id);
        }
        continue;
      }

      const online = game.players.filter(
        (player) =>
          !isPracticeBot(player.userId) &&
          gameHub.isUserPresent(
            game.id,
            player.userId,
            now,
            presenceTtlMs,
          ),
      );
      const humans = game.players.filter(
        (player) => !isPracticeBot(player.userId),
      );
      if (humans.length === 0) {
        clearGameState(game.id);
        continue;
      }

      if (online.length === 0) {
        const since = emptySince.get(game.id);
        if (since === undefined) {
          emptySince.set(game.id, now);
          continue;
        }
        const graceMs = isDaily
          ? GAME_LIFECYCLE.dailyAllOfflineGraceMs
          : GAME_LIFECYCLE.allOfflineGraceMs;
        if (now - since >= graceMs) {
          // 结束前再确认一次：扫描期间可能刚好有人刷新或重连。
          const reconnected = humans.some((player) =>
            gameHub.isUserPresent(
              game.id,
              player.userId,
              now,
              presenceTtlMs,
            ),
          );
          if (reconnected) {
            emptySince.delete(game.id);
            continue;
          }
          await endInactiveGame(game, {
            result: "CANCELLED",
            endReason: "ALL_DISCONNECTED",
            reason: isDaily
              ? "所有玩家已离开，剧情房间自动结束"
              : "所有玩家已离开，对局自动结束",
          });
        }
        continue;
      }

      emptySince.delete(game.id);

      if (isDaily) {
        // 长线剧情只处理全员离线；单人离线、60 分钟无行动都不自动结束。
        clearGameState(game.id);
        continue;
      }

      if (now - lastActivityAt(game) >= GAME_LIFECYCLE.staleActivityMs) {
        await endInactiveGame(game, {
          result: "CANCELLED",
          endReason: "INACTIVITY_TIMEOUT",
          reason: "对局长时间没有行动，自动结束",
        });
        continue;
      }

      const gameOffline = offlineSince.get(game.id) ?? new Map<string, number>();
      offlineSince.set(game.id, gameOffline);
      const onlineIds = new Set(online.map((player) => player.userId));

      for (const player of humans) {
        if (onlineIds.has(player.userId)) {
          gameOffline.delete(player.userId);
          continue;
        }

        const since = gameOffline.get(player.userId);
        if (since === undefined) {
          gameOffline.set(player.userId, now);
          continue;
        }
        if (now - since < GAME_LIFECYCLE.playerOfflineGraceMs) continue;

        let policy: "cancel" | "forfeit-opponent" = "cancel";
        try {
          policy =
            requireGameDefinition(game.gameType).meta.departurePolicy ??
            "cancel";
        } catch {
          // 未知游戏类型按取消处理，避免永久挂起。
        }

        if (
          policy === "forfeit-opponent" &&
          humans.length === 2 &&
          online.length === 1
        ) {
          await endInactiveGame(game, {
            result: "FORFEIT",
            endReason: "INACTIVITY_TIMEOUT",
            winnerSeats: [online[0]!.seat],
            reason: "对手离线超过 5 分钟，本局结束",
          });
        } else {
          await endInactiveGame(game, {
            result: "CANCELLED",
            endReason: "INACTIVITY_TIMEOUT",
            reason: "有玩家离线超过 5 分钟，本局取消",
          });
        }
        break;
      }
    }
  } catch (error) {
    logger.warn("game_lifecycle_scan_failed", safeError(error));
  } finally {
    running = false;
  }
}

/**
 * 启动单实例清理循环。Next instrumentation 在 nodejs runtime 调用一次；
 * dev HMR 通过 globalThis 防重复。进程重启时给所有在局对局一个重连宽限期。
 */
export function startGameCleanup(): void {
  const globalForCleanup = globalThis as unknown as {
    __youjuGameCleanupStarted?: boolean;
  };
  if (globalForCleanup.__youjuGameCleanupStarted) return;
  globalForCleanup.__youjuGameCleanupStarted = true;
  readyAt = Date.now() + GAME_LIFECYCLE.startupGraceMs;

  setInterval(() => {
    void runGameCleanupOnce();
  }, GAME_LIFECYCLE.scanIntervalMs);

  logger.info("game_lifecycle_started");
}

let lastOpportunisticRunAt = 0;

/**
 * 低成本触发点：健康检查/大厅请求可以顺手触发一次扫描。
 * 定时器不可靠或进程刚重启时，这个入口保证清理仍会推进。
 */
export function maybeRunGameCleanup(): void {
  const now = Date.now();
  if (now - lastOpportunisticRunAt < GAME_LIFECYCLE.scanIntervalMs) return;
  lastOpportunisticRunAt = now;
  void runGameCleanupOnce(now);
}

/** 单次扫描；测试可传 now 并跳过启动宽限期。 */
export async function runGameCleanupOnce(
  now = Date.now(),
  force = false,
): Promise<void> {
  if (!force) {
    await scan(now);
    return;
  }
  const previous = readyAt;
  readyAt = 0;
  try {
    await scan(now);
  } finally {
    readyAt = previous;
  }
}

/** 仅测试用：清空进程内计时状态。 */
export function resetGameCleanupForTests(): void {
  emptySince.clear();
  offlineSince.clear();
  readyAt = Number.POSITIVE_INFINITY;
  running = false;
}
