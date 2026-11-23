import { randomBytes } from "node:crypto";
import { AppError } from "@/lib/errors";
import { writeAdminAudit } from "@/platform/audit/log";
import { prisma } from "@/platform/db/client";

const RESERVATION_TTL_MS = 15 * 60 * 1000;
const CODE_ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const CODE_LENGTH = 12;

export interface CreateInviteInput {
  maxUses: number;
  expiresAt?: Date | null;
  note?: string | null;
}

export interface InviteSummary {
  id: string;
  code: string;
  maxUses: number;
  usedCount: number;
  remaining: number;
  expiresAt: Date | null;
  revokedAt: Date | null;
  note: string | null;
  createdAt: Date;
  redemptions: Array<{
    id: string;
    email: string;
    status: string;
    userId: string | null;
    createdAt: Date;
    consumedAt: Date | null;
  }>;
}

export function normalizeInviteCode(raw: string): string {
  return raw.toUpperCase().replace(/[^0-9A-Z]/g, "");
}

function generateCode(): string {
  const bytes = randomBytes(CODE_LENGTH);
  let code = "";
  for (const byte of bytes) {
    code += CODE_ALPHABET.charAt(byte % CODE_ALPHABET.length);
  }
  return code;
}

export function maskEmail(email: string): string {
  const [local, domain] = email.split("@");
  if (!local || !domain) return "***";
  const visible = local.slice(0, 1);
  return `${visible}***@${domain}`;
}

function assertMaxUses(maxUses: number): void {
  if (!Number.isInteger(maxUses) || maxUses < 1 || maxUses > 100) {
    throw new AppError("VALIDATION_FAILED", 400, "使用次数必须在 1～100 之间");
  }
}

export async function createInvite(
  actorId: string,
  input: CreateInviteInput,
) {
  assertMaxUses(input.maxUses);

  if (input.expiresAt && input.expiresAt.getTime() <= Date.now()) {
    throw new AppError("VALIDATION_FAILED", 400, "过期时间必须晚于当前时间");
  }

  const note = input.note?.trim() || null;
  if (note && note.length > 200) {
    throw new AppError("VALIDATION_FAILED", 400, "备注不能超过 200 字符");
  }

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const code = generateCode();
    try {
      return await prisma.$transaction(async (tx) => {
        const invite = await tx.inviteCode.create({
          data: {
            code,
            createdById: actorId,
            maxUses: input.maxUses,
            expiresAt: input.expiresAt ?? null,
            note,
          },
        });

        await writeAdminAudit(
          {
            actorId,
            action: "INVITE_CREATED",
            targetType: "InviteCode",
            targetId: invite.id,
            detail: {
              maxUses: invite.maxUses,
              expiresAt: invite.expiresAt?.toISOString() ?? null,
            },
          },
          tx,
        );

        return invite;
      });
    } catch (error) {
      if ((error as { code?: string }).code === "P2002") continue;
      throw error;
    }
  }

  throw new AppError("INTERNAL", 500, "邀请码生成失败，请重试");
}

export async function revokeInvite(
  actorId: string,
  inviteId: string,
): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const updated = await tx.inviteCode.updateMany({
      where: { id: inviteId, revokedAt: null },
      data: { revokedAt: new Date() },
    });

    if (updated.count === 0) {
      const invite = await tx.inviteCode.findUnique({ where: { id: inviteId } });
      if (!invite) {
        throw new AppError("NOT_FOUND", 404, "邀请码不存在");
      }
      // 已撤销视为幂等成功。
      return;
    }

    await writeAdminAudit(
      {
        actorId,
        action: "INVITE_REVOKED",
        targetType: "InviteCode",
        targetId: inviteId,
      },
      tx,
    );
  });
}

/**
 * 释放过期预占。只能释放仍为 PENDING 的记录，避免并发重复扣减。
 */
export async function releaseExpiredReservations(
  now = new Date(),
): Promise<number> {
  const expired = await prisma.inviteRedemption.findMany({
    where: { status: "PENDING", expiresAt: { lte: now } },
    select: { id: true, email: true },
    take: 100,
  });

  let released = 0;
  for (const item of expired) {
    // 处理“用户已创建但 consume 前进程崩溃”的窗口：
    // 若邮箱已有用户，按消费处理，绝不释放名额造成超额使用。
    const existing = await prisma.user.findUnique({
      where: { email: item.email },
      select: { id: true },
    });

    if (existing) {
      await consumeInvite(item.id, existing.id).catch(() => undefined);
      continue;
    }

    if (await releaseInvite(item.id)) {
      released += 1;
    }
  }
  return released;
}

export interface ReservedInvite {
  redemptionId: string;
  inviteId: string;
  email: string;
  expiresAt: Date;
}

/**
 * 第一阶段的独立事务：条件占用 usedCount 并写 PENDING 预占。
 * 调用方随后在事务外执行 Better Auth 注册，再 consume 或 release。
 */
