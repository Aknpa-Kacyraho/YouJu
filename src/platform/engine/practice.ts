import { AppError } from "@/lib/errors";
import { prisma } from "@/platform/db/client";
import { ROOM_STATUS } from "@/platform/rooms/constants";
import { createRoom } from "@/platform/rooms/service";
import { ensurePracticeBotUser } from "./bots";
import { startRoomGame } from "./start-game";

export interface PracticeGameResult {
  roomCode: string;
  gameId: string;
}

/**
 * 2 人《落槌》练习局：真人房主 + 系统机器人。
 * 机器人没有账号、不能登录；练习局不进入赛后评价统计。
 */
export async function createAuctionPractice(
  userId: string,
): Promise<PracticeGameResult> {
  const botId = await ensurePracticeBotUser();
  const room = await createRoom(userId, {
    name: "落槌练习",
    maxPlayers: 2,
  });

  try {
    await prisma.roomMember.create({
      data: { roomId: room.id, userId: botId, seat: 1 },
    });
    const started = await startRoomGame({
      roomCode: room.code,
      hostUserId: userId,
      gameType: "auction",
      config: {},
    });
    return { roomCode: room.code, gameId: started.gameId };
  } catch (error) {
    await prisma.room.updateMany({
      where: { id: room.id, status: ROOM_STATUS.LOBBY },
      data: {
        status: ROOM_STATUS.CLOSED,
        closedAt: new Date(),
        version: { increment: 1 },
      },
    });
    if (error instanceof AppError) throw error;
    throw new AppError("INTERNAL", 500, "创建练习局失败，请重试");
  }
}
