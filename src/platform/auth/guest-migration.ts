import type { Prisma } from "@/generated/prisma/client";
import { writeAdminAudit } from "@/platform/audit/log";
import { prisma } from "@/platform/db/client";

export type GuestMigrationStep = (
  tx: Prisma.TransactionClient,
  anonymousUserId: string,
  newUserId: string,
) => Promise<void>;

/**
 * P1 阶段还没有 GamePlayer/GameAction/Submission 等游戏表；
 * P2 引入后在此追加迁移步骤，并补充对应的失败回滚测试。
 * 每个步骤必须在传入的事务内完成，冲突时抛错。
 */
export const GUEST_MIGRATION_STEPS: GuestMigrationStep[] = [];

export interface GuestLinkInput {
  anonymousUserId: string;
  newUserId: string;
}

export interface GuestLinkResult {
  id: string;
  anonymousUserId: string;
  newUserId: string;
  status: string;
  createdAt: Date;
}

/**
 * Better Auth onLinkAccount 的回调体。
 * 必须在单事务内完成迁移与 GuestLink 写入；抛错会让 Better Auth 保留匿名用户。
 */
export async function runGuestLinkMigration(
  input: GuestLinkInput,
  steps: readonly GuestMigrationStep[] = GUEST_MIGRATION_STEPS,
): Promise<GuestLinkResult> {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.guestLink.findUnique({
      where: {
        anonymousUserId_newUserId: {
          anonymousUserId: input.anonymousUserId,
          newUserId: input.newUserId,
        },
      },
    });

    if (existing) {
      return existing;
    }

    for (const step of steps) {
      await step(tx, input.anonymousUserId, input.newUserId);
    }

    const link = await tx.guestLink.create({
      data: {
        anonymousUserId: input.anonymousUserId,
        newUserId: input.newUserId,
        status: "COMPLETED",
        detail: { steps: steps.length },
      },
    });

    await writeAdminAudit(
      {
        actorId: input.newUserId,
        action: "GUEST_LINKED",
        targetType: "GuestLink",
        targetId: link.id,
        detail: {
          anonymousUserId: input.anonymousUserId,
          newUserId: input.newUserId,
        },
      },
      tx,
    );

    return link;
  });
}
