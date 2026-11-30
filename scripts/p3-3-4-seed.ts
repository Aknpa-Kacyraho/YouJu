import { randomUUID } from "node:crypto";
import { writeFileSync } from "node:fs";
import { prisma } from "../src/platform/db/client";
import { createPersistentGame } from "../src/platform/persistent/create-game";
import { submitPersistent } from "../src/platform/persistent/submission-service";
import { lockDay } from "../src/platform/persistent/settlement/lock";
import { previewDay } from "../src/platform/persistent/settlement/preview";
import { beginSettle, settleDay } from "../src/platform/persistent/settlement/settle";

const runId = process.env["P3_E2E_RUN_ID"] ?? String(Date.now());
const mode = process.env["P3_E2E_MODE"] ?? "full";
const outputPath = process.env["P3_E2E_SEED_OUT"];

async function createUser(role: "ADMIN" | "PLAYER", index: number) {
  return prisma.user.create({
    data: {
      id: randomUUID(),
      email: `p334-${runId}-${role.toLowerCase()}-${index}@example.test`,
      name: role === "ADMIN" ? "P3-3-4 管理员" : `P3-3-4 玩家${index + 1}`,
      role,
      status: "ACTIVE",
      isAnonymous: false,
    },
  });
}

async function createGame(input: {
  adminId: string;
  users: Array<{ id: string }>;
  finishAfterDay: number;
  totalDays: number;
  now: number;
}) {
  return createPersistentGame({
    adminId: input.adminId,
    gameType: "persistent-fixture",
    participants: input.users.map((user) => ({ userId: user.id })),
    config: { finishAfterDay: input.finishAfterDay },
    cycle: {
      totalDays: input.totalDays,
      submissionDurationMs: 60 * 60 * 1000,
      timezone: "Asia/Shanghai",
      firstDayOpensAt: new Date(input.now - 1_000).toISOString(),
    },
    now: input.now,
  });
}

async function advanceToSettling(input: {
  gameId: string;
  adminId: string;
  userId: string;
  now: number;
}) {
  await submitPersistent({
    gameId: input.gameId,
    userId: input.userId,
    dayNumber: 1,
    requestId: `seed-${randomUUID()}`,
    expectedRevision: 0,
    payload: { value: 7 },
    now: input.now,
  });
  await lockDay({
    gameId: input.gameId,
    dayNumber: 1,
    adminId: input.adminId,
    now: input.now + 1_000,
  });
  const preview = await previewDay({
    gameId: input.gameId,
    dayNumber: 1,
    adminId: input.adminId,
    now: input.now + 2_000,
  });
  const attemptId = randomUUID();
  await beginSettle({
    gameId: input.gameId,
    dayNumber: 1,
    adminId: input.adminId,
    settleAttemptId: attemptId,
    previewHash: preview.previewHash,
    now: input.now + 3_000,
  });
  const day = await prisma.gameDay.findFirstOrThrow({
    where: { gameId: input.gameId, dayNumber: 1 },
  });
  return {
    gameId: input.gameId,
    dayId: day.id,
    attemptId,
    settlementSeed: day.settlementSeed,
    previewHash: day.previewHash,
    previewedAt: day.previewedAt?.toISOString() ?? null,
  };
}

async function main(): Promise<void> {
  const now = Date.now();
  const admin = await createUser("ADMIN", 0);
  const users = await Promise.all(
    Array.from({ length: 4 }, (_, index) => createUser("PLAYER", index)),
  );

  const settlingGame = await createGame({
    adminId: admin.id,
    users,
    finishAfterDay: 3,
    totalDays: 3,
    now,
  });
  const settling = await advanceToSettling({
    gameId: settlingGame.gameId,
    adminId: admin.id,
    userId: users[0]!.id,
    now: now + 5_000,
  });

  let settled: { gameId: string; dayId: string; attemptId: string } | null =
    null;
  if (mode === "full") {
    const finishedGame = await createGame({
      adminId: admin.id,
      users,
      finishAfterDay: 1,
      totalDays: 1,
      now: now + 100_000,
    });
    await lockDay({
      gameId: finishedGame.gameId,
      dayNumber: 1,
      adminId: admin.id,
      now: now + 101_000,
    });
    const preview = await previewDay({
      gameId: finishedGame.gameId,
      dayNumber: 1,
      adminId: admin.id,
      now: now + 102_000,
    });
    const attemptId = randomUUID();
    await settleDay({
      gameId: finishedGame.gameId,
      dayNumber: 1,
      adminId: admin.id,
      settleAttemptId: attemptId,
      previewHash: preview.previewHash,
      now: now + 103_000,
    });
    const day = await prisma.gameDay.findFirstOrThrow({
      where: { gameId: finishedGame.gameId, dayNumber: 1 },
    });
    settled = { gameId: finishedGame.gameId, dayId: day.id, attemptId };
  }

  let conflictUserId: string | null = null;
  if (mode === "failure") {
    const conflict = await prisma.user.create({
      data: {
        id: `conflict-${runId}`,
        email: "system@youju.invalid",
        name: "Conflicting System Email",
        isAnonymous: false,
        role: "PLAYER",
        status: "SUSPENDED",
      },
    });
    conflictUserId = conflict.id;
  }

  const output = {
    runId,
    mode,
    adminId: admin.id,
    userIds: users.map((user) => user.id),
    settling,
    settled,
    conflictUserId,
  };
  const serialized = JSON.stringify(output, null, 2);
  if (outputPath) writeFileSync(outputPath, serialized, "utf8");
  console.log(serialized);
}

main()
  .catch((error: unknown) => {
    console.error(
      "[p3-3-4-seed] failed:",
      error instanceof Error ? error.message : String(error),
    );
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
