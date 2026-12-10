import { AppError } from "@/lib/errors";
import { prisma } from "@/platform/db/client";
import { writeAdminAudit } from "@/platform/audit/log";
import { requireGameDefinition } from "@/platform/engine/definitions";
import { roomHub } from "@/platform/realtime/room-hub";
import { generateRoomCode, normalizeRoomCode } from "./codes";
import { ROOM_LIMITS, ROOM_STATUS } from "./constants";

export interface RoomMemberView {
  id: string;
  userId: string;
  name: string;
  isAnonymous: boolean;
  seat: number;
  joinedAt: Date;
  isHost: boolean;
}

export interface RoomView {
  id: string;
  code: string;
  name: string;
  status: "LOBBY" | "IN_GAME" | "FINISHED" | "CLOSED";
  maxPlayers: number;
  gameType: string | null;
  gameId: string | null;
  memberCount: number;
  version: number;
  hostId: string | null;
  isHost: boolean;
  isMember: boolean;
  createdAt: Date;
  closedAt: Date | null;
  members: RoomMemberView[];
}

export interface RoomMessageView {
  id: string;
  userId: string;
  senderName: string;
  body: string;
  createdAt: Date;
  deleted: boolean;
}

export interface RoomMessagesPage {
  messages: RoomMessageView[];
  nextCursor: string | null;
}

function validateName(name: string): string {
  const trimmed = name.trim();
  if (trimmed.length < 2 || trimmed.length > ROOM_LIMITS.maxNameLength) {
    throw new AppError("VALIDATION_FAILED", 400, "房间名称长度不合法");
  }
  return trimmed;
}

function validateMaxPlayers(maxPlayers: number): number {
  if (
    !Number.isInteger(maxPlayers) ||
    maxPlayers < ROOM_LIMITS.minPlayers ||
    maxPlayers > ROOM_LIMITS.maxPlayers
  ) {
    throw new AppError("VALIDATION_FAILED", 400, "房间人数上限不合法");
  }
  return maxPlayers;
}

function isRetryableTransactionError(error: unknown): boolean {
  if (error instanceof AppError) return false;
  const code = (error as { code?: string }).code;
  if (code === "P2002") return true;
  const message = error instanceof Error ? error.message : String(error);
  return message.includes("SQLITE_BUSY") || message.includes("database is locked");
}

function mapRoomView(
  room: {
    id: string;
    code: string;
    name: string;
    status: "LOBBY" | "IN_GAME" | "FINISHED" | "CLOSED";
    maxPlayers: number;
    gameType: string | null;
    gameId: string | null;
    version: number;
    hostId: string;
    createdAt: Date;
    closedAt: Date | null;
    members: Array<{
      id: string;
      userId: string;
      seat: number;
      joinedAt: Date;
      user: { name: string; isAnonymous: boolean };
    }>;
  },
  viewerId: string,
): RoomView {
  const isMember = room.members.some((member) => member.userId === viewerId);

  return {
    id: room.id,
    code: room.code,
    name: room.name,
    status: room.status,
    maxPlayers: room.maxPlayers,
    gameType: room.gameType,
    gameId: room.gameId,
    memberCount: room.members.length,
    version: room.version,
    hostId: isMember ? room.hostId : null,
    isHost: isMember && room.hostId === viewerId,
    isMember,
    createdAt: room.createdAt,
    closedAt: room.closedAt,
    members: isMember
      ? room.members.map((member) => ({
          id: member.id,
          userId: member.userId,
          name: member.user.name,
          isAnonymous: member.user.isAnonymous,
          seat: member.seat,
          joinedAt: member.joinedAt,
          isHost: member.userId === room.hostId,
        }))
      : [],
  };
}

const roomInclude = {
  members: {
    orderBy: [{ joinedAt: "asc" as const }, { id: "asc" as const }],
    include: {
      user: { select: { name: true, isAnonymous: true } },
    },
  },
};

export async function getRoomView(
  rawCode: string,
  viewerId: string,
): Promise<RoomView> {
  const code = normalizeRoomCode(rawCode);
  const room = await prisma.room.findUnique({
    where: { code },
    include: roomInclude,
  });
  if (!room) {
    throw new AppError("NOT_FOUND", 404, "房间不存在");
  }
  return mapRoomView(room, viewerId);
}

export async function createRoom(
  hostId: string,
  input: { name: string; maxPlayers: number },
): Promise<RoomView> {
  const name = validateName(input.name);
  const maxPlayers = validateMaxPlayers(input.maxPlayers);

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const code = generateRoomCode();
    try {
      const room = await prisma.$transaction(async (tx) => {
        return tx.room.create({
          data: {
            code,
            name,
            hostId,
            maxPlayers,
            status: ROOM_STATUS.LOBBY,
            members: {
              create: { userId: hostId, seat: 0 },
            },
          },
        });
      });

      return (await getRoomView(room.code, hostId)) as RoomView;
    } catch (error) {
      if ((error as { code?: string }).code === "P2002") continue;
      throw error;
    }
  }

  throw new AppError("INTERNAL", 500, "房间创建失败，请重试");
}

