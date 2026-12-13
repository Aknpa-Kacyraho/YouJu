import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { auth } from "@/platform/auth/auth";
import { prisma } from "@/platform/db/client";
import { listUserGames } from "@/platform/engine/user-games";
import { resetDatabase } from "../helpers/db";
import { POST as createRoomRoute } from "@/app/api/rooms/route";
import { POST as joinRoomRoute } from "@/app/api/rooms/[code]/join/route";
import { POST as startGameRoute } from "@/app/api/rooms/[code]/start/route";
import { GET as listGamesRoute } from "@/app/api/games/route";
import { GET as getGameRoute } from "@/app/api/games/[gameId]/route";
import { POST as forfeitRoute } from "@/app/api/games/[gameId]/forfeit/route";
import { POST as gameActionRoute } from "@/app/api/games/[gameId]/actions/route";
import { endGame } from "@/platform/engine/game-abandon";
import { createPersistentGame } from "@/platform/persistent/create-game";
import { createTestUser } from "../helpers/db";
import {
  resetGameCleanupForTests,
  runGameCleanupOnce,
} from "@/platform/engine/game-cleanup";
import { GAME_LIFECYCLE } from "@/platform/engine/constants";
import { gameHub } from "@/platform/realtime/game-hub";

let ipSeed = 0;

function nextIp(): string {
  ipSeed += 1;
  return `10.7.${Math.floor(ipSeed / 256) % 256}.${ipSeed % 256}`;
}

beforeEach(async () => {
  vi.stubEnv("TRUST_PROXY", "true");
  resetGameCleanupForTests();
  gameHub.resetPresenceForTests();
  await resetDatabase();
});

