import { writeAdminAudit } from "@/platform/audit/log";
import { prisma } from "@/platform/db/client";
import { logger, safeError } from "@/lib/logger";
import { ROLE } from "./constants";
import { revokeOtherSessions } from "./session-revocation";

export interface AdminTotpState {
  enabled: boolean;
  verified: boolean;
}

export interface ResetAdminTotpResult {
  userId: string;
  email: string;
  revokedSessions: number;
}

/** 读取管理员的 TOTP 状态；verified 必须对应真实的 twoFactor 行。 */
export async function getAdminTotpState(
  userId: string,
): Promise<AdminTotpState> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { twoFactorEnabled: true },
  });
  if (!user) return { enabled: false, verified: false };

  const factor = await prisma.twoFactor.findFirst({
    where: { userId, verified: true },
    select: { id: true },
  });

  return {
    enabled: user.twoFactorEnabled,
    verified: Boolean(factor),
  };
}

/**
 * 管理员的 2FA 登录/绑定成功后，只保留刚签发的那一个 Session。
 * 非管理员不处理，避免影响普通用户的多设备登录。
 */
export async function revokeOtherAdminSessions(
  userId: string,
  keepToken: string,
): Promise<void> {
  if (!keepToken) return;

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { role: true },
  });
  if (user?.role !== ROLE.ADMIN) return;

  await revokeOtherSessions({ userId, keepToken });
}

export async function recordAdminTotpAudit(
  userId: string,
  action: "ADMIN_TOTP_ENABLED" | "ADMIN_TOTP_VERIFIED",
  detail: Record<string, unknown>,
): Promise<void> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { role: true },
  });
  if (user?.role !== ROLE.ADMIN) return;

  await writeAdminAudit({
    actorId: userId,
    action,
    targetType: "User",
    targetId: userId,
    detail,
  });
}

/**
 * 从 Set-Cookie 中提取 Better Auth 的 Session token。
 * Cookie 值通常是 `token.signature`，只取第一段并回库确认存在。
 */
function sessionTokenFromCookies(response: Response): string | null {
  for (const cookie of response.headers.getSetCookie()) {
    const pair = cookie.split(";")[0];
    if (!pair) continue;
    const separator = pair.indexOf("=");
    if (separator <= 0) continue;

    const name = pair.slice(0, separator);
    if (!name.endsWith("session_token")) continue;

    try {
      const value = decodeURIComponent(pair.slice(separator + 1));
      const token = value.split(".")[0];
      if (token) return token;
    } catch {
      return null;
    }
  }
  return null;
}

/**
 * 处理 Better Auth 2FA 成功响应：只保留新 Session，并为管理员写审计。
 * 响应体只读取 token/user.id；不记录任何验证码或恢复码。
 */
export async function finalizeTwoFactorResponse(input: {
  response: Response;
  action: "ADMIN_TOTP_ENABLED" | "ADMIN_TOTP_VERIFIED";
  method: "totp" | "backup_code";
  requestId?: string | null;
}): Promise<void> {
  if (!input.response.ok) return;

  const payload = (await input.response
    .clone()
    .json()
    .catch(() => null)) as
    | { token?: unknown; user?: { id?: unknown } }
    | null;

  const userId =
    typeof payload?.user?.id === "string" ? payload.user.id : null;
  if (!userId) return;

  try {
    // 绑定流程的响应体 token 是已被插件删除的旧 Session；
    // 优先用响应 Set-Cookie 中的新 token，最后回退到最新 Session。
    const bodyToken =
      typeof payload?.token === "string" ? payload.token : null;
    const cookieToken = sessionTokenFromCookies(input.response);

    let keepToken: string | null = null;
    for (const candidate of [bodyToken, cookieToken]) {
      if (!candidate) continue;
      const existing = await prisma.session.findFirst({
        where: { userId, token: candidate },
        select: { token: true },
      });
      if (existing) {
        keepToken = existing.token;
        break;
      }
    }

    if (!keepToken) {
      const newest = await prisma.session.findFirst({
        where: { userId },
        orderBy: { createdAt: "desc" },
        select: { token: true },
      });
      keepToken = newest?.token ?? null;
    }
    if (!keepToken) return;

    await revokeOtherAdminSessions(userId, keepToken);
    await recordAdminTotpAudit(userId, input.action, {
      method: input.method,
    });
  } catch (error) {
    // 审计/清理失败不能把已完成的二次验证变成登录失败。
    logger.error("admin_totp_post_auth_failed", {
      requestId: input.requestId ?? undefined,
      ...safeError(error),
    });
  }
}

/**
 * CLI 专用：清除目标管理员的 TOTP 与全部 Session，并写审计。
 * 不返回、不记录 secret 或恢复码。
 */
export async function resetAdminTotp(
  emailInput: string,
): Promise<ResetAdminTotpResult> {
  const email = emailInput.trim().toLowerCase();
  if (!email) {
    throw new Error("需要管理员邮箱");
  }

  const user = await prisma.user.findUnique({
    where: { email },
    select: { id: true, email: true, role: true },
  });
  if (!user) {
    throw new Error(`未找到账号：${email}`);
  }
  if (user.role !== ROLE.ADMIN) {
    throw new Error(`目标账号不是管理员：${email}`);
  }

  return prisma.$transaction(async (tx) => {
    const factors = await tx.twoFactor.deleteMany({
      where: { userId: user.id },
    });
    await tx.user.update({
      where: { id: user.id },
      data: { twoFactorEnabled: false },
    });
    const sessions = await tx.session.deleteMany({
      where: { userId: user.id },
    });

    await writeAdminAudit(
      {
        actorId: user.id,
        action: "ADMIN_TOTP_RESET",
        targetType: "User",
        targetId: user.id,
        detail: {
          removedFactors: factors.count,
          revokedSessions: sessions.count,
        },
      },
      tx,
    );

    return {
      userId: user.id,
      email: user.email,
      revokedSessions: sessions.count,
    };
  });
}
