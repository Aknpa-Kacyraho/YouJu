import { prisma } from "@/platform/db/client";
import { writeAdminAudit } from "@/platform/audit/log";

export async function failSettle(input: {
  gameId: string;
  dayNumber: number;
  adminId: string;
  attemptId: string;
  stage: "compute" | "apply";
  errorCode: string;
}): Promise<boolean> {
  return prisma.$transaction(async (tx) => {
    const day = await tx.gameDay.findUnique({
      where: {
        gameId_dayNumber: {
          gameId: input.gameId,
          dayNumber: input.dayNumber,
        },
      },
      select: {
        id: true,
        status: true,
        settleAttemptId: true,
      },
    });
    if (
      !day ||
      day.status !== "SETTLING" ||
      day.settleAttemptId !== input.attemptId
    ) {
      return false;
    }

    const updated = await tx.gameDay.updateMany({
      where: {
        id: day.id,
        status: "SETTLING",
        settleAttemptId: input.attemptId,
      },
      data: {
        status: "LOCKED",
        settleAttemptId: null,
        settleStartedAt: null,
        settledAt: null,
        settledById: null,
        settledRevision: null,
        settleError: input.errorCode,
      },
    });
    if (updated.count !== 1) {
      return false;
    }

    await writeAdminAudit(
      {
        actorId: input.adminId,
        action: "SETTLE_FAILED",
        targetType: "GameDay",
        targetId: day.id,
        detail: {
          gameId: input.gameId,
          dayNumber: input.dayNumber,
          attemptId: input.attemptId,
          stage: input.stage,
          errorCode: input.errorCode,
        },
      },
      tx,
    );

    return true;
  });
}
