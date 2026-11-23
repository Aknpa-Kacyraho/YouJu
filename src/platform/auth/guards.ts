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

export async function requireAdmin(headers: Headers): Promise<CurrentSession> {
  const current = await requireUser(headers);
  if (current.user.role !== ROLE.ADMIN) {
    throw new AppError("FORBIDDEN", 403, "没有管理员权限");
  }
  return current;
}
