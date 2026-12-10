import { logger, safeError } from "@/lib/logger";
import { prisma } from "@/platform/db/client";
import { roomHub } from "@/platform/realtime/room-hub";
import { ROOM_STATUS } from "./constants";

const DAY_MS = 24 * 60 * 60_000;

export const ROOM_RETENTION = {
  /** FINISHED 房间无聊天活动超过该天数后转为 CLOSED。 */
  finishedDays: 30,
  /** CLOSED 且无 Game、无聊天记录的房间超过该天数后可物理删除。 */
  closedDays: 30,
  /** 空 LOBBY（没有成员）超过该小时数后转 CLOSED。 */
  lobbyIdleHours: 24,
  /** 有成员的 LOBBY 超过该天数后也转 CLOSED，避免永久占位。 */
  lobbyMaxDays: 7,
  batchSize: 100,
} as const;

export interface RetentionCandidate {
  id: string;
  code: string;
  lastActivityAt: Date;
  version: number;
}

/**
 * 列出 30 天无聊天活动的 FINISHED 房间。聊天会把房间的最后活动时间
 * 往后推；只有没有任何近期消息的房间才会进入关闭候选。
 */
export async function listStaleFinishedRooms(
  now = Date.now(),
  limit = ROOM_RETENTION.batchSize,
): Promise<RetentionCandidate[]> {
  const cutoff = new Date(now - ROOM_RETENTION.finishedDays * DAY_MS);
  const rooms = await prisma.room.findMany({
    where: {
      status: ROOM_STATUS.FINISHED,
      createdAt: { lt: cutoff },
    },
    select: {
      id: true,
      code: true,
      version: true,
      createdAt: true,
      messages: {
        orderBy: { createdAt: "desc" },
        take: 1,
        select: { createdAt: true },
      },
    },
    orderBy: { createdAt: "asc" },
    take: limit,
  });

  return rooms
    .map((room) => ({
      id: room.id,
      code: room.code,
      version: room.version,
      lastActivityAt: room.messages[0]?.createdAt ?? room.createdAt,
    }))
    .filter((room) => room.lastActivityAt.getTime() < cutoff.getTime());
}

/**
 * 把超过保留期的 FINISHED 房间转为 CLOSED。只改状态，不删聊天记录；
 * 每次 updateMany 都带 status 条件，重复执行/并发执行是幂等的。
 */
export async function closeStaleFinishedRooms(
  now = Date.now(),
  limit = ROOM_RETENTION.batchSize,
): Promise<number> {
  const candidates = await listStaleFinishedRooms(now, limit);
  let closed = 0;

  for (const room of candidates) {
    const result = await prisma.room.updateMany({
      where: { id: room.id, status: ROOM_STATUS.FINISHED },
      data: {
        status: ROOM_STATUS.CLOSED,
        closedAt: new Date(now),
        version: { increment: 1 },
      },
    });
    if (result.count !== 1) continue;

    closed += 1;
    roomHub.publish(room.code, {
      type: "room.closed",
      data: {
        code: room.code,
        version: room.version + 1,
        status: ROOM_STATUS.CLOSED,
      },
    });
    roomHub.disconnectRoom(room.code);
    logger.info("room_retention_closed", {
      roomCode: room.code,
      count: Math.floor((now - room.lastActivityAt.getTime()) / DAY_MS),
    });
  }

  return closed;
}

/**
 * 列出应关闭的 LOBBY：
 * - 没有成员且创建超过 24 小时；
 * - 有成员但创建超过 7 天。
 * 只关状态，不物理删除，聊天与成员记录保留给后续保留期处理。
 */
export async function listStaleLobbyRooms(
  now = Date.now(),
  limit = ROOM_RETENTION.batchSize,
): Promise<RetentionCandidate[]> {
  const idleCutoff = new Date(
    now - ROOM_RETENTION.lobbyIdleHours * 60 * 60_000,
  );
  const maxCutoff = new Date(now - ROOM_RETENTION.lobbyMaxDays * DAY_MS);
  const rooms = await prisma.room.findMany({
    where: {
      status: ROOM_STATUS.LOBBY,
      OR: [
        { createdAt: { lt: maxCutoff } },
        { createdAt: { lt: idleCutoff }, members: { none: {} } },
      ],
    },
    select: {
      id: true,
      code: true,
      version: true,
      createdAt: true,
    },
    orderBy: { createdAt: "asc" },
    take: limit,
  });

  return rooms.map((room) => ({
    id: room.id,
    code: room.code,
    version: room.version,
    lastActivityAt: room.createdAt,
  }));
}

