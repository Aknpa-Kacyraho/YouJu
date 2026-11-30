import { apiError, apiRateLimited } from "@/lib/api";
import { logger } from "@/lib/logger";
import { requestIdFromHeaders } from "@/lib/request-id";
import { AppError } from "@/lib/errors";
import { requireUser } from "@/platform/auth/guards";
import { getGameAccess } from "@/platform/engine/game-view";
import { GAME_LIMITS } from "@/platform/engine/constants";
import { gameIdSchema } from "@/platform/engine/schemas";
import {
  getPersistentGameAccess,
  getPersistentGameMode,
  type PersistentGameAccess,
} from "@/platform/persistent/player-view";
import { gameHub, type GameEvent } from "@/platform/realtime/game-hub";
import {
  revalidateGameStreamAccess,
  revalidateStreamSession,
  type GameStreamAccess,
} from "@/platform/realtime/stream-access";
import {
  checkSessionForStream,
  disconnectSessionEverywhere,
  SESSION_REVALIDATE_MAX_FAILURES,
  SESSION_REVALIDATE_MS,
} from "@/platform/realtime/session-heartbeat";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: Promise<{ gameId: string }> },
) {
  const requestId = requestIdFromHeaders(request.headers);
  try {
    const current = await requireUser(request.headers);
    const { gameId } = await context.params;
    gameIdSchema.parse(gameId);
    const mode = await getPersistentGameMode(gameId);

    let persistentAccess: PersistentGameAccess | null = null;
    let quickAccess: Awaited<ReturnType<typeof getGameAccess>> | null = null;
    if (mode === "PERSISTENT") {
      if (current.user.isAnonymous) {
        throw new AppError("REGISTERED_ONLY", 403, "长期游戏需要注册账号");
      }
      persistentAccess = await getPersistentGameAccess(gameId, current.user.id);
    } else {
      quickAccess = await getGameAccess(gameId, current.user.id);
    }

    if (gameHub.totalConnectionCount() >= GAME_LIMITS.maxConnectionsTotal) {
      return apiRateLimited(30, "实时连接数已达上限，请稍后再试");
    }
    if (
      gameHub.roomConnectionCount(gameId) >=
      GAME_LIMITS.maxConnectionsPerGame
    ) {
      return apiRateLimited(30, "该对局实时连接数已达上限");
    }
    if (
      gameHub.userConnectionCount(gameId, current.user.id) >=
      GAME_LIMITS.maxConnectionsPerUser
    ) {
      return apiRateLimited(30, "你在该对局的连接数已达上限");
    }

    const encoder = new TextEncoder();
    let heartbeat: ReturnType<typeof setInterval> | undefined;
    let sessionTimer: ReturnType<typeof setInterval> | undefined;
    let sessionCheckInFlight = false;
    let sessionCheckFailures = 0;
    let unsubscribe: (() => void) | undefined;
    let closed = false;
    let sequence = 0;

    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        const cleanup = () => {
          if (heartbeat) {
            clearInterval(heartbeat);
            heartbeat = undefined;
          }
          if (sessionTimer) {
            clearInterval(sessionTimer);
            sessionTimer = undefined;
          }
          unsubscribe?.();
          unsubscribe = undefined;
          request.signal.removeEventListener("abort", onAbort);
        };

        const close = () => {
          if (closed) return;
          closed = true;
          cleanup();
          try {
            controller.close();
          } catch {
            // 客户端可能已断开。
          }
        };

        const send = (type: string, data: unknown, id?: string) => {
          if (closed) return;
          try {
            const idLine = id ? `id: ${id}\n` : "";
            controller.enqueue(
              encoder.encode(
                `event: ${type}\n${idLine}data: ${JSON.stringify(data)}\n\n`,
              ),
            );
          } catch {
            close();
          }
        };

        const closeForRevokedSession = () => {
          // 同一个 Session 的多个标签/房间/对局连接一起关闭；其他 Session 不受影响。
          disconnectSessionEverywhere(current.sessionId);
          close();
        };

        const startSessionHeartbeat = () => {
          if (closed) return;
          sessionTimer = setInterval(() => {
            if (closed || sessionCheckInFlight) return;
            sessionCheckInFlight = true;

            void (async () => {
              try {
                const result = await checkSessionForStream(current.sessionId);
                if (closed) return;
                if (result === "invalid") {
                  closeForRevokedSession();
                  return;
                }
                sessionCheckFailures = 0;
              } catch {
                if (closed) return;
                sessionCheckFailures += 1;
                if (sessionCheckFailures >= SESSION_REVALIDATE_MAX_FAILURES) {
                  logger.error("sse_session_heartbeat_failed_limit", {
                    requestId,
                    route: "/api/games/[gameId]/stream",
                    method: "GET",
                    count: sessionCheckFailures,
                  });
                  closeForRevokedSession();
                } else {
                  logger.error("sse_session_heartbeat_failed", {
                    requestId,
                    route: "/api/games/[gameId]/stream",
                    method: "GET",
                    count: sessionCheckFailures,
                  });
                }
              } finally {
                sessionCheckInFlight = false;
              }
            })();
          }, SESSION_REVALIDATE_MS);
        };

        const onAbort = () => close();
        request.signal.addEventListener("abort", onAbort);

        const sendGameReady = (value: GameStreamAccess) => {
          if (value.mode === "PERSISTENT") {
            send("ready", {
              gameId: value.access.gameId,
              mode: "PERSISTENT",
              dayNumber: value.access.dayNumber,
              dayStatus: value.access.dayStatus,
              revision: value.access.revision,
            });
            return;
          }
          send("ready", {
            gameId: value.access.gameId,
            status: value.access.status,
            revision: value.access.revision,
            finished: value.access.finished,
          });
        };

        const sendFinished = (value: GameStreamAccess) => {
          send("game.updated", {
            gameId: value.access.gameId,
            revision: value.access.revision,
            status: "FINISHED",
          });
        };

        const initialValue: GameStreamAccess | null = persistentAccess
          ? { mode: "PERSISTENT", access: persistentAccess }
          : quickAccess
            ? { mode: "QUICK", access: quickAccess }
            : null;

        // 建连时已终态：保持旧协议，ready + game.updated(FINISHED)，不订阅。
        if (initialValue?.access.finished) {
          sendGameReady(initialValue);
          sendFinished(initialValue);
          close();
          return;
        }

        // 先订阅再复核，避免“读取权限 → 订阅”之间留下撤权连接。
        unsubscribe = gameHub.subscribe(
          gameId,
          current.user.id,
          current.sessionId,
          (event: GameEvent) => {
            if (!persistentAccess && event.type !== "game.updated") {
              return;
            }
            sequence += 1;
            send(event.type, event.data, `${Date.now()}-${sequence}`);
            if (event.type === "game.updated" && event.data.status === "FINISHED") {
              close();
            }
          },
          close,
        );

        void (async () => {
          try {
            const [sessionCheck, gameCheck] = await Promise.all([
              revalidateStreamSession(request.headers, current.user.id),
              revalidateGameStreamAccess({
                gameId,
                userId: current.user.id,
                mode,
                isAnonymous: current.user.isAnonymous,
              }),
            ]);

            // 校验期间可能已被撤销/失去玩家关系/结束并 close；ready 只在最后发。
            if (closed) return;

            if (sessionCheck.kind === "invalid" || gameCheck.kind === "invalid") {
              unsubscribe?.();
              unsubscribe = undefined;
              close();
              return;
            }

            const latestValue: GameStreamAccess | null =
              gameCheck.kind === "ok" || gameCheck.kind === "terminal"
                ? gameCheck.value
                : initialValue;

            if (!latestValue) {
              unsubscribe?.();
              unsubscribe = undefined;
              close();
              return;
            }

            if (gameCheck.kind === "terminal" || latestValue.access.finished) {
              unsubscribe?.();
              unsubscribe = undefined;
              sendGameReady(latestValue);
              sendFinished(latestValue);
              close();
              return;
            }

            sendGameReady(latestValue);
            if (closed) return;

            startSessionHeartbeat();
            heartbeat = setInterval(() => {
              if (closed) return;
              try {
                controller.enqueue(encoder.encode(": ping\n\n"));
              } catch {
                close();
              }
            }, 15_000);
          } catch {
            // 预期校验错误已在 helper 内降级；这里只兜底清理，不发送 ready。
            unsubscribe?.();
            unsubscribe = undefined;
            close();
          }
        })();
      },
      cancel() {
        closed = true;
        if (heartbeat) {
          clearInterval(heartbeat);
          heartbeat = undefined;
        }
        if (sessionTimer) {
          clearInterval(sessionTimer);
          sessionTimer = undefined;
        }
        unsubscribe?.();
        unsubscribe = undefined;
      },
    });

    return new Response(stream, {
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-store, no-transform",
        Connection: "keep-alive",
        "X-Accel-Buffering": "no",
      },
    });
  } catch (error) {
    return apiError(error);
  }
}