export async function reserveInvite(
  rawCode: string,
  email: string,
  now = new Date(),
): Promise<ReservedInvite> {
  const code = normalizeInviteCode(rawCode);
  if (!code) {
    throw new AppError("INVITE_INVALID", 422, "邀请码无效");
  }

  const normalizedEmail = email.trim().toLowerCase();

  return prisma.$transaction(async (tx) => {
    const invite = await tx.inviteCode.findUnique({ where: { code } });
    if (!invite) {
      throw new AppError("INVITE_INVALID", 422, "邀请码无效");
    }
    if (invite.revokedAt) {
      throw new AppError("INVITE_REVOKED", 422, "邀请码已撤销");
    }
    if (invite.expiresAt && invite.expiresAt.getTime() <= now.getTime()) {
      throw new AppError("INVITE_EXPIRED", 422, "邀请码已过期");
    }
    if (invite.usedCount >= invite.maxUses) {
      throw new AppError("INVITE_EXHAUSTED", 409, "邀请码使用次数已用尽");
    }

    const updated = await tx.inviteCode.updateMany({
      where: {
        id: invite.id,
        revokedAt: null,
        usedCount: { lt: invite.maxUses },
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
      },
      data: { usedCount: { increment: 1 } },
    });

    if (updated.count !== 1) {
      throw new AppError("INVITE_EXHAUSTED", 409, "邀请码使用次数已用尽");
    }

    const expiresAt = new Date(now.getTime() + RESERVATION_TTL_MS);
    const redemption = await tx.inviteRedemption.create({
      data: {
        inviteId: invite.id,
        email: normalizedEmail,
        status: "PENDING",
        expiresAt,
      },
    });

    return {
      redemptionId: redemption.id,
      inviteId: invite.id,
      email: normalizedEmail,
      expiresAt,
    };
  });
}

/**
 * 注册成功后标记消费。重复调用是幂等的；不会释放名额。
 */
export async function consumeInvite(
  redemptionId: string,
  userId: string,
): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const updated = await tx.inviteRedemption.updateMany({
      where: { id: redemptionId, status: "PENDING" },
      data: {
        status: "CONSUMED",
        userId,
        consumedAt: new Date(),
      },
    });

    if (updated.count === 1) return;

    const current = await tx.inviteRedemption.findUnique({
      where: { id: redemptionId },
    });
    if (!current) {
      throw new AppError("NOT_FOUND", 404, "邀请码预占记录不存在");
    }
    if (current.status === "CONSUMED" && current.userId === userId) return;

    throw new AppError("CONFLICT", 409, "邀请码预占状态不一致");
  });
}

/**
 * 注册失败/过期时释放。只有 PENDING 能释放，重复调用不会重复扣减。
 */
export async function releaseInvite(
  redemptionId: string,
): Promise<boolean> {
  return prisma.$transaction(async (tx) => {
    const redemption = await tx.inviteRedemption.findUnique({
      where: { id: redemptionId },
    });
    if (!redemption || redemption.status !== "PENDING") return false;

    const updated = await tx.inviteRedemption.updateMany({
      where: { id: redemptionId, status: "PENDING" },
      data: { status: "RELEASED", releasedAt: new Date() },
    });

    if (updated.count !== 1) return false;

    await tx.inviteCode.updateMany({
      where: { id: redemption.inviteId, usedCount: { gt: 0 } },
      data: { usedCount: { decrement: 1 } },
    });

    return true;
  });
}

export async function listInvites(): Promise<InviteSummary[]> {
  await releaseExpiredReservations();

  const invites = await prisma.inviteCode.findMany({
    orderBy: { createdAt: "desc" },
    include: {
      redemptions: {
        orderBy: { createdAt: "desc" },
        take: 20,
        select: {
          id: true,
          email: true,
          status: true,
          userId: true,
          createdAt: true,
          consumedAt: true,
        },
      },
    },
  });

  return invites.map((invite) => ({
    id: invite.id,
    code: invite.code,
    maxUses: invite.maxUses,
    usedCount: invite.usedCount,
    remaining: Math.max(0, invite.maxUses - invite.usedCount),
    expiresAt: invite.expiresAt,
    revokedAt: invite.revokedAt,
    note: invite.note,
    createdAt: invite.createdAt,
    redemptions: invite.redemptions.map((redemption) => ({
      ...redemption,
      email: maskEmail(redemption.email),
    })),
  }));
}

export async function getInvite(inviteId: string): Promise<InviteSummary> {
  await releaseExpiredReservations();

  const invite = await prisma.inviteCode.findUnique({
    where: { id: inviteId },
    include: {
      redemptions: {
        orderBy: { createdAt: "desc" },
        take: 100,
        select: {
          id: true,
          email: true,
          status: true,
          userId: true,
          createdAt: true,
          consumedAt: true,
        },
      },
    },
  });

  if (!invite) {
    throw new AppError("NOT_FOUND", 404, "邀请码不存在");
  }

  return {
    id: invite.id,
    code: invite.code,
    maxUses: invite.maxUses,
    usedCount: invite.usedCount,
    remaining: Math.max(0, invite.maxUses - invite.usedCount),
    expiresAt: invite.expiresAt,
    revokedAt: invite.revokedAt,
    note: invite.note,
    createdAt: invite.createdAt,
    redemptions: invite.redemptions.map((redemption) => ({
      ...redemption,
      email: maskEmail(redemption.email),
    })),
  };
}
