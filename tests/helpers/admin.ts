import { prisma } from "@/platform/db/client";

/**
 * 测试夹具：把用户设为已绑定 TOTP 的管理员。
 * 仅用于不测试绑定流程的既有管理 API 测试；真正的 TOTP 流程测试使用
 * /two-factor/enable + /two-factor/verify-totp。
 */
export async function grantAdminWithTotp(userId: string): Promise<void> {
  await prisma.user.update({
    where: { id: userId },
    data: { role: "ADMIN", twoFactorEnabled: true },
  });

  const existing = await prisma.twoFactor.findFirst({
    where: { userId },
    select: { id: true },
  });

  if (existing) {
    await prisma.twoFactor.update({
      where: { id: existing.id },
      data: { verified: true },
    });
    return;
  }

  await prisma.twoFactor.create({
    data: {
      id: crypto.randomUUID(),
      userId,
      secret: "test-only-secret-not-a-real-totp",
      backupCodes: "test-only-backup-codes",
      verified: true,
    },
  });
}
