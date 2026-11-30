import { USER_STATUS } from "@/platform/auth/constants";
import { logger } from "@/lib/logger";
import { prisma } from "@/platform/db/client";
import { gameHub } from "@/platform/realtime/game-hub";
import { roomHub } from "@/platform/realtime/room-hub";

export const SESSION_REVALIDATE_MS = 60_000;
export const SESSION_REVALIDATE_MAX_FAILURES = 3;

/**
 * 500 连接时最多同时打 10 个 Session 查询；单行主键读，
 * 避免所有连接在同一秒无上限并发。
 */
const MAX_CONCURRENT_SESSION_CHECKS = 10;

let activeChecks = 0;
const waiters: Array<() => void> = [];

async function withSessionCheckSlot<T>(task: () => Promise<T>): Promise<T> {
  if (activeChecks >= MAX_CONCURRENT_SESSION_CHECKS) {
    await new Promise<void>((resolve) => {
      waiters.push(resolve);
    });
  }

  activeChecks += 1;
  try {
    return await task();
  } finally {
    activeChecks -= 1;
    waiters.shift()?.();
  }
}

/**
 * 心跳只确认 Session 本身：存在、未过期、User ACTIVE。
 * 不查成员/玩家关系；建连竞态由 A3 关闭，成员变化由主动断连处理。
 */
export async function checkSessionForStream(
  sessionId: string,
): Promise<"valid" | "invalid"> {
  return withSessionCheckSlot(async () => {
    const session = await prisma.session.findUnique({
      where: { id: sessionId },
      select: {
        expiresAt: true,
        user: { select: { status: true } },
      },
    });

    if (!session) return "invalid";
    if (session.expiresAt.getTime() <= Date.now()) return "invalid";
    if (session.user.status !== USER_STATUS.ACTIVE) return "invalid";
    return "valid";
  });
}

/**
 * Session 失效时按 sessionId 断全部房间/对局连接，不影响同用户其他 Session。
 */
export function disconnectSessionEverywhere(sessionId: string): void {
  try {
    roomHub.disconnectSession(sessionId);
  } catch {
    logger.error("sse_session_heartbeat_room_disconnect_failed");
  }
  try {
    gameHub.disconnectSession(sessionId);
  } catch {
    logger.error("sse_session_heartbeat_game_disconnect_failed");
  }
}