export async function closeStaleLobbyRooms(
  now = Date.now(),
  limit = ROOM_RETENTION.batchSize,
): Promise<number> {
  const candidates = await listStaleLobbyRooms(now, limit);
  let closed = 0;

  for (const room of candidates) {
    const result = await prisma.room.updateMany({
      where: { id: room.id, status: ROOM_STATUS.LOBBY },
      data: {
        status: ROOM_STATUS.CLOSED,
        closedAt: new Date(now),
        version: { increment: 1 },
      },
    });
    if (result.count !== 1) continue;

    closed += 1;
    roomHub.publish(room.code, {
      type: "room.closed",
      data: {
        code: room.code,
        version: room.version + 1,
        status: ROOM_STATUS.CLOSED,
      },
    });
    roomHub.disconnectRoom(room.code);
    logger.info("room_retention_lobby_closed", {
      roomCode: room.code,
      count: Math.floor(
        (now - room.lastActivityAt.getTime()) / 3_600_000,
      ),
    });
  }

  return closed;
}

/** 列出可安全物理删除的空 CLOSED 房间：无 Game 引用、无聊天记录。 */
export async function listEmptyClosedRooms(
  now = Date.now(),
  limit = ROOM_RETENTION.batchSize,
): Promise<Array<{ id: string; code: string; closedAt: Date }>> {
  const cutoff = new Date(now - ROOM_RETENTION.closedDays * DAY_MS);
  const rooms = await prisma.room.findMany({
    where: {
      status: ROOM_STATUS.CLOSED,
      OR: [
        { closedAt: { lt: cutoff } },
        { closedAt: null, createdAt: { lt: cutoff } },
      ],
    },
    select: {
      id: true,
      code: true,
      createdAt: true,
      closedAt: true,
      gameId: true,
      _count: { select: { messages: true } },
    },
    orderBy: { createdAt: "asc" },
    take: limit,
  });

  return rooms
    .filter(
      (room) =>
        !room.gameId &&
        room._count.messages === 0 &&
        (room.closedAt ?? room.createdAt).getTime() < cutoff.getTime(),
    )
    .map((room) => ({
      id: room.id,
      code: room.code,
      closedAt: room.closedAt ?? room.createdAt,
    }));
}

export async function deleteEmptyClosedRooms(
  now = Date.now(),
  limit = ROOM_RETENTION.batchSize,
): Promise<number> {
  const rooms = await listEmptyClosedRooms(now, limit);
  let deleted = 0;

  for (const room of rooms) {
    const result = await prisma.room.deleteMany({
      where: {
        id: room.id,
        status: ROOM_STATUS.CLOSED,
        gameId: null,
      },
    });
    deleted += result.count;
  }

  return deleted;
}

let retentionStarted = false;
const RETENTION_INTERVAL_MS = DAY_MS;

/**
 * 每天自动关闭 30 天无活动的 FINISHED 房间。只做状态转换，不物理删除；
 * 物理删除必须由 `npm.cmd run rooms:retention -- --apply` 单独授权执行。
 */
export function startRoomRetention(): void {
  const globalForRetention = globalThis as unknown as {
    __youjuRoomRetentionStarted?: boolean;
  };
  if (globalForRetention.__youjuRoomRetentionStarted || retentionStarted) {
    return;
  }
  globalForRetention.__youjuRoomRetentionStarted = true;
  retentionStarted = true;

  const run = () => {
    void closeStaleFinishedRooms().catch((error: unknown) => {
      logger.warn("room_retention_failed", safeError(error));
    });
    void closeStaleLobbyRooms().catch((error: unknown) => {
      logger.warn("room_retention_lobby_failed", safeError(error));
    });
  };

  // 启动后先等一分钟，避开进程启动和恢复任务的高峰。
  setTimeout(run, 60_000);
  setInterval(run, RETENTION_INTERVAL_MS);
}

/** 仅测试用：清空模块内启动标记。 */
export function resetRoomRetentionForTests(): void {
  retentionStarted = false;
  const globalForRetention = globalThis as unknown as {
    __youjuRoomRetentionStarted?: boolean;
  };
  globalForRetention.__youjuRoomRetentionStarted = false;
}
