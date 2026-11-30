import { AppError } from "@/lib/errors";
import { prisma } from "@/platform/db/client";

export interface AdminUserListItem {
  id: string;
  email: string;
  name: string;
  role: string;
  status: string;
  isAnonymous: boolean;
  twoFactorEnabled: boolean;
  createdAt: Date;
  sessionCount: number;
}

export interface AdminUserList {
  users: AdminUserListItem[];
  nextCursor: string | null;
}

interface Cursor {
  createdAt: Date;
  id: string;
}

function encodeCursor(cursor: Cursor): string {
  return Buffer.from(
    `${cursor.createdAt.toISOString()}|${cursor.id}`,
    "utf8",
  ).toString("base64url");
}

function decodeCursor(value: string): Cursor {
  try {
    const [createdAt, id] = Buffer.from(value, "base64url")
      .toString("utf8")
      .split("|");
    if (!createdAt || !id) throw new Error("invalid cursor");
    const parsed = new Date(createdAt);
    if (Number.isNaN(parsed.getTime())) throw new Error("invalid date");
    return { createdAt: parsed, id };
  } catch {
    throw new AppError("VALIDATION_FAILED", 400, "cursor 不合法");
  }
}

/**
 * 管理员用户列表使用复合 cursor（createdAt + id），避免相同时间下重复/遗漏。
 * 只返回管理所需字段；不返回密码、Session token 或账号关联。
 */
export async function listAdminUsers(options: {
  cursor?: string;
  limit?: number;
  q?: string;
  role?: "PLAYER" | "ADMIN";
  status?: "ACTIVE" | "SUSPENDED";
}): Promise<AdminUserList> {
  const limit = Math.min(Math.max(options.limit ?? 50, 1), 100);
  const cursor = options.cursor ? decodeCursor(options.cursor) : null;
  const q = options.q?.trim();

  const rows = await prisma.user.findMany({
    where: {
      ...(q
        ? {
            OR: [{ name: { contains: q } }, { email: { contains: q } }],
          }
        : {}),
      ...(options.role ? { role: options.role } : {}),
      ...(options.status ? { status: options.status } : {}),
      ...(cursor
        ? {
            AND: [
              {
                OR: [
                  { createdAt: { lt: cursor.createdAt } },
                  {
                    createdAt: cursor.createdAt,
                    id: { lt: cursor.id },
                  },
                ],
              },
            ],
          }
        : {}),
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: limit + 1,
    select: {
      id: true,
      email: true,
      name: true,
      role: true,
      status: true,
      isAnonymous: true,
      twoFactorEnabled: true,
      createdAt: true,
      _count: { select: { sessions: true } },
    },
  });

  const hasMore = rows.length > limit;
  const page = rows.slice(0, limit);
  const last = page[page.length - 1];

  return {
    users: page.map((row) => ({
      id: row.id,
      email: row.email,
      name: row.name,
      role: row.role,
      status: row.status,
      isAnonymous: row.isAnonymous,
      twoFactorEnabled: row.twoFactorEnabled,
      createdAt: row.createdAt,
      sessionCount: row._count.sessions,
    })),
    nextCursor: hasMore && last ? encodeCursor(last) : null,
  };
}
