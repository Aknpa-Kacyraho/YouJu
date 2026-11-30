import { AppError } from "@/lib/errors";
import { prisma } from "@/platform/db/client";

export interface AdminAuditItem {
  id: string;
  action: string;
  targetType: string;
  targetId: string | null;
  detail: unknown;
  createdAt: Date;
  actor: {
    id: string;
    name: string;
    email: string;
  };
}

export interface AdminAuditList {
  logs: AdminAuditItem[];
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

export async function listAdminAudit(options: {
  cursor?: string;
  limit?: number;
  action?: string;
}): Promise<AdminAuditList> {
  const limit = Math.min(Math.max(options.limit ?? 50, 1), 100);
  const cursor = options.cursor ? decodeCursor(options.cursor) : null;
  const action = options.action?.trim();

  const rows = await prisma.adminAuditLog.findMany({
    where: {
      ...(action ? { action } : {}),
      ...(cursor
        ? {
            OR: [
              { createdAt: { lt: cursor.createdAt } },
              { createdAt: cursor.createdAt, id: { lt: cursor.id } },
            ],
          }
        : {}),
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: limit + 1,
    select: {
      id: true,
      action: true,
      targetType: true,
      targetId: true,
      detail: true,
      createdAt: true,
      actor: { select: { id: true, name: true, email: true } },
    },
  });

  const hasMore = rows.length > limit;
  const page = rows.slice(0, limit);
  const last = page[page.length - 1];

  return {
    logs: page,
    nextCursor: hasMore && last ? encodeCursor(last) : null,
  };
}
