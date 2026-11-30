import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { auth } from "@/platform/auth/auth";
import { prisma } from "@/platform/db/client";
import { createPersistentGame } from "@/platform/persistent/create-game";
import { listAdminGames } from "@/platform/persistent/admin-games";
import {
  GET as listAdminGamesRoute,
  POST as createAdminGameRoute,
} from "@/app/api/admin/games/route";
import { createTestUser, resetDatabase } from "../helpers/db";
import { grantAdminWithTotp } from "../helpers/admin";

beforeEach(async () => {
  await resetDatabase();
});

afterAll(async () => {
  await prisma.$disconnect();
});

function cookieHeaders(response: Response): Headers {
  const cookies = response.headers.getSetCookie();
  return new Headers({
    cookie: cookies
      .map((cookie) => cookie.split(";")[0])
      .filter(Boolean)
      .join("; "),
  });
}

async function signUpAdmin() {
  const response = await auth.api.signUpEmail({
    body: {
      email: `p3-admin-${crypto.randomUUID()}@example.test`,
      password: "CorrectHorseBattery9!",
      name: "长期管理员",
    },
    asResponse: true,
  });
  const headers = cookieHeaders(response);
  const session = await auth.api.getSession({ headers });
  await grantAdminWithTotp(session!.user.id);
  return { headers, userId: session!.user.id };
}

async function signInGuest() {
  const response = await auth.api.signInAnonymous({ asResponse: true });
  const headers = cookieHeaders(response);
  return { headers };
}

