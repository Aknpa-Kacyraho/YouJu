import { ensureDatabaseConfigured, prisma } from "./client";

export const SETTLING_STALE_MS = 5 * 60_000;

export interface MigrationHealth {
  ok: boolean;
  applied: number;
  latest: string | null;
  unfinished: number;
}

export interface SettlingHealth {
  ok: boolean;
  active: number;
  stale: number;
  staleThresholdMs: number;
}

export interface DatabaseHealth {
  ok: boolean;
  latencyMs: number;
  migrations: MigrationHealth | null;
  settling: SettlingHealth | null;
}

async function readMigrationHealth(): Promise<MigrationHealth> {
  try {
    const rows = await prisma.$queryRaw<
      Array<{ applied: number | bigint; latest: string | null; unfinished: number | bigint }>
    >`
      SELECT
        (SELECT COUNT(*) FROM "_prisma_migrations"
          WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL) AS applied,
        (SELECT migration_name FROM "_prisma_migrations"
          WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL
          ORDER BY finished_at DESC LIMIT 1) AS latest,
        (SELECT COUNT(*) FROM "_prisma_migrations"
          WHERE finished_at IS NULL) AS unfinished
    `;

    const row = rows[0];
    if (!row) {
      return { ok: false, applied: 0, latest: null, unfinished: 0 };
    }

    return {
      ok: true,
      applied: Number(row.applied),
      latest: row.latest,
      unfinished: Number(row.unfinished),
    };
  } catch {
    return { ok: false, applied: 0, latest: null, unfinished: 0 };
  }
}

async function readSettlingHealth(now: number): Promise<SettlingHealth> {
  try {
    const staleBefore = new Date(now - SETTLING_STALE_MS);
    const active = await prisma.gameDay.count({
      where: { status: "SETTLING" },
    });
    const stale = await prisma.gameDay.count({
      where: {
        status: "SETTLING",
        OR: [
          { settleStartedAt: null },
          { settleStartedAt: { lt: staleBefore } },
        ],
      },
    });

    return {
      ok: true,
      active,
      stale,
      staleThresholdMs: SETTLING_STALE_MS,
    };
  } catch {
    return {
      ok: false,
      active: 0,
      stale: 0,
      staleThresholdMs: SETTLING_STALE_MS,
    };
  }
}

export async function checkDatabase(now = Date.now()): Promise<DatabaseHealth> {
  const startedAt = performance.now();

  try {
    await ensureDatabaseConfigured();
    await prisma.$queryRaw`SELECT 1`;
  } catch {
    // 健康检查不向客户端暴露数据库错误细节。
    return {
      ok: false,
      latencyMs: Math.round(performance.now() - startedAt),
      migrations: null,
      settling: null,
    };
  }

  const [migrations, settling] = await Promise.all([
    readMigrationHealth(),
    readSettlingHealth(now),
  ]);

  return {
    ok: true,
    latencyMs: Math.round(performance.now() - startedAt),
    migrations,
    settling,
  };
}
