import { isAppError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { getCurrentSession } from "@/platform/auth/guards";
import type { GameAccess } from "@/platform/engine/types";
import { getGameAccess } from "@/platform/engine/game-view";
import {
  getPersistentGameAccess,
  type PersistentGameAccess,
} from "@/platform/persistent/player-view";
import { requireRoomMember } from "@/platform/rooms/service";

export type StreamSessionCheck =
  | { kind: "ok" }
  | { kind: "invalid" }
  | { kind: "degraded" };

export type RoomAccess = Awaited<ReturnType<typeof requireRoomMember>>;

export type RoomStreamCheck =
  | { kind: "ok"; room: RoomAccess }
  | { kind: "terminal"; room: RoomAccess }
  | { kind: "invalid" }
  | { kind: "degraded" };

export type GameStreamAccess =
  | { mode: "QUICK"; access: GameAccess }
  | { mode: "PERSISTENT"; access: PersistentGameAccess };

export type GameStreamCheck =
  | { kind: "ok"; value: GameStreamAccess }
  | { kind: "terminal"; value: GameStreamAccess }
  | { kind: "invalid" }
  | { kind: "degraded" };

/**
 * 建连后的唯一一次 Session 复核。
 * null 表示 Session/用户已失效（确定失败）；抛错按 DB 异常处理，重试一次后降级放行，
 * 不把数据库抖动当成撤权误杀。
 */
export async function revalidateStreamSession(
  headers: Headers,
  expectedUserId: string,
): Promise<StreamSessionCheck> {
  const attempt = async (): Promise<StreamSessionCheck> => {
    const session = await getCurrentSession(headers);
    if (!session || session.user.id !== expectedUserId) {
      return { kind: "invalid" };
    }
    return { kind: "ok" };
  };

  try {
    return await attempt();
  } catch {
    try {
      return await attempt();
    } catch {
      logger.error("sse_session_revalidation_failed");
      return { kind: "degraded" };
    }
  }
}

/**
 * 建连后的房间成员/终态复核。
 * AppError 表示成员关系或房间已确定失效；其他异常按 DB 异常重试一次后降级放行。
 */
export async function revalidateRoomStreamAccess(
  code: string,
  userId: string,
): Promise<RoomStreamCheck> {
  const attempt = async (): Promise<RoomStreamCheck> => {
    const room = await requireRoomMember(code, userId);
    return room.status === "CLOSED"
      ? { kind: "terminal", room }
      : { kind: "ok", room };
  };

  try {
    return await attempt();
  } catch (error) {
    if (isAppError(error)) return { kind: "invalid" };
    try {
      return await attempt();
    } catch (retryError) {
      if (isAppError(retryError)) return { kind: "invalid" };
      logger.error("sse_room_revalidation_failed");
      return { kind: "degraded" };
    }
  }
}

/**
 * 建连后的玩家/终态复核。QUICK 与 PERSISTENT 都重新查权限和终态。
 */
export async function revalidateGameStreamAccess(input: {
  gameId: string;
  userId: string;
  mode: "QUICK" | "PERSISTENT";
  isAnonymous: boolean;
}): Promise<GameStreamCheck> {
  const attempt = async (): Promise<GameStreamCheck> => {
    if (input.mode === "PERSISTENT") {
      if (input.isAnonymous) return { kind: "invalid" };
      const access = await getPersistentGameAccess(input.gameId, input.userId);
      const value: GameStreamAccess = { mode: "PERSISTENT", access };
      return access.finished
        ? { kind: "terminal", value }
        : { kind: "ok", value };
    }

    const access = await getGameAccess(input.gameId, input.userId);
    const value: GameStreamAccess = { mode: "QUICK", access };
    return access.finished
      ? { kind: "terminal", value }
      : { kind: "ok", value };
  };

  try {
    return await attempt();
  } catch (error) {
    if (isAppError(error)) return { kind: "invalid" };
    try {
      return await attempt();
    } catch (retryError) {
      if (isAppError(retryError)) return { kind: "invalid" };
      logger.error("sse_game_revalidation_failed");
      return { kind: "degraded" };
    }
  }
}
