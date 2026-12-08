import { AppError } from "@/lib/errors";
import { prisma } from "@/platform/db/client";
import { writeAdminAudit } from "@/platform/audit/log";
import { endGame } from "./game-abandon";
import { requireGameDefinition } from "./definitions";

export interface AdminEndGameInput {
  adminId: string;
  gameId: string;
  reason: string;
}

/**
 * 管理员强制结束长期对局。
 * 普通玩家不能通过认输/关闭房间绕过；这里只允许 long-running 对局。
 */
export async function adminEndGame(input: AdminEndGameInput) {
  const game = await prisma.game.findUnique({
    where: { id: input.gameId },
    include: { room: { select: { code: true, status: true } } },
  });
  if (!game) throw new AppError("NOT_FOUND", 404, "对局不存在");

  let lifecycle: "match" | "daily" = "match";
  try {
    lifecycle = requireGameDefinition(game.gameType).meta.lifecycle ?? "match";
  } catch {
    // 未知类型按普通对局拒绝，避免误结束。
  }
  if (game.mode !== "PERSISTENT" && lifecycle !== "daily") {
    throw new AppError("CONFLICT", 409, "只有长期对局可以由管理员结束");
  }

  const result = await endGame({
    gameId: game.id,
    result: "CANCELLED",
    endReason: "ADMIN_ENDED",
    reason: input.reason,
  });

  if (!result.idempotent) {
    await writeAdminAudit({
      actorId: input.adminId,
      action: "ADMIN_GAME_ENDED",
      targetType: "Game",
      targetId: game.id,
      detail: {
        gameType: game.gameType,
        mode: game.mode,
        previousStatus: game.status,
        previousRoomStatus: game.room?.status ?? null,
        roomCode: game.room?.code ?? null,
        reason: input.reason,
      },
    });
  }

  return result;
}