function request(
  path: string,
  options: {
    method?: string;
    headers: Headers;
    body?: unknown;
  },
): Request {
  const headers = new Headers(options.headers);
  headers.set("origin", "http://localhost:3000");
  if (options.body !== undefined) headers.set("content-type", "application/json");
  return new Request(`http://localhost:3000${path}`, {
    method: options.method ?? "GET",
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
}

async function participants(count = 4, isAnonymous = false) {
  return Promise.all(
    Array.from({ length: count }, (_, index) =>
      createTestUser({
        email: `p3-player-${index}-${crypto.randomUUID()}@example.test`,
        name: `长期玩家${index + 1}`,
        isAnonymous,
      }),
    ),
  );
}

describe("P3-2-1 persistent game creation", () => {
  it("creates Game, fixed participants, Day #1 and audit atomically", async () => {
    const admin = await createTestUser({
      email: `admin-${crypto.randomUUID()}@example.test`,
      name: "管理员",
      role: "ADMIN",
    });
    const users = await participants(4);

    const result = await createPersistentGame({
      adminId: admin.id,
      gameType: "persistent-fixture",
      participants: users.map((user) => ({ userId: user.id })),
      now: 1_700_000_000_000,
    });

    const game = await prisma.game.findUniqueOrThrow({
      where: { id: result.gameId },
      include: { players: true, days: true },
    });
    expect(game.mode).toBe("PERSISTENT");
    expect(game.status).toBe("ACTIVE");
    expect(game.createdById).toBe(admin.id);
    expect(game.config).toMatchObject({ rulesVersion: 1 });
    expect(game.players).toHaveLength(4);
    expect(game.players.map((player) => player.seat).sort((a, b) => a - b)).toEqual([
      0, 1, 2, 3,
    ]);
    expect(game.days).toHaveLength(1);
    expect(game.days[0]?.status).toBe("OPEN");
    expect(game.days[0]?.dayNumber).toBe(1);
    expect(game.days[0]?.opensAt?.getTime()).toBe(1_700_000_000_000);
    expect(game.days[0]?.closesAt?.getTime()).toBe(1_700_000_000_000 + 3_600_000);
    expect(result.participantCount).toBe(4);

    const audit = await prisma.adminAuditLog.findFirstOrThrow({
      where: { action: "PERSISTENT_GAME_CREATED", targetId: result.gameId },
    });
    expect(audit.actorId).toBe(admin.id);
  });

  it("rejects invalid participants, seats, users and cycle config", async () => {
    const admin = await createTestUser({
      email: `admin-${crypto.randomUUID()}@example.test`,
      role: "ADMIN",
    });
    const users = await participants(4);
    const makeInput = (overrides: Record<string, unknown> = {}) => ({
      adminId: admin.id,
      gameType: "persistent-fixture",
      participants: users.map((user) => ({ userId: user.id })),
      ...overrides,
    });

    await expect(
      createPersistentGame(makeInput({ participants: users.slice(0, 3).map((user) => ({ userId: user.id })) })),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
    await expect(
      createPersistentGame(makeInput({ participants: [
        { userId: users[0]!.id, seat: 0 },
        { userId: users[1]!.id, seat: 0 },
        { userId: users[2]!.id, seat: 1 },
        { userId: users[3]!.id, seat: 2 },
      ] })),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
    await expect(
      createPersistentGame(makeInput({ participants: [
        { userId: users[0]!.id },
        { userId: users[1]!.id },
        { userId: users[2]!.id },
        { userId: users[3]!.id },
        { userId: users[0]!.id },
      ] })),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
    await expect(
      createPersistentGame({
        ...makeInput(),
        cycle: { totalDays: 0 },
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
    await expect(
      createPersistentGame({
        ...makeInput(),
        cycle: { timezone: "Not/AZone" },
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
    await expect(
      createPersistentGame({
        ...makeInput(),
        config: { finishAfterDay: 0 },
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
    await expect(
      createPersistentGame({
        ...makeInput(),
        gameType: "not-a-real-game",
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });

    const anonymous = await participants(1, true);
    await expect(
      createPersistentGame(makeInput({ participants: [
        { userId: users[0]!.id },
        { userId: users[1]!.id },
        { userId: users[2]!.id },
        { userId: anonymous[0]!.id },
      ] })),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED" });

    const notAdmin = await createTestUser({
      email: `not-admin-${crypto.randomUUID()}@example.test`,
    });
    await expect(
      createPersistentGame({ ...makeInput(), adminId: notAdmin.id }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });

    expect(await prisma.game.count()).toBe(0);
    expect(await prisma.gameDay.count()).toBe(0);
    expect(await prisma.gamePlayer.count()).toBe(0);
    expect(await prisma.adminAuditLog.count()).toBe(0);
  });

  it("lists only persistent games with pagination and no secrets", async () => {
    const admin = await createTestUser({
      email: `admin-${crypto.randomUUID()}@example.test`,
      role: "ADMIN",
    });
    const users = await participants(4);
    const created = await Promise.all(
      Array.from({ length: 3 }, () =>
        createPersistentGame({
          adminId: admin.id,
          gameType: "persistent-fixture",
          participants: users.map((user) => ({ userId: user.id })),
        }),
      ),
    );

    const first = await listAdminGames({ limit: 2 });
    expect(first.games).toHaveLength(2);
    expect(first.nextCursor).not.toBeNull();
    const second = await listAdminGames({
      limit: 2,
      cursor: first.nextCursor!,
    });
    expect(second.games.length).toBeGreaterThan(0);
    expect([...first.games, ...second.games].map((game) => game.gameId).sort()).toEqual(
      created.map((game) => game.gameId).sort(),
    );
    for (const game of first.games) {
      expect(game).not.toHaveProperty("state");
      expect(game).not.toHaveProperty("players");
      expect(game).not.toHaveProperty("submissions");
      expect(game.participantCount).toBe(4);
      expect(game.gameName).toBe("长期引擎验收桩");
    }
  });

  it("exposes admin create/list routes and rejects non-admins", async () => {
    const admin = await signUpAdmin();
    const users = await participants(4);
    const guest = await signInGuest();

    const createResponse = await createAdminGameRoute(
      request("/api/admin/games", {
        method: "POST",
        headers: admin.headers,
        body: {
          gameType: "persistent-fixture",
          participants: users.map((user) => ({ userId: user.id })),
        },
      }),
    );
    expect(createResponse.status).toBe(200);
    const created = (await createResponse.json()) as {
      data?: { game?: { gameId: string; participantCount: number } };
    };
    expect(created.data?.game?.participantCount).toBe(4);

    const listResponse = await listAdminGamesRoute(
      request("/api/admin/games?limit=10", { headers: admin.headers }),
    );
    expect(listResponse.status).toBe(200);
    const listed = (await listResponse.json()) as {
      data?: { games: Array<{ gameId: string; currentDay: unknown }> };
    };
    expect(listed.data?.games.map((game) => game.gameId)).toContain(
      created.data!.game!.gameId,
    );

    const deniedCreate = await createAdminGameRoute(
      request("/api/admin/games", {
        method: "POST",
        headers: guest.headers,
        body: { gameType: "persistent-fixture", participants: [] },
      }),
    );
    expect(deniedCreate.status).toBe(403);
    const deniedList = await listAdminGamesRoute(
      request("/api/admin/games", { headers: guest.headers }),
    );
    expect(deniedList.status).toBe(403);
  });

  it("keeps the admin create route idempotent and validates config/auth", async () => {
    const admin = await signUpAdmin();
    const users = await participants(4);

    const unboundResponse = await auth.api.signUpEmail({
      body: {
        email: `unbound-admin-${crypto.randomUUID()}@example.test`,
        password: "CorrectHorseBattery9!",
        name: "未验证管理员",
      },
      asResponse: true,
    });
    const unboundHeaders = cookieHeaders(unboundResponse);
    const unboundSession = await auth.api.getSession({ headers: unboundHeaders });
    await prisma.user.update({
      where: { id: unboundSession!.user.id },
      data: { role: "ADMIN", twoFactorEnabled: false },
    });

    const guest = await signInGuest();
    const requestId = crypto.randomUUID();
    const body = {
      requestId,
      gameType: "persistent-fixture",
      participants: users.map((user) => ({ userId: user.id })),
    };

    const invalidType = await createAdminGameRoute(
      request("/api/admin/games", {
        method: "POST",
        headers: admin.headers,
        body: { ...body, gameType: "not-a-real-game" },
      }),
    );
    expect(invalidType.status).toBe(404);

    const invalidConfig = await createAdminGameRoute(
      request("/api/admin/games", {
        method: "POST",
        headers: admin.headers,
        body: { ...body, config: { finishAfterDay: 0 } },
      }),
    );
    expect(invalidConfig.status).toBe(400);

    const first = await createAdminGameRoute(
      request("/api/admin/games", {
        method: "POST",
        headers: admin.headers,
        body,
      }),
    );
    expect(first.status).toBe(200);
    const firstPayload = (await first.json()) as {
      data?: { game?: { gameId: string } };
    };
    const second = await createAdminGameRoute(
      request("/api/admin/games", {
        method: "POST",
        headers: admin.headers,
        body,
      }),
    );
    expect(second.status).toBe(200);
    const secondPayload = (await second.json()) as {
      data?: { game?: { gameId: string } };
    };
    expect(secondPayload.data?.game?.gameId).toBe(
      firstPayload.data?.game?.gameId,
    );
    expect(await prisma.game.count()).toBe(1);
    expect(
      await prisma.adminAuditLog.count({
        where: { action: "PERSISTENT_GAME_CREATED" },
      }),
    ).toBe(1);

    const unbound = await createAdminGameRoute(
      request("/api/admin/games", {
        method: "POST",
        headers: unboundHeaders,
        body: { ...body, requestId: crypto.randomUUID() },
      }),
    );
    expect(unbound.status).toBe(403);
    const deniedGuest = await createAdminGameRoute(
      request("/api/admin/games", {
        method: "POST",
        headers: guest.headers,
        body: { ...body, requestId: crypto.randomUUID() },
      }),
    );
    expect(deniedGuest.status).toBe(403);
  });
});
