import { apiError, apiRateLimited } from "@/lib/api";
import { logger } from "@/lib/logger";
import { requestIdFromHeaders } from "@/lib/request-id";
import { requireUser } from "@/platform/auth/guards";
import { ROOM_LIMITS, ROOM_STATUS } from "@/platform/rooms/constants";
import { formatRoomCode } from "@/platform/rooms/codes";
import { requireRoomMember } from "@/platform/rooms/service";
import { roomHub, type RoomEvent } from "@/platform/realtime/room-hub";
import {
  revalidateRoomStreamAccess,
  revalidateStreamSession,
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
  context: { params: Promise<{ code: string }> },
) {
  const requestId = requestIdFromHeaders(request.headers);
  try {
    const current = await requireUser(request.headers);
    const { code: rawCode } = await context.params;
    const room = await requireRoomMember(rawCode, current.user.id);

    if (roomHub.totalConnectionCount() >= ROOM_LIMITS.maxConnectionsTotal) {
      return apiRateLimited(
        30,
        "实时连接数已达上限，请稍后再试",
      );
    }
    if (
      roomHub.roomConnectionCount(room.code) >=
      ROOM_LIMITS.maxConnectionsPerRoom
    ) {
      return apiRateLimited(30, "该房间实时连接数已达上限");
    }
    if (
      roomHub.userConnectionCount(room.code, current.user.id) >=
      ROOM_LIMITS.maxConnectionsPerUser
    ) {
      return apiRateLimited(30, "你在该房间的连接数已达上限");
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
          // 同一个 Session 的多个标签/房间连接一起关闭；其他 Session 不受影响。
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
                    route: "/api/rooms/[code]/stream",
                    method: "GET",
                    count: sessionCheckFailures,
                  });
                  closeForRevokedSession();
                } else {
                  logger.error("sse_session_heartbeat_failed", {
                    requestId,
                    route: "/api/rooms/[code]/stream",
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

        const sendRoomReady = (latest: {
          code: string;
          status: "LOBBY" | "IN_GAME" | "FINISHED" | "CLOSED";
          version: number;
        }) => {
          send("ready", {
            code: latest.code,
            displayCode: formatRoomCode(latest.code),
            status: latest.status,
            version: latest.version,
          });
        };

        // 建连时已终态：保持旧协议，ready + room.closed，不订阅。
        if (room.status === ROOM_STATUS.CLOSED) {
          sendRoomReady(room);
          send("room.closed", {
            code: room.code,
            status: "CLOSED",
            version: room.version,
          });
          close();
          return;
        }

        // 先订阅再复核，避免“读取权限 → 订阅”之间留下撤权连接。
        unsubscribe = roomHub.subscribe(
          room.code,
          current.user.id,
          current.sessionId,
          (event: RoomEvent) => {
            sequence += 1;
            send(event.type, event.data, `${Date.now()}-${sequence}`);
            if (event.type === "room.closed") {
              close();
            }
          },
          close,
        );

        void (async () => {
          try {
            const [sessionCheck, roomCheck] = await Promise.all([
              revalidateStreamSession(request.headers, current.user.id),
              revalidateRoomStreamAccess(room.code, current.user.id),
            ]);

            // 校验期间可能已被撤销/离房/关房并 close；ready 只在最后发。
            if (closed) return;

            if (sessionCheck.kind === "invalid" || roomCheck.kind === "invalid") {
              unsubscribe?.();
              unsubscribe = undefined;
              close();
              return;
            }

            const latestRoom =
              roomCheck.kind === "ok" || roomCheck.kind === "terminal"
                ? roomCheck.room
                : room;

            if (roomCheck.kind === "terminal") {
              unsubscribe?.();
              unsubscribe = undefined;
              sendRoomReady(latestRoom);
              send("room.closed", {
                code: latestRoom.code,
                status: "CLOSED",
                version: latestRoom.version,
              });
              close();
              return;
            }

            sendRoomReady(latestRoom);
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
