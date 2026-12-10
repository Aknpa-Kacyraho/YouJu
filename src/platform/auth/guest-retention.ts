import { logger, safeError } from "@/lib/logger";
import { prisma } from "@/platform/db/client";

const DAY_MS = 24 * 60 * 60_000;

export const GUEST_RETENTION = {
  /** 无引用、无活跃会话的游客 User 最多保留 24 小时。 */
  idleHours: 24,
  batchSize: 100,
} as const;

function guestCutoff(now: number): Date {
  return new Date(now - GUEST_RETENTION.idleHours * 60 * 60_000);
}

/**
 * 找出可以安全删除的游客：
 * - 匿名 User；
 * - 创建超过 24 小时；
 * - 没有未过期的 Session；
 * - 没有被房间、对局、聊天、反馈、审计等任何历史引用。
 *
 * 有历史引用的游客必须保留最小 User 行，否则历史对局外键会断裂；
 * 它们不再有长期会话，也不会进入排行榜。
 */
export async function listStaleGuestUsers(
  now = Date.now(),
  limit = GUEST_RETENTION.batchSize,
): Promise<string[]> {
  const cutoff = guestCutoff(now);
  const rows = await prisma.user.findMany({
    where: {
      isAnonymous: true,
      createdAt: { lt: cutoff },
      sessions: { none: { expiresAt: { gt: new Date(now) } } },
      roomMemberships: { none: {} },
      hostedRooms: { none: {} },
      chatMessages: { none: {} },
      deletedChatMessages: { none: {} },
      createdGames: { none: {} },
      gamePlayers: { none: {} },
      gameActions: { none: {} },
      actionSubmissions: { none: {} },
      lockedDays: { none: {} },
      pausedDays: { none: {} },
      settledDays: { none: {} },
      gameSnapshots: { none: {} },
      feedback: { none: {} },
      inviteCodes: { none: {} },
      inviteRedemptions: { none: {} },
      auditLogs: { none: {} },
      twoFactors: { none: {} },
    },
    select: { id: true },
    orderBy: { createdAt: "asc" },
    take: limit,
  });
  return rows.map((row) => row.id);
}

export async function deleteStaleGuestUsers(
  now = Date.now(),
  limit = GUEST_RETENTION.batchSize,
): Promise<number> {
  const ids = await listStaleGuestUsers(now, limit);
  let deleted = 0;

  for (const id of ids) {
    try {
      const result = await prisma.user.deleteMany({
        where: {
          id,
          isAnonymous: true,
        },
      });
      deleted += result.count;
    } catch (error) {
      // 查询后新增了外键引用时不要误删；下一轮再判断。
      logger.warn("guest_retention_skip", {
        count: 1,
        ...safeError(error),
      });
    }
  }

  return deleted;
}

const GUEST_RETENTION_INTERVAL_MS = DAY_MS;
let started = false;

/** 每天清理一次无引用的游客账号；有历史记录的游客保留最小引用行。 */
export function startGuestRetention(): void {
  const globalForRetention = globalThis as unknown as {
    __youjuGuestRetentionStarted?: boolean;
  };
  if (globalForRetention.__youjuGuestRetentionStarted || started) return;
  globalForRetention.__youjuGuestRetentionStarted = true;
  started = true;

  const run = () => {
    void deleteStaleGuestUsers().catch((error: unknown) => {
      logger.warn("guest_retention_failed", safeError(error));
    });
  };

  setTimeout(run, 2 * 60_000);
  setInterval(run, GUEST_RETENTION_INTERVAL_MS);
}