export async function joinRoom(
  rawCode: string,
  userId: string,
): Promise<{ room: RoomView; joined: boolean }> {
  const code = normalizeRoomCode(rawCode);
  if (!code) throw new AppError("VALIDATION_FAILED", 400, "房间码不合法");

  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const result = await prisma.$transaction(async (tx) => {
        const room = await tx.room.findUnique({
          where: { code },
          include: { members: { select: { userId: true, seat: true } } },
        });

        if (!room) throw new AppError("NOT_FOUND", 404, "房间不存在");
        if (room.status === ROOM_STATUS.CLOSED) {
          throw new AppError("ROOM_CLOSED", 409, "房间已关闭");
        }
        if (room.status === ROOM_STATUS.IN_GAME) {
          throw new AppError("ROOM_IN_GAME", 409, "对局进行中，不能加入");
        }
        if (room.status === ROOM_STATUS.FINISHED) {
          throw new AppError("ROOM_FINISHED", 409, "房间已结束");
        }

        const existing = room.members.find((member) => member.userId === userId);
        if (existing) {
          return { joined: false, version: room.version };
        }

        if (room.members.length >= room.maxPlayers) {
          throw new AppError("ROOM_FULL", 409, "房间人数已满");
        }

        const usedSeats = new Set(room.members.map((member) => member.seat));
        let seat = -1;
        for (let candidate = 0; candidate < room.maxPlayers; candidate += 1) {
          if (!usedSeats.has(candidate)) {
            seat = candidate;
            break;
          }
        }
        if (seat < 0) {
          throw new AppError("ROOM_FULL", 409, "房间人数已满");
        }

        await tx.roomMember.create({ data: { roomId: room.id, userId, seat } });
        const updated = await tx.room.update({
          where: { id: room.id },
          data: { version: { increment: 1 } },
          select: { version: true },
        });

        return { joined: true, version: updated.version };
      });

      const room = await getRoomView(code, userId);
      if (result.joined) {
        roomHub.publish(code, {
          type: "room.updated",
          data: { code, version: result.version, status: room.status, hostId: room.hostId ?? undefined },
        });
      }
      return { room, joined: result.joined };
    } catch (error) {
      if (attempt < 2 && isRetryableTransactionError(error)) continue;
      throw error;
    }
  }

  throw new AppError("CONFLICT", 409, "加入房间失败，请重试");
}

export interface LeaveRoomResult {
  left: boolean;
  closed: boolean;
  status: "LOBBY" | "IN_GAME" | "FINISHED" | "CLOSED";
  version: number;
  newHostId: string | null;
  room: RoomView | null;
}

export async function leaveRoom(
  rawCode: string,
  userId: string,
): Promise<LeaveRoomResult> {
  const code = normalizeRoomCode(rawCode);

  const result = await prisma.$transaction(async (tx) => {
    const room = await tx.room.findUnique({
      where: { code },
      include: {
        members: {
          orderBy: [{ joinedAt: "asc" }, { id: "asc" }],
          select: { id: true, userId: true, joinedAt: true },
        },
      },
    });
    if (!room) throw new AppError("NOT_FOUND", 404, "房间不存在");
    if (room.status === ROOM_STATUS.IN_GAME) {
      throw new AppError("ROOM_IN_GAME", 409, "对局进行中，不能离开");
    }

    const member = room.members.find((item) => item.userId === userId);
    if (!member) {
      return {
        left: false,
        closed: room.status === ROOM_STATUS.CLOSED,
        status: room.status,
        version: room.version,
        newHostId: room.hostId,
      };
    }

    await tx.roomMember.delete({ where: { id: member.id } });

    const remaining = room.members.filter((item) => item.id !== member.id);
    let closed = room.status === ROOM_STATUS.CLOSED;

    // 无论离开的是不是房主，最后一名成员离开后都关闭房间，避免留下
    // 永不结束的 FINISHED/LOBBY 房间和无法清理的成员记录。
    if (remaining.length === 0) {
      closed = true;
      await tx.room.update({
        where: { id: room.id },
        data: {
          status: ROOM_STATUS.CLOSED,
          closedAt: room.closedAt ?? new Date(),
          version: { increment: 1 },
        },
      });
      return {
        left: true,
        closed,
        status: ROOM_STATUS.CLOSED,
        version: room.version + 1,
        newHostId: null,
      };
    }

    if (room.hostId === userId) {
      const nextHost = remaining[0];
      if (!nextHost) {
        throw new AppError("INTERNAL", 500, "房主转移失败");
      }
      await tx.room.update({
        where: { id: room.id },
        data: { hostId: nextHost.userId, version: { increment: 1 } },
      });
      return {
        left: true,
        closed,
        status: room.status,
        version: room.version + 1,
        newHostId: nextHost.userId,
      };
    }

    const updated = await tx.room.update({
      where: { id: room.id },
      data: { version: { increment: 1 } },
      select: { version: true },
    });

    return {
      left: true,
      closed,
      status: room.status,
      version: updated.version,
      newHostId: room.hostId,
    };
  });

  if (result.left) {
    // 先撤销离开者在本房间的 SSE，再通知仍在房间的成员。
    roomHub.disconnectUser(code, userId);
    if (result.closed) roomHub.disconnectRoom(code);
    roomHub.publish(code, {
      type: result.closed ? "room.closed" : "room.updated",
      data: {
        code,
        version: result.version,
        status: result.status,
        hostId: result.newHostId ?? undefined,
      },
    });
  }

  let room: RoomView | null = null;
  try {
    room = await getRoomView(code, userId);
  } catch {
    room = null;
  }

  return { ...result, room };
}

