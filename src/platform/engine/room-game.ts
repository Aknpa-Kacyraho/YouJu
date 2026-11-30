import type { Prisma } from "@/generated/prisma/client";
import { AppError } from "@/lib/errors";
import type { AnyGameDefinition, PlayerRef } from "@/games/contract";
import { ROOM_STATUS, type RoomStatusValue } from "@/platform/rooms/constants";
import { createGameState, readRuntimeStatus } from "./definitions";

/**
 * 开局与 rematch 共用的 Room 读取形状。
 * 参与者快照必须来自同一份 RoomMember 数据，避免两处逻辑漂移。
 */
export const roomWithMembersInclude = {
  members: {
    orderBy: [{ joinedAt: "asc" as const }, { id: "asc" as const }],
    include: {
      user: { select: { name: true, isAnonymous: true } },
    },
  },
} satisfies Prisma.RoomInclude;

export type RoomWithMembers = Prisma.RoomGetPayload<{
  include: typeof roomWithMembersInclude;
}>;

export function participantSnapshot(room: RoomWithMembers): PlayerRef[] {
  return [...room.members]
    .sort((left, right) => left.seat - right.seat)
    .map((member) => ({
      userId: member.userId,
      seat: member.seat,
      displayName: member.user.name,
    }));
}

export interface CreateRoomGameInput {
  room: RoomWithMembers;
  definition: AnyGameDefinition;
  gameType: string;
  config: unknown;
  seed: string;
  now: number;
  createdById: string;
  /** start 为 LOBBY；rematch 为 FINISHED。 */
  expectedStatus: RoomStatusValue;
  /** start 为 null；rematch 为上一局 gameId。 */
  expectedGameId: string | null;
}

/**
 * 在调用方事务内创建 Game + GamePlayer，并条件更新 Room 进入 IN_GAME。
 * 条件更新失败会抛 CONFLICT，事务整体回滚，不留下孤儿 Game/GamePlayer。
 */
export async function createRoomGameInTransaction(
  tx: Prisma.TransactionClient,
  input: CreateRoomGameInput,
): Promise<{ gameId: string; roomVersion: number }> {
  const { room, definition } = input;
  const players = participantSnapshot(room);
  const state = createGameState(definition, {
    mode: "quick",
    players,
    config: input.config,
    seed: input.seed,
    now: input.now,
  });
  const runtime = readRuntimeStatus(definition, state);

  const game = await tx.game.create({
    data: {
      gameType: input.gameType,
      mode: "QUICK",
      status: "ACTIVE",
      state: state as Prisma.InputJsonValue,
      schemaVersion: definition.stateVersion,
      revision: 0,
      seed: input.seed,
      config: input.config as Prisma.InputJsonValue,
      phase: runtime.phase,
      deadlineAt: runtime.deadlineAt ? new Date(runtime.deadlineAt) : null,
      createdById: input.createdById,
      players: {
        create: [...room.members]
          .sort((left, right) => left.seat - right.seat)
          .map((member) => ({
            userId: member.userId,
            seat: member.seat,
            displayName: member.user.name,
            isAnonymous: member.user.isAnonymous,
          })),
      },
    },
  });

  // 条件更新保证并发开局/再来一局只有一个请求成功；gameId 唯一约束兜底。
  const roomUpdate = await tx.room.updateMany({
    where: {
      id: room.id,
      status: input.expectedStatus,
      gameId: input.expectedGameId,
      version: room.version,
    },
    data: {
      status: ROOM_STATUS.IN_GAME,
      gameType: input.gameType,
      gameId: game.id,
      version: { increment: 1 },
    },
  });

  if (roomUpdate.count !== 1) {
    throw new AppError("CONFLICT", 409, "房间状态已变化，请刷新后重试");
  }

  return { gameId: game.id, roomVersion: room.version + 1 };
}
