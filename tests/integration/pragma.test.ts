import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  ensureDatabaseConfigured,
  prisma,
} from "@/platform/db/client";

beforeAll(async () => {
  await ensureDatabaseConfigured();
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe("SQLite runtime pragmas", () => {
  it("uses WAL journal mode", async () => {
    const rows = await prisma.$queryRawUnsafe<Array<{ journal_mode: string }>>(
      "PRAGMA journal_mode",
    );
    expect(rows[0]?.journal_mode.toLowerCase()).toBe("wal");
  });

  it("enables foreign keys and a busy timeout", async () => {
    const foreignKeys = await prisma.$queryRawUnsafe<
      Array<{ foreign_keys: number | bigint }>
    >("PRAGMA foreign_keys");
    const busyTimeout = await prisma.$queryRawUnsafe<
      Array<{ timeout: number | bigint }>
    >("PRAGMA busy_timeout");

    expect(Number(foreignKeys[0]?.foreign_keys)).toBe(1);
    expect(Number(busyTimeout[0]?.timeout)).toBe(5000);
  });
});