afterEach(() => {
  vi.unstubAllEnvs();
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

async function signUpPlayer(index: number) {
  const response = await auth.api.signUpEmail({
    body: {
      email: `persistent-player-${index}-${crypto.randomUUID()}@example.test`,
      password: "CorrectHorseBattery9!",
      name: `长期玩家${index + 1}`,
    },
    asResponse: true,
  });
  const headers = cookieHeaders(response);
  const session = await auth.api.getSession({ headers });
  return { headers, userId: session!.user.id };
}

async function signInGuest() {
  const response = await auth.api.signInAnonymous({ asResponse: true });
  const headers = cookieHeaders(response);
  const session = await auth.api.getSession({ headers });
  return { headers, userId: session?.user?.id as string };
}

function request(
  path: string,
  options: { method?: string; headers: Headers; body?: unknown },
): Request {
  const headers = new Headers(options.headers);
  headers.set("origin", "http://localhost:3000");
  headers.set("x-forwarded-for", nextIp());
  if (options.body !== undefined) headers.set("content-type", "application/json");
  return new Request(`http://localhost:3000${path}`, {
    method: options.method ?? "GET",
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
}

async function createRoom(headers: Headers, maxPlayers: number) {
  const response = await createRoomRoute(
    request("/api/rooms", {
      method: "POST",
      headers,
      body: { name: "生命周期测试房", maxPlayers },
    }),
  );
  const payload = (await response.json()) as {
    data: { room: { code: string } };
  };
  return payload.data.room.code;
}

async function joinRoom(headers: Headers, code: string) {
  return joinRoomRoute(
    request(`/api/rooms/${code}/join`, { method: "POST", headers }),
    { params: Promise.resolve({ code }) },
  );
}

async function startGame(headers: Headers, code: string, gameType: string) {
  const response = await startGameRoute(
    request(`/api/rooms/${code}/start`, {
      method: "POST",
      headers,
      body: { gameType, config: {} },
    }),
    { params: Promise.resolve({ code }) },
  );
  const payload = (await response.json()) as {
    data?: { gameId: string };
    error?: { message?: string };
  };
  return { response, payload };
}

async function forfeit(headers: Headers, gameId: string) {
  return forfeitRoute(
    request(`/api/games/${gameId}/forfeit`, {
      method: "POST",
      headers,
    }),
    { params: Promise.resolve({ gameId }) },
  );
}

async function getGame(headers: Headers, gameId: string) {
  const response = await getGameRoute(
    request(`/api/games/${gameId}`, { headers }),
    { params: Promise.resolve({ gameId }) },
  );
  return response;
}

async function bid(headers: Headers, gameId: string, amount: number) {
  return gameActionRoute(
    request(`/api/games/${gameId}/actions`, {
      method: "POST",
      headers,
      body: {
        actionId: crypto.randomUUID(),
        type: "bid",
        payload: { amount },
      },
    }),
    { params: Promise.resolve({ gameId }) },
  );
}

describe("game lifecycle", () => {
  it("ends a 2p competitive game when one player forfeits", async () => {
    const p1 = await signInGuest();
    const p2 = await signInGuest();
    const code = await createRoom(p1.headers, 2);
    const joined = await joinRoom(p2.headers, code);
    expect(joined.status).toBe(200);

    const started = await startGame(p1.headers, code, "cat-mouse");
    expect(started.response.status).toBe(200);
    const gameId = started.payload.data!.gameId;

    const response = await forfeit(p1.headers, gameId);
    expect(response.status).toBe(200);

    const game = await prisma.game.findUniqueOrThrow({
      where: { id: gameId },
      include: { room: true, players: { orderBy: { seat: "asc" } } },
    });
    expect(game.status).toBe("FINISHED");
    expect(game.finishedAt).not.toBeNull();
    expect(game.outcome).toMatchObject({
      result: "FORFEIT",
      endReason: "PLAYER_FORFEIT",
      reason: expect.stringContaining("认输"),
    });
    expect(game.room?.status).toBe("FINISHED");
    expect((game.outcome as { winnerSeats: number[] }).winnerSeats).toEqual([
      game.players[1]!.seat,
    ]);

    const p2Games = await listUserGames(p2.userId);
    expect(p2Games.games[0]).toMatchObject({
      status: "FINISHED",
      result: "WIN",
    });
    const p1Games = await listUserGames(p1.userId);
    expect(p1Games.games[0]).toMatchObject({
      status: "FINISHED",
      result: "LOSS",
    });

    const view = await getGame(p2.headers, gameId);
    expect(view.status).toBe(200);
    const payload = (await view.json()) as {
      data: { game: { finished: boolean } };
    };
    expect(payload.data.game.finished).toBe(true);
  });

  it("cancels a cooperative game and closes the room", async () => {
    const p1 = await signInGuest();
    const p2 = await signInGuest();
    const code = await createRoom(p1.headers, 2);
    await joinRoom(p2.headers, code);

    const started = await startGame(p1.headers, code, "coop-station");
    expect(started.response.status).toBe(200);
    const gameId = started.payload.data!.gameId;

    const response = await forfeit(p1.headers, gameId);
    expect(response.status).toBe(200);

    const game = await prisma.game.findUniqueOrThrow({
      where: { id: gameId },
      include: { room: true },
    });
    expect(game.status).toBe("FINISHED");
    expect(game.outcome).toMatchObject({
      result: "CANCELLED",
      endReason: "PLAYER_LEFT",
      winnerSeats: [],
    });
    expect(game.room?.status).toBe("CLOSED");
    expect(game.room?.closedAt).not.toBeNull();

    const games = await listUserGames(p1.userId);
    expect(games.games[0]).toMatchObject({
      status: "FINISHED",
      result: null,
    });
  });

  it("ends an all-disconnected game idempotently", async () => {
    const p1 = await signInGuest();
    const p2 = await signInGuest();
    const code = await createRoom(p1.headers, 2);
    await joinRoom(p2.headers, code);
    const started = await startGame(p1.headers, code, "cat-mouse");
    const gameId = started.payload.data!.gameId;

    const first = await endGame({
      gameId,
      result: "CANCELLED",
      endReason: "ALL_DISCONNECTED",
      reason: "所有玩家已离开，对局自动结束",
    });
    expect(first.status).toBe("FINISHED");
    expect(first.idempotent).toBe(false);
    expect(first.roomStatus).toBe("CLOSED");

    const second = await endGame({
      gameId,
      result: "CANCELLED",
      endReason: "ALL_DISCONNECTED",
      reason: "所有玩家已离开，对局自动结束",
    });
    expect(second.idempotent).toBe(true);
    expect(second.revision).toBe(first.revision);

    const game = await prisma.game.findUniqueOrThrow({ where: { id: gameId } });
    expect(game.status).toBe("FINISHED");
    expect(game.outcome).toMatchObject({
      result: "CANCELLED",
      endReason: "ALL_DISCONNECTED",
    });
  });

  it("refuses to end a game that changed after the cleanup scan", async () => {
    const p1 = await signInGuest();
    const p2 = await signInGuest();
    const code = await createRoom(p1.headers, 2);
    await joinRoom(p2.headers, code);
    const started = await startGame(p1.headers, code, "cat-mouse");
    const gameId = started.payload.data!.gameId;
    const before = await prisma.game.findUniqueOrThrow({
      where: { id: gameId },
      select: { revision: true },
    });

    // 模拟扫描之后玩家刚好行动，revision 已经前进。
    await prisma.game.update({
      where: { id: gameId },
      data: { revision: { increment: 1 } },
    });

    await expect(
      endGame({
        gameId,
        result: "CANCELLED",
        endReason: "ALL_DISCONNECTED",
        reason: "所有玩家已离开，对局自动结束",
        expectedRevision: before.revision,
      }),
    ).rejects.toMatchObject({ code: "CONFLICT" });

    const game = await prisma.game.findUniqueOrThrow({
      where: { id: gameId },
    });
    expect(game.status).toBe("ACTIVE");
  });

  it("does not let players end or auto-clean a persistent game", async () => {
    const admin = await createTestUser({
      email: `persistent-admin-${crypto.randomUUID()}@example.test`,
      name: "长期管理员",
      role: "ADMIN",
    });
    const p1 = await signUpPlayer(0);
    const p2 = await signUpPlayer(1);
    const p3 = await signUpPlayer(2);
    const p4 = await signUpPlayer(3);
    const created = await createPersistentGame({
      adminId: admin.id,
      gameType: "persistent-fixture",
      participants: [
        { userId: p1.userId },
        { userId: p2.userId },
        { userId: p3.userId },
        { userId: p4.userId },
      ],
      now: Date.now(),
    });

    const response = await forfeitRoute(
      request(`/api/games/${created.gameId}/forfeit`, {
        method: "POST",
        headers: p1.headers,
      }),
      { params: Promise.resolve({ gameId: created.gameId }) },
    );
    expect(response.status).toBe(409);
    const payload = (await response.json()) as {
      error?: { code?: string };
    };
    expect(payload.error?.code).toBe("CONFLICT");

    await runGameCleanupOnce(
      Date.now() + GAME_LIFECYCLE.staleActivityMs * 10,
      true,
    );
    const game = await prisma.game.findUniqueOrThrow({
      where: { id: created.gameId },
    });
    expect(game.status).toBe("ACTIVE");
  });

  it("auto-cancels a game after all players are offline", async () => {
    const p1 = await signInGuest();
    const p2 = await signInGuest();
    const code = await createRoom(p1.headers, 2);
    await joinRoom(p2.headers, code);
    const started = await startGame(p1.headers, code, "cat-mouse");
    const gameId = started.payload.data!.gameId;

    const now = Date.now();
    await runGameCleanupOnce(now, true);
    let game = await prisma.game.findUniqueOrThrow({
      where: { id: gameId },
      include: { room: true },
    });
    expect(game.status).toBe("ACTIVE");
    expect(game.room?.status).toBe("IN_GAME");

    await runGameCleanupOnce(now + GAME_LIFECYCLE.allOfflineGraceMs + 1, true);
    game = await prisma.game.findUniqueOrThrow({
      where: { id: gameId },
      include: { room: true },
    });
    expect(game.status).toBe("FINISHED");
    expect(game.outcome).toMatchObject({
      result: "CANCELLED",
      endReason: "ALL_DISCONNECTED",
    });
    expect(game.room?.status).toBe("CLOSED");
  });

  it("keeps a polling game alive without SSE connections", async () => {
    const p1 = await signInGuest();
    const p2 = await signInGuest();
    const code = await createRoom(p1.headers, 2);
    await joinRoom(p2.headers, code);
    const started = await startGame(p1.headers, code, "cat-mouse");
    const gameId = started.payload.data!.gameId;

    // 炮术、拍卖等轮询式对局没有 SSE；持续轮询时必须被视为在线。
    const start = Date.now();
    for (
      let elapsed = 0;
      elapsed <= GAME_LIFECYCLE.allOfflineGraceMs * 3;
      elapsed += 20_000
    ) {
      const now = start + elapsed;
      gameHub.touchPresence(gameId, p1.userId, now);
      gameHub.touchPresence(gameId, p2.userId, now);
      await runGameCleanupOnce(now, true);
    }

    const game = await prisma.game.findUniqueOrThrow({
      where: { id: gameId },
      include: { room: true },
    });
    expect(game.status).toBe("ACTIVE");
    expect(game.room?.status).toBe("IN_GAME");
  });

  it("cancels after polling stops and the presence window expires", async () => {
    const p1 = await signInGuest();
    const p2 = await signInGuest();
    const code = await createRoom(p1.headers, 2);
    await joinRoom(p2.headers, code);
    const started = await startGame(p1.headers, code, "cat-mouse");
    const gameId = started.payload.data!.gameId;

    const start = Date.now();
    gameHub.touchPresence(gameId, p1.userId, start);
    gameHub.touchPresence(gameId, p2.userId, start);
    await runGameCleanupOnce(start + 5_000, true);

    const offlineAt = start + GAME_LIFECYCLE.presenceTtlMs + 1;
    await runGameCleanupOnce(offlineAt, true);
    let game = await prisma.game.findUniqueOrThrow({ where: { id: gameId } });
    expect(game.status).toBe("ACTIVE");

    await runGameCleanupOnce(
      offlineAt + GAME_LIFECYCLE.allOfflineGraceMs + 1,
      true,
    );
    game = await prisma.game.findUniqueOrThrow({ where: { id: gameId } });
    expect(game.status).toBe("FINISHED");
    expect(game.outcome).toMatchObject({
      result: "CANCELLED",
      endReason: "ALL_DISCONNECTED",
    });
  });

  it("does not list archived games in the lobby", async () => {
    const guest = await signInGuest();
    const response = await listGamesRoute(
      request("/api/games", { headers: guest.headers }),
    );
    expect(response.status).toBe(200);
    const payload = (await response.json()) as {
      data: { games: Array<{ id: string }> };
    };
    const ids = payload.data.games.map((game) => game.id);
    expect(ids).not.toContain("coop-station");
    expect(ids).not.toContain("cat-mouse");
    expect(ids).not.toContain("sync");
    expect(ids).toContain("auction");
    expect(ids).toContain("artillery");
  });

  it("allows a 2p auction to start and submit one round", async () => {
    const p1 = await signInGuest();
    const p2 = await signInGuest();
    const code = await createRoom(p1.headers, 2);
    await joinRoom(p2.headers, code);

    const started = await startGame(p1.headers, code, "auction");
    expect(started.response.status).toBe(200);
    const gameId = started.payload.data!.gameId;

    const first = await bid(p1.headers, gameId, 10);
    expect(first.status).toBe(200);
    const firstPayload = (await first.json()) as {
      data: { pending: boolean; submittedSeats: number[] };
    };
    expect(firstPayload.data.pending).toBe(true);
    expect(firstPayload.data.submittedSeats).toHaveLength(1);

    const second = await bid(p2.headers, gameId, 20);
    expect(second.status).toBe(200);
    const secondPayload = (await second.json()) as {
      data: { pending: boolean; revision: number };
    };
    expect(secondPayload.data.pending).toBe(false);

    const view = await getGame(p1.headers, gameId);
    const viewPayload = (await view.json()) as {
      data: { game: { view: { round: number; lastResult: unknown } } };
    };
    expect(viewPayload.data.game.view.round).toBe(2);
    expect(viewPayload.data.game.view.lastResult).not.toBeNull();
  });
});
