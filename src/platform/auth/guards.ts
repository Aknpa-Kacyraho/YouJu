import { auth } from "./auth";
import { AppError } from "@/lib/errors";
import { normalizeRole, normalizeStatus, ROLE, USER_STATUS } from "./constants";
import { prisma } from "@/platform/db/client";

export interface CurrentUser {
  id: string;
  email: string;
  name: string;
  role: ReturnType<typeof normalizeRole>;
  status: ReturnType<typeof normalizeStatus>;
  isAnonymous: boolean;
  twoFactorEnabled: boolean;
}

export interface CurrentSession {
  user: CurrentUser;
  sessionId: string;
  expiresAt: Date;
}

async function findCurrentUser(userId: string): Promise<CurrentUser | null> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      email: true,
      name: true,
      role: true,
      status: true,
      isAnonymous: true,
      twoFactorEnabled: true,
    },
  });

  if (!user) return null;

  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: normalizeRole(user.role),
    status: normalizeStatus(user.status),
    isAnonymous: user.isAnonymous,
    twoFactorEnabled: user.twoFactorEnabled,
  };
}

/**
 * Session 只从 Cookie/Headers 验证；role/status 每次从数据库读取，
 * 不信任客户端或 Session payload 中的副本。
 */
export async function getCurrentSession(
  headers: Headers,
): Promise<CurrentSession | null> {
  const session = await auth.api.getSession({ headers });
  if (!session?.user?.id) return null;

  const user = await findCurrentUser(session.user.id);
  if (!user || user.status !== USER_STATUS.ACTIVE) return null;

  return {
    user,
    sessionId: session.session.id,
    expiresAt: new Date(session.session.expiresAt),
  };
}

export async function requireUser(headers: Headers): Promise<CurrentSession> {
  const current = await getCurrentSession(headers);
  if (!current) {
    throw new AppError("UNAUTHENTICATED", 401, "请先登录");
  }
  return current;
}

export async function requireRegistered(
  headers: Headers,
): Promise<CurrentSession> {
  const current = await requireUser(headers);
  if (current.user.isAnonymous) {
    throw new AppError("REGISTERED_ONLY", 403, "该功能需要注册账号");
  }
  return current;
}

/**
 * 管理员身份检查：只要求 ACTIVE + role=ADMIN，允许尚未绑定 TOTP。
 * 仅用于 /admin/security 首次绑定；不能用于任何管理 API。
 */
export async function requireAdminIdentity(
  headers: Headers,
): Promise<CurrentSession> {
  const current = await requireUser(headers);
  if (current.user.role !== ROLE.ADMIN) {
    throw new AppError("FORBIDDEN", 403, "没有管理员权限");
  }
  return current;
}

/**
 * 管理 API 检查：除 ACTIVE + role=ADMIN 外，还必须完成 TOTP 绑定。
 * 同时校验数据库中的 verified twoFactor 行，避免只依赖 twoFactorEnabled 字段。
 */
export async function requireAdmin(headers: Headers): Promise<CurrentSession> {
  const current = await requireAdminIdentity(headers);
  if (!current.user.twoFactorEnabled) {
    throw new AppError(
      "TOTP_SETUP_REQUIRED",
      403,
      "管理员必须先绑定 TOTP",
    );
  }

  const verified = await prisma.twoFactor.findFirst({
    where: { userId: current.user.id, verified: true },
    select: { id: true },
  });
  if (!verified) {
    throw new AppError(
      "TOTP_SETUP_REQUIRED",
      403,
      "管理员必须先绑定 TOTP",
    );
  }

  return current;
}
