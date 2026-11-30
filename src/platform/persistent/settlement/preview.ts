import type { GameOutcome } from "@/games/contract";
import type { JsonObject } from "@/games/shared/json";
import { AppError } from "@/lib/errors";
import { writeAdminAudit } from "@/platform/audit/log";
import { prisma } from "@/platform/db/client";
import { requireActiveAdmin } from "../day-service";
import { computeSettlement, loadSettlementContext } from "./context";

export interface PreviewDayResult {
  gameId: string;
  dayNumber: number;
  previewHash: string;
  previewedAt: Date;
  revision: number;
  schemaVersion: number;
  rulesVersion: number;
  report: JsonObject;
  outcome: GameOutcome | null;
  submittedCount: number;
  participantCount: number;
}

export async function previewDay(input: {
  gameId: string;
  dayNumber: number;
  adminId: string;
  now?: number;
}): Promise<PreviewDayResult> {
  const now = input.now ?? Date.now();
  const context = await loadSettlementContext({
    gameId: input.gameId,
    dayNumber: input.dayNumber,
    expectedStatus: "LOCKED",
  });
  const computed = computeSettlement(context, "PREVIEW_FAILED");
  const previewHash = context.previewHash;
  const previewedAt = new Date(now);

  await prisma.$transaction(async (tx) => {
    await requireActiveAdmin(tx, input.adminId);

    const updated = await tx.gameDay.updateMany({
      where: {
        id: context.day.id,
        status: "LOCKED",
        voidedAt: null,
        settlementSeed: context.day.settlementSeed,
      },
      data: {
        previewHash,
        previewedAt,
      },
    });
    if (updated.count !== 1) {
      throw new AppError("DAY_STATE_CONFLICT", 409, "GameDay 状态已变化");
    }

    await writeAdminAudit(
      {
        actorId: input.adminId,
        action: "DAY_PREVIEWED",
        targetType: "GameDay",
        targetId: context.day.id,
        detail: {
          gameId: context.game.id,
          dayNumber: context.day.dayNumber,
          previewHash,
          revision: context.game.revision,
          schemaVersion: context.game.schemaVersion,
          rulesVersion: context.rulesVersion,
          submittedCount: context.submissions.length,
          participantCount: context.players.length,
        },
      },
      tx,
    );
  });

  return {
    gameId: context.game.id,
    dayNumber: context.day.dayNumber,
    previewHash,
    previewedAt,
    revision: context.game.revision,
    schemaVersion: context.game.schemaVersion,
    rulesVersion: context.rulesVersion,
    report: computed.report,
    outcome: computed.outcome,
    submittedCount: context.submissions.length,
    participantCount: context.players.length,
  };
}
