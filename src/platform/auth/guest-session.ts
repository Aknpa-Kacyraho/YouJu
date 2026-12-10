import { prisma } from "@/platform/db/client";

/** 游客只用于临时凑局：会话 24 小时，不做长期身份。 */
export const GUEST_SESSION_SECONDS = 24 * 60 * 60;

/**
 * Better Auth 的全局 session 是 30 天（给注册玩家），但匿名插件创建
 * session 时不区分身份。游客登录后把该 session 的数据库过期时间压到
 * 24 小时，并同步缩短 Cookie 的 Max-Age。
 */
export async function limitGuestSession(
  token: string,
  userId: string,
  now = Date.now(),
): Promise<void> {
  await prisma.session.updateMany({
    where: { token, userId },
    data: { expiresAt: new Date(now + GUEST_SESSION_SECONDS * 1000) },
  });
}

export async function limitGuestSessionsForUser(
  userId: string,
  now = Date.now(),
): Promise<void> {
  await prisma.session.updateMany({
    where: {
      userId,
      expiresAt: { gt: new Date(now) },
    },
    data: { expiresAt: new Date(now + GUEST_SESSION_SECONDS * 1000) },
  });
}

export function shortenGuestCookie(
  cookie: string,
  seconds = GUEST_SESSION_SECONDS,
): string {
  if (/max-age=\d+/i.test(cookie)) {
    return cookie.replace(/max-age=\d+/i, `Max-Age=${seconds}`);
  }
  return `${cookie}; Max-Age=${seconds}`;
}
