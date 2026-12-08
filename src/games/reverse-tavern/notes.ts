import type { Prisma } from "@/generated/prisma/client";
import { AppError } from "@/lib/errors";
import { prisma } from "@/platform/db/client";
import { parseReverseState } from "./rules/state";
import type { DailyNote } from "./rules/types";

export interface ReverseNoteView extends DailyNote {
  isMine: boolean;
}

function toView(notes: DailyNote[], seat: number): ReverseNoteView[] {
  return notes.map((note) => ({ ...note, isMine: note.seat === seat }));
}

async function loadMembership(gameId: string, userId: string) {
  const game = await prisma.game.findUnique({
    where: { id: gameId },
    include: {
      players: { select: { userId: true, seat: true } },
    },
  });
  if (!game || game.gameType !== "reverse-tavern") {
    throw new AppError("NOT_FOUND", 404, "对局不存在");
  }
  const player = game.players.find((entry) => entry.userId === userId);
  if (!player) throw new AppError("FORBIDDEN", 403, "你不是该对局玩家");
  return { game, player, state: parseReverseState(game.state) };
}

export async function listReverseNotes(
  gameId: string,
  userId: string,
): Promise<{ notes: ReverseNoteView[]; chapter: number }> {
  const { player, state } = await loadMembership(gameId, userId);
  return {
    notes: toView(state.shared.notes, player.seat),
    chapter: state.chapter,
  };
}

export async function saveReverseNote(input: {
  gameId: string;
  userId: string;
  body: string;
}): Promise<{ notes: ReverseNoteView[]; chapter: number }> {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const { game, player, state } = await loadMembership(
      input.gameId,
      input.userId,
    );
    if (game.status !== "ACTIVE" || state.phase !== "playing") {
      throw new AppError("CONFLICT", 409, "故事已经结束，留言已锁定");
    }

    const body = input.body.trim();
    if (body.length < 1 || body.length > 100) {
      throw new AppError("VALIDATION_FAILED", 400, "留言需要 1–100 个字");
    }
    const author =
      state.players.find((entry) => entry.seat === player.seat)?.ocName ??
      `座位 ${player.seat + 1}`;
    const chapter = state.chapter;
    const existing = state.shared.notes.find(
      (note) => note.seat === player.seat && note.chapter === chapter,
    );
    if (existing) {
      existing.body = body;
      existing.author = author;
    } else {
      state.shared.notes.push({
        chapter,
        seat: player.seat,
        author,
        body,
      });
    }

    const updated = await prisma.game.updateMany({
      where: {
        id: game.id,
        status: "ACTIVE",
        updatedAt: game.updatedAt,
      },
      data: {
        state: state as unknown as Prisma.InputJsonValue,
      },
    });
    if (updated.count === 1) {
      return {
        notes: toView(state.shared.notes, player.seat),
        chapter,
      };
    }
  }
  throw new AppError("CONFLICT", 409, "章节刚刚推进，请刷新后再留言");
}
