import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/platform/db/client";

export interface AdminAuditInput {
  actorId: string;
  action: string;
  targetType: string;
  targetId?: string | null;
  detail?: Record<string, unknown> | null;
}

type AuditWriter = Pick<Prisma.TransactionClient, "adminAuditLog">;

export async function writeAdminAudit(
  input: AdminAuditInput,
  tx?: AuditWriter,
): Promise<void> {
  const writer = tx ?? prisma;
  await writer.adminAuditLog.create({
    data: {
      actorId: input.actorId,
      action: input.action,
      targetType: input.targetType,
      targetId: input.targetId ?? null,
      ...(input.detail === undefined || input.detail === null
        ? {}
        : { detail: input.detail as Prisma.InputJsonValue }),
    },
  });
}
