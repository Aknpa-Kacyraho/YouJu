import { AppError } from "@/lib/errors";
import { prisma } from "@/platform/db/client";
import {
  normalizeRole,
  normalizeStatus,
  ROLE,
  USER_STATUS,
} from "./constants";
import { studioAuth } from "./studio-auth";

export interface StudioUser {
  id: string;
  email: string;
  name: string;
  role: ReturnType<typeof normalizeRole>;
  status: ReturnType<typeof normalizeStatus>;
  twoFactorEnabled: boolean;
}

export interface StudioSession {
  user: StudioUser;
  sessionId: string;
  expiresAt: Date;
}

/**
 * Studio session is verified by the Studio auth instance only (host-only
 * cookie under /studio). Role/status are re-read from the database.
 */
export async function getStudioSession(
  headers: Headers,
): Promise<StudioSession | null> {
  const session = await studioAuth.api.getSession({ headers });
  if (!session?.user?.id) return null;

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: {
      id: true,
      email: true,
      name: true,
      role: true,
      status: true,
      twoFactorEnabled: true,
    },
  });

  if (!user || normalizeStatus(user.status) !== USER_STATUS.ACTIVE) {
    return null;
  }

  return {
    user: {
      ...user,
      role: normalizeRole(user.role),
      status: normalizeStatus(user.status),
    },
    sessionId: session.session.id,
    expiresAt: new Date(session.session.expiresAt),
  };
}

/**
 * ADMIN identity without requiring TOTP. Used only by the Studio security
 * page so an admin can bind TOTP when the play-domain admin is unreachable.
 */
export async function requireStudioAdminIdentity(
  headers: Headers,
): Promise<StudioSession> {
  const current = await getStudioSession(headers);
  if (!current) {
    throw new AppError("UNAUTHENTICATED", 401, "请先登录 Studio");
  }
  if (current.user.role !== ROLE.ADMIN) {
    throw new AppError("FORBIDDEN", 403, "没有管理员权限");
  }
  return current;
}

/**
 * All Studio write/read-admin endpoints go through this guard. TOTP must be
 * enabled and verified in the shared database; a password-only session is not
 * enough.
 */
export async function requireStudioAdmin(
  headers: Headers,
): Promise<StudioSession> {
  const current = await requireStudioAdminIdentity(headers);
  if (!current.user.twoFactorEnabled) {
    throw new AppError("TOTP_SETUP_REQUIRED", 403, "管理员必须先绑定 TOTP");
  }

  const verified = await prisma.twoFactor.findFirst({
    where: { userId: current.user.id, verified: true },
    select: { id: true },
  });
  if (!verified) {
    throw new AppError("TOTP_SETUP_REQUIRED", 403, "管理员必须先绑定 TOTP");
  }

  return current;
}
