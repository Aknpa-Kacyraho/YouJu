import { prisma } from "@/platform/db/client";
import { writeAdminAudit } from "@/platform/audit/log";
import { ensureSystemActor } from "@/platform/audit/system-actor";

/**
 * 启动恢复只处理仍为 SETTLING 的 Day。
 * 已提交的 apply 会把 Day 改为 SETTLED，因此不会被覆盖。
 */
export async function recoverSettlingDays(now = Date.now()): Promise<number> {
  const days = await prisma.gameDay.findMany({
    where: { status: "SETTLING" },
    select: { id: true },
    orderBy: { id: "asc" },
  });
  if (days.length === 0) return 0;

  const systemActorId = await ensureSystemActor();

  let recovered = 0;
  for (const item of days) {
    const changed = await prisma.$transaction(async (tx) => {
      const day = await tx.gameDay.findUnique({
        where: { id: item.id },
        select: {
          id: true,
          gameId: true,
          dayNumber: true,
          status: true,
          settleAttemptId: true,
        },
      });
      if (!day || day.status !== "SETTLING") {
        return false;
      }

      const updated = await tx.gameDay.updateMany({
        where: { id: day.id, status: "SETTLING" },
        data: {
          status: "LOCKED",
          settleAttemptId: null,
          settleStartedAt: null,
          settledAt: null,
          settledById: null,
          settledRevision: null,
          settleError: "interrupted",
          interruptedAt: new Date(now),
        },
      });
      if (updated.count !== 1) {
        return false;
      }

      await writeAdminAudit(
        {
          actorId: systemActorId,
          action: "SETTLE_INTERRUPTED",
          targetType: "GameDay",
          targetId: day.id,
          detail: {
            gameId: day.gameId,
            dayNumber: day.dayNumber,
            attemptId: day.settleAttemptId,
            interruptedAt: new Date(now).toISOString(),
            actorType: "SYSTEM",
          },
        },
        tx,
      );

      return true;
    });

    if (changed) recovered += 1;
  }

  return recovered;
}