export async function closeRoom(
  rawCode: string,
  userId: string,
): Promise<RoomView> {
  const code = normalizeRoomCode(rawCode);

  const result = await prisma.$transaction(async (tx) => {
    const room = await tx.room.findUnique({
      where: { code },
      include: { game: { select: { gameType: true } } },
    });
    if (!room) throw new AppError("NOT_FOUND", 404, "房间不存在");
    if (room.hostId !== userId) {
      throw new AppError("FORBIDDEN", 403, "只有房主可以关闭房间");
    }
    if (room.game) {
      let lifecycle: "match" | "daily" = "match";
      try {
        lifecycle = requireGameDefinition(room.game.gameType).meta.lifecycle ?? "match";
      } catch {
        // 未知游戏类型按普通房间处理。
      }
      if (lifecycle === "daily") {
        throw new AppError(
          "CONFLICT",
          409,
          "长线剧情房间不能由房主结束，只能由管理员处理",
        );
      }
    }
    if (room.status === ROOM_STATUS.IN_GAME) {
      throw new AppError("ROOM_IN_GAME", 409, "对局进行中，不能关闭房间");
    }
    if (room.status === ROOM_STATUS.CLOSED) {
      return { version: room.version, alreadyClosed: true };
    }

    const updated = await tx.room.update({
      where: { id: room.id },
      data: {
        status: ROOM_STATUS.CLOSED,
        closedAt: new Date(),
        version: { increment: 1 },
      },
      select: { version: true },
    });

    return { version: updated.version, alreadyClosed: false };
  });

  if (!result.alreadyClosed) {
    roomHub.publish(code, {
      type: "room.closed",
      data: { code, version: result.version, status: "CLOSED" },
    });
  }
  // 关闭事件先让客户端收尾；随后强制清理所有残留 listener。
  roomHub.disconnectRoom(code);

  return getRoomView(code, userId);
}

export interface KickMemberResult {
  removed: boolean;
  version: number;
  room: RoomView | null;
}

/**
 * 房主移出成员。对局中不允许直接踢人，必须走游戏内的认输/取消流程，
 * 避免只删 RoomMember 而让 GamePlayer 与对局状态失配。
 */
export async function kickMember(
  rawCode: string,
  hostId: string,
  targetUserId: string,
): Promise<KickMemberResult> {
  const code = normalizeRoomCode(rawCode);

  const result = await prisma.$transaction(async (tx) => {
    const room = await tx.room.findUnique({
      where: { code },
      include: {
        members: { select: { id: true, userId: true } },
      },
    });
    if (!room) throw new AppError("NOT_FOUND", 404, "房间不存在");
    if (room.hostId !== hostId) {
      throw new AppError("FORBIDDEN", 403, "只有房主可以移出成员");
    }
    if (targetUserId === hostId) {
      throw new AppError("VALIDATION_FAILED", 422, "不能移出房主自己");
    }
    if (room.status === ROOM_STATUS.IN_GAME) {
      throw new AppError("ROOM_IN_GAME", 409, "对局进行中，不能移出成员");
    }
    if (room.status === ROOM_STATUS.CLOSED) {
      throw new AppError("ROOM_CLOSED", 409, "房间已关闭");
    }

    const member = room.members.find((item) => item.userId === targetUserId);
    if (!member) {
      return { removed: false, version: room.version, status: room.status };
    }

    await tx.roomMember.delete({ where: { id: member.id } });
    const updated = await tx.room.update({
      where: { id: room.id },
      data: { version: { increment: 1 } },
      select: { version: true },
    });
    return {
      removed: true,
      version: updated.version,
      status: room.status,
    };
  });

  if (result.removed) {
    // 被移出的成员不应继续收到房间事件。
    roomHub.disconnectUser(code, targetUserId);
    roomHub.publish(code, {
      type: "room.updated",
      data: {
        code,
        version: result.version,
        status: result.status,
        hostId,
      },
    });
  }

  let room: RoomView | null = null;
  try {
    room = await getRoomView(code, hostId);
  } catch {
    room = null;
  }

  return { removed: result.removed, version: result.version, room };
}

