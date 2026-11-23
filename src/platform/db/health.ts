import { ensureDatabaseConfigured, prisma } from "./client";

export interface DatabaseHealth {
  ok: boolean;
  latencyMs: number;
}

export async function checkDatabase(): Promise<DatabaseHealth> {
  const startedAt = performance.now();

  try {
    await ensureDatabaseConfigured();
    await prisma.$queryRaw`SELECT 1`;
    return {
      ok: true,
      latencyMs: Math.round(performance.now() - startedAt),
    };
  } catch {
    // 健康检查不向客户端暴露数据库错误细节。
    return {
      ok: false,
      latencyMs: Math.round(performance.now() - startedAt),
    };
  }
}
