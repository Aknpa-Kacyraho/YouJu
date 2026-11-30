import { writeAdminAudit } from "@/platform/audit/log";
import { logger } from "@/lib/logger";
import { prisma } from "@/platform/db/client";
import { gameHub } from "@/platform/realtime/game-hub";
import { roomHub } from "@/platform/realtime/room-hub";

export type SessionRevocationAuditAction =
  | "USER_SESSIONS_REVOKED"
  | "ALL_SESSIONS_REVOKED";

export interface SessionRevocationResult {
  revokedSessions: number;
  sessionIds: string[];
}

export interface RevokeUserSessionsInput {
  userId: string;
  actorId?: string;
  audit?: SessionRevocationAuditAction;
  detail?: Record<string, unknown>;
}

export interface RevokeAllSessionsInput {
  actorId?: string;
  audit?: SessionRevocationAuditAction;
  detail?: Record<string, unknown>;
}

export interface RevokeOtherSessionsInput {
  userId: string;
  keepToken: string;
  actorId?: string;
  audit?: SessionRevocationAuditAction;
  detail?: Record<string, unknown>;
}

export interface RevokeSessionByIdInput {
  sessionId: string;
}

function requireAuditActor(input: {
  actorId?: string;
  audit?: SessionRevocationAuditAction;
}): string | null {
  if (!input.audit) return null;
  if (!input.actorId) {
    throw new Error("actorId is required when session revocation audit is enabled");
  }
  return input.actorId;
}

/**
 * 同一进程内的 Session 撤销只在事务提交后断连；事务内绝不触碰 Hub。
 * Hub 断连失败不回滚已成功的 Session 删除，也不把请求变成 500。
 */
function disconnectRevokedSessions(sessionIds: readonly string[]): void {
  if (sessionIds.length === 0) return;

  try {
    roomHub.disconnectSessions(sessionIds);
  } catch {
    // 断开失败不能覆盖已提交的撤销；下次鉴权/过期兜底。
    logger.error("session_revocation_room_hub_failed");
  }

  try {
    gameHub.disconnectSessions(sessionIds);
  } catch {
    logger.error("session_revocation_game_hub_failed");
  }
}

/** 删除指定用户的全部 Session，并在提交后断连。 */
export async function revokeUserSessions(
  input: RevokeUserSessionsInput,
): Promise<SessionRevocationResult> {
  const auditActorId = requireAuditActor(input);

  const result = await prisma.$transaction(async (tx) => {
    const sessions = await tx.session.findMany({
      where: { userId: input.userId },
      select: { id: true },
    });
    const deleted = await tx.session.deleteMany({
      where: { userId: input.userId },
    });

    if (input.audit && auditActorId) {
      await writeAdminAudit(
        {
          actorId: auditActorId,
          action: input.audit,
          targetType: "User",
          targetId: input.userId,
          detail: {
            ...(input.detail ?? {}),
            revokedSessions: deleted.count,
          },
        },
        tx,
      );
    }

    return {
      revokedSessions: deleted.count,
      sessionIds: sessions.map((session) => session.id),
    };
  });

  disconnectRevokedSessions(result.sessionIds);
  return result;
}

/** 删除全部 Session，并在提交后按被删 ID 断连。 */
export async function revokeAllSessions(
  input: RevokeAllSessionsInput = {},
): Promise<SessionRevocationResult> {
  const auditActorId = requireAuditActor(input);

  const result = await prisma.$transaction(async (tx) => {
    const sessions = await tx.session.findMany({ select: { id: true } });
    const deleted = await tx.session.deleteMany();

    if (input.audit && auditActorId) {
      await writeAdminAudit(
        {
          actorId: auditActorId,
          action: input.audit,
          targetType: "Session",
          detail: {
            ...(input.detail ?? {}),
            revokedSessions: deleted.count,
          },
        },
        tx,
      );
    }

    return {
      revokedSessions: deleted.count,
      sessionIds: sessions.map((session) => session.id),
    };
  });

  disconnectRevokedSessions(result.sessionIds);
  return result;
}

/** 删除某用户除 keepToken 外的全部 Session；用于管理员 TOTP 保留新会话。 */
export async function revokeOtherSessions(
  input: RevokeOtherSessionsInput,
): Promise<SessionRevocationResult> {
  if (!input.keepToken) {
    return { revokedSessions: 0, sessionIds: [] };
  }

  const auditActorId = requireAuditActor(input);
  const where = {
    userId: input.userId,
    token: { not: input.keepToken },
  };

  const result = await prisma.$transaction(async (tx) => {
    const sessions = await tx.session.findMany({
      where,
      select: { id: true },
    });
    const deleted = await tx.session.deleteMany({ where });

    if (input.audit && auditActorId) {
      await writeAdminAudit(
        {
          actorId: auditActorId,
          action: input.audit,
          targetType: "User",
          targetId: input.userId,
          detail: {
            ...(input.detail ?? {}),
            revokedSessions: deleted.count,
          },
        },
        tx,
      );
    }

    return {
      revokedSessions: deleted.count,
      sessionIds: sessions.map((session) => session.id),
    };
  });

  disconnectRevokedSessions(result.sessionIds);
  return result;
}

/**
 * 按 Session ID 删除并断连；用于 Better Auth sign-out 之后的精确清理。
 * Better Auth 可能已删除该行，此时仍按传入 ID 断连，且不触碰同用户其他 Session。
 */
export async function revokeSessionById(
  input: RevokeSessionByIdInput,
): Promise<SessionRevocationResult> {
  if (!input.sessionId) {
    return { revokedSessions: 0, sessionIds: [] };
  }

  const result = await prisma.$transaction(async (tx) => {
    const sessions = await tx.session.findMany({
      where: { id: input.sessionId },
      select: { id: true },
    });
    const deleted = await tx.session.deleteMany({
      where: { id: input.sessionId },
    });

    return {
      revokedSessions: deleted.count,
      sessionIds: sessions.map((session) => session.id),
    };
  });

  const sessionIds =
    result.sessionIds.length > 0 ? result.sessionIds : [input.sessionId];
  disconnectRevokedSessions(sessionIds);
  return { ...result, sessionIds };
}
