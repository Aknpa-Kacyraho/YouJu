import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { PrismaClient } from "../../generated/prisma/client";

const databaseUrl = process.env["DATABASE_URL"];

if (!databaseUrl) {
  throw new Error("DATABASE_URL is not set");
}

function createPrismaClient(): PrismaClient {
  const adapter = new PrismaBetterSqlite3({ url: databaseUrl });
  return new PrismaClient({ adapter });
}

const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient;
};

export const prisma = globalForPrisma.prisma ?? createPrismaClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}

let configuration: Promise<void> | undefined;

/**
 * SQLite 连接级设置。WAL 是持久属性，其余是连接级；在单实例 adapter 上执行一次。
 * 这里使用固定的 PRAGMA 字符串，不拼接外部输入。
 */
export function ensureDatabaseConfigured(): Promise<void> {
  configuration ??= (async () => {
    // 先设置等待时间，避免与其他连接争用 WAL 模式时立即失败。
    await prisma.$queryRawUnsafe("PRAGMA busy_timeout = 5000");
    await prisma.$queryRawUnsafe("PRAGMA foreign_keys = ON");
    await prisma.$queryRawUnsafe("PRAGMA synchronous = NORMAL");

    const rows = await prisma.$queryRawUnsafe<Array<{ journal_mode: string }>>(
      "PRAGMA journal_mode",
    );
    if (rows[0]?.journal_mode.toLowerCase() !== "wal") {
      await prisma.$queryRawUnsafe("PRAGMA journal_mode = WAL");
    }
  })().catch((error: unknown) => {
    configuration = undefined;
    throw error;
  });

  return configuration;
}

