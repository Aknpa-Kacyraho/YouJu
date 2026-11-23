import { apiError, apiRateLimited } from "@/lib/api";
import { requireUser } from "@/platform/auth/guards";
import { ROOM_LIMITS, ROOM_STATUS } from "@/platform/rooms/constants";
import { formatRoomCode } from "@/platform/rooms/codes";
import { requireRoomMember } from "@/platform/rooms/service";
import { roomHub, type RoomEvent } from "@/platform/realtime/room-hub";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: Promise<{ code: string }> },
) {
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

        const onAbort = () => close();
        request.signal.addEventListener("abort", onAbort);

        send("ready", {
          code: room.code,
          displayCode: formatRoomCode(room.code),
          status: room.status,
          version: room.version,
        });

        if (room.status === ROOM_STATUS.CLOSED) {
          send("room.closed", {
            code: room.code,
            status: "CLOSED",
            version: room.version,
          });
          close();
          return;
        }

        unsubscribe = roomHub.subscribe(
          room.code,
          current.user.id,
          (event: RoomEvent) => {
            sequence += 1;
            send(event.type, event.data, `${Date.now()}-${sequence}`);
            if (event.type === "room.closed") {
              close();
            }
          },
        );

        heartbeat = setInterval(() => {
          if (closed) return;
          try {
            controller.enqueue(encoder.encode(": ping\n\n"));
          } catch {
            close();
          }
        }, 15_000);
      },
      cancel() {
        closed = true;
        if (heartbeat) {
          clearInterval(heartbeat);
          heartbeat = undefined;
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
