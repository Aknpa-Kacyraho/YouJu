import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/platform/db/client";
import { GET as healthRoute } from "@/app/api/health/route";
import { createTestUser, resetDatabase } from "../helpers/db";

beforeEach(async () => {
  await resetDatabase();
});

afterEach(() => {
  vi.restoreAllMocks();
});

afterAll(async () => {
  await prisma.$disconnect();
});

async function createSettlingDay(input: {
  settleStartedAt: Date | null;
  status?: "SETTLING" | "OPEN";
}) {
  const user = await createTestUser({
    email: `health-${crypto.randomUUID()}@example.test`,
  });
  const game = await prisma.game.create({
    data: {
      gameType: "health-fixture",
      mode: "PERSISTENT",
      state: {},
      seed: "health-seed",
      createdById: user.id,
    },
  });
  return prisma.gameDay.create({
    data: {
      gameId: game.id,
      dayNumber: 1,
      status: input.status ?? "SETTLING",
      settleStartedAt: input.settleStartedAt,
    },
  });
}

async function health() {
  return healthRoute();
}

describe("P4-3 P1 enhanced health", () => {
  it("returns 200 with db, migration, settling, latency and warnings", async () => {
    const response = await health();
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      ok: boolean;
      data: {
        status: string;
        db: { ok: boolean; latencyMs: number };
        migrations: {
          ok: boolean;
          applied: number;
          latest: string | null;
          unfinished: number;
        };
        settling: { ok: boolean; active: number; stale: number };
        warnings: string[];
        latencyMs: number;
      };
    };

    expect(body.ok).toBe(true);
    expect(body.data.status).toBe("ok");
    expect(body.data.db.ok).toBe(true);
    expect(body.data.db.latencyMs).toBeGreaterThanOrEqual(0);
    expect(body.data.migrations.ok).toBe(true);
    expect(body.data.migrations.applied).toBeGreaterThanOrEqual(1);
    expect(body.data.migrations.latest).toEqual(expect.any(String));
    expect(body.data.migrations.unfinished).toBe(0);
    expect(body.data.settling).toMatchObject({
      ok: true,
      active: 0,
      stale: 0,
    });
    expect(body.data.warnings).toEqual([]);
    expect(body.data.latencyMs).toBeGreaterThanOrEqual(0);

    const text = JSON.stringify(body);
    expect(text).not.toContain("DATABASE_URL");
    expect(text).not.toContain("file:");
    expect(text).not.toContain("SELECT");
  });

  it("returns 503 and no DB error details when the database is unavailable", async () => {
    const spy = vi
      .spyOn(prisma, "$queryRaw")
      .mockRejectedValue(new Error("forced db failure with secret path"));
    const response = await health();
    spy.mockRestore();

    expect(response.status).toBe(503);
    const body = (await response.json()) as {
      ok: boolean;
      data: { status: string; warnings: string[]; db: { ok: boolean } };
    };
    expect(body.ok).toBe(false);
    expect(body.data.status).toBe("degraded");
    expect(body.data.db.ok).toBe(false);
    expect(body.data.warnings).toContain("DB_UNAVAILABLE");
    const text = JSON.stringify(body);
    expect(text).not.toContain("forced db failure");
    expect(text).not.toContain("secret path");
    expect(text).not.toContain("file:");
  });

  it("returns 503 when a migration is unfinished", async () => {
    const migrationName = `test-unfinished-${crypto.randomUUID()}`;
    await prisma.$executeRawUnsafe(
      `INSERT INTO "_prisma_migrations"
        (id, checksum, migration_name, started_at, applied_steps_count)
       VALUES (?, ?, ?, ?, 0)`,
      crypto.randomUUID(),
      "test-checksum",
      migrationName,
      new Date().toISOString(),
    );

    try {
      const response = await health();
      expect(response.status).toBe(503);
      const body = (await response.json()) as {
        ok: boolean;
        data: { warnings: string[]; migrations: { unfinished: number } };
      };
      expect(body.ok).toBe(false);
      expect(body.data.migrations.unfinished).toBeGreaterThanOrEqual(1);
      expect(body.data.warnings).toContain("MIGRATION_UNFINISHED");
    } finally {
      await prisma.$executeRawUnsafe(
        `DELETE FROM "_prisma_migrations" WHERE migration_name = ?`,
        migrationName,
      );
    }
  });

  it("returns 503 when migration status cannot be read", async () => {
    const spy = vi.spyOn(prisma, "$queryRaw");
    spy
      .mockResolvedValueOnce([{ "1": 1 }] as never)
      .mockRejectedValueOnce(new Error("migration read failed"));

    const response = await health();
    spy.mockRestore();

    expect(response.status).toBe(503);
    const body = (await response.json()) as {
      ok: boolean;
      data: { warnings: string[]; migrations: { ok: boolean } };
    };
    expect(body.ok).toBe(false);
    expect(body.data.migrations.ok).toBe(false);
    expect(body.data.warnings).toContain("MIGRATION_UNAVAILABLE");
  });

  it("returns 200 degraded for a stale SETTLING day without changing it", async () => {
    const day = await createSettlingDay({
      settleStartedAt: new Date(Date.now() - 10 * 60_000),
    });
    const log = vi.spyOn(console, "error").mockImplementation(() => {});

    const response = await health();
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      ok: boolean;
      data: {
        status: string;
        settling: { active: number; stale: number };
        warnings: string[];
      };
    };
    expect(body.ok).toBe(true);
    expect(body.data.status).toBe("degraded");
    expect(body.data.settling.active).toBe(1);
    expect(body.data.settling.stale).toBe(1);
    expect(body.data.warnings).toContain("SETTLING_STALE");

    const event = log.mock.calls
      .map((call) => String(call[0]))
      .map((line) => {
        try {
          return JSON.parse(line) as Record<string, unknown>;
        } catch {
          return null;
        }
      })
      .find((line): line is Record<string, unknown> => line?.event === "health_degraded");
    expect(event).toMatchObject({ count: 1, event: "health_degraded" });
    expect(JSON.stringify(event)).not.toContain(day.gameId);

    const stored = await prisma.gameDay.findUniqueOrThrow({
      where: { id: day.id },
      select: { status: true, settleStartedAt: true },
    });
    expect(stored.status).toBe("SETTLING");
    expect(stored.settleStartedAt?.toISOString()).toBe(
      day.settleStartedAt?.toISOString(),
    );
  });

  it("does not mark a recent SETTLING day as stale", async () => {
    await createSettlingDay({ settleStartedAt: new Date() });
    const response = await health();
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      ok: boolean;
      data: {
        status: string;
        settling: { active: number; stale: number };
        warnings: string[];
      };
    };
    expect(body.ok).toBe(true);
    expect(body.data.status).toBe("ok");
    expect(body.data.settling.active).toBe(1);
    expect(body.data.settling.stale).toBe(0);
    expect(body.data.warnings).toEqual([]);
  });
});