export async function requireRoomMember(
  rawCode: string,
  userId: string,
): Promise<{
  roomId: string;
  code: string;
  status: "LOBBY" | "IN_GAME" | "FINISHED" | "CLOSED";
  version: number;
}> {
  const code = normalizeRoomCode(rawCode);
  const room = await prisma.room.findUnique({
    where: { code },
    include: { members: { where: { userId }, select: { id: true } } },
  });

  if (!room) throw new AppError("NOT_FOUND", 404, "房间不存在");
  if (room.members.length === 0) {
    throw new AppError("FORBIDDEN", 403, "你不是该房间成员");
  }

  return {
    roomId: room.id,
    code: room.code,
    status: room.status,
    version: room.version,
  };
}

export async function getMessages(
  rawCode: string,
  userId: string,
  options: { before?: string; limit?: number } = {},
): Promise<RoomMessagesPage> {
  const { roomId } = await requireRoomMember(rawCode, userId);
  const limit = Math.min(
    Math.max(options.limit ?? ROOM_LIMITS.messagePageSize, 1),
    ROOM_LIMITS.messagePageSize,
  );

  if (options.before) {
    const cursor = await prisma.chatMessage.findFirst({
      where: { id: options.before, roomId },
      select: { id: true },
    });
    if (!cursor) {
      throw new AppError("VALIDATION_FAILED", 400, "消息游标不合法");
    }
  }

  const rows = await prisma.chatMessage.findMany({
    where: { roomId },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: limit + 1,
    ...(options.before
      ? { cursor: { id: options.before }, skip: 1 }
      : {}),
    include: { user: { select: { name: true } } },
  });

  const hasMore = rows.length > limit;
  const page = rows.slice(0, limit);
  const nextCursor = hasMore ? page[page.length - 1]?.id ?? null : null;

  return {
    messages: page.reverse().map((message) => ({
      id: message.id,
      userId: message.userId,
      senderName: message.user.name,
      body: message.deletedAt ? "" : message.body,
      createdAt: message.createdAt,
      deleted: Boolean(message.deletedAt),
    })),
    nextCursor,
  };
}

export async function postMessage(
  rawCode: string,
  userId: string,
  body: string,
): Promise<RoomMessageView> {
  const trimmed = body.trim();
  if (
    trimmed.length === 0 ||
    trimmed.length > ROOM_LIMITS.maxMessageLength
  ) {
    throw new AppError("CHAT_REJECTED", 422, "消息长度不合法");
  }

  const { roomId, code, status } = await requireRoomMember(rawCode, userId);
  if (status === ROOM_STATUS.CLOSED) {
    throw new AppError("ROOM_CLOSED", 409, "房间已关闭");
  }

  const message = await prisma.chatMessage.create({
    data: { roomId, userId, body: trimmed },
    include: { user: { select: { name: true } } },
  });

  roomHub.publish(code, {
    type: "room.chat",
    data: { code, messageId: message.id },
  });

  return {
    id: message.id,
    userId: message.userId,
    senderName: message.user.name,
    body: message.body,
    createdAt: message.createdAt,
    deleted: false,
  };
}

export async function deleteMessageAsAdmin(
  adminId: string,
  messageId: string,
): Promise<void> {
  const result = await prisma.$transaction(async (tx) => {
    const message = await tx.chatMessage.findUnique({
      where: { id: messageId },
      include: { room: { select: { code: true } } },
    });
    if (!message) throw new AppError("NOT_FOUND", 404, "消息不存在");
    if (message.deletedAt) {
      return { code: message.room.code, changed: false };
    }

    await tx.chatMessage.update({
      where: { id: messageId },
      data: { deletedAt: new Date(), deletedById: adminId },
    });

    await writeAdminAudit(
      {
        actorId: adminId,
        action: "CHAT_MESSAGE_DELETED",
        targetType: "ChatMessage",
        targetId: messageId,
        detail: {
          roomId: message.roomId,
          senderId: message.userId,
        },
      },
      tx,
    );

    return { code: message.room.code, changed: true };
  });

  if (result.changed) {
    roomHub.publish(result.code, {
      type: "room.chat.deleted",
      data: { code: result.code, messageId },
    });
  }
}
