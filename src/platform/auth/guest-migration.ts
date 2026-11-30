import type { Prisma } from "@/generated/prisma/client";
import { writeAdminAudit } from "@/platform/audit/log";
import { prisma } from "@/platform/db/client";

export type GuestMigrationStep = (
  tx: Prisma.TransactionClient,
  anonymousUserId: string,
  newUserId: string,
) => Promise<void>;

/**
 * 游客升级时必须把旧匿名用户的所有外键迁移到新注册用户。
 * 顺序不重要，但任何唯一约束冲突都必须抛错，让整个事务回滚并保留匿名用户。
 */
export const GUEST_MIGRATION_STEPS: GuestMigrationStep[] = [
  async (tx, anonymousUserId, newUserId) => {
    await tx.room.updateMany({
      where: { hostId: anonymousUserId },
      data: { hostId: newUserId },
    });
  },
  async (tx, anonymousUserId, newUserId) => {
    await tx.roomMember.updateMany({
      where: { userId: anonymousUserId },
      data: { userId: newUserId },
    });
  },
  async (tx, anonymousUserId, newUserId) => {
    await tx.game.updateMany({
      where: { createdById: anonymousUserId },
      data: { createdById: newUserId },
    });
  },
  async (tx, anonymousUserId, newUserId) => {
    await tx.gamePlayer.updateMany({
      where: { userId: anonymousUserId },
      data: { userId: newUserId },
    });
  },
  async (tx, anonymousUserId, newUserId) => {
    await tx.gameAction.updateMany({
      where: { actorId: anonymousUserId },
      data: { actorId: newUserId },
    });
  },
  async (tx, anonymousUserId, newUserId) => {
    await tx.chatMessage.updateMany({
      where: { userId: anonymousUserId },
      data: { userId: newUserId },
    });
  },
  async (tx, anonymousUserId, newUserId) => {
    await tx.chatMessage.updateMany({
      where: { deletedById: anonymousUserId },
      data: { deletedById: newUserId },
    });
  },
  async (tx, anonymousUserId, newUserId) => {
    await tx.inviteRedemption.updateMany({
      where: { userId: anonymousUserId },
      data: { userId: newUserId },
    });
  },
];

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
