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
import { applyGameAction } from "@/platform/engine/game-action";
import { requireGameDefinition } from "@/platform/engine/definitions";
import {
  createRoomGameInTransaction,
  roomWithMembersInclude,
} from "@/platform/engine/room-game";
import { startRoomGame } from "@/platform/engine/start-game";
import { roomHub } from "@/platform/realtime/room-hub";
import { prisma } from "@/platform/db/client";
import {
  createRoom as createRoomService,
  joinRoom as joinRoomService,
} from "@/platform/rooms/service";
import { createTestUser, resetDatabase } from "../helpers/db";
import { GET as getRoomRoute } from "@/app/api/rooms/[code]/route";
import { POST as closeRoomRoute } from "@/app/api/rooms/[code]/close/route";
import { POST as rematchRoute } from "@/app/api/rooms/[code]/rematch/route";
import { GET as getGameRoute } from "@/app/api/games/[gameId]/route";
import { GET as roomStreamRoute } from "@/app/api/rooms/[code]/stream/route";

beforeEach(async () => {
  await resetDatabase();
});

afterEach(() => {
  vi.restoreAllMocks();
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

async function signInGuest(name?: string) {
  const response = await auth.api.signInAnonymous({ asResponse: true });
  const headers = cookieHeaders(response);
  const session = await auth.api.getSession({ headers });
  const userId = session?.user?.id as string;
  if (name) {
    await prisma.user.update({ where: { id: userId }, data: { name } });
  }
  return { headers, userId };
}

function request(
  path: string,
  options: {
    method?: string;
    headers: Headers;
    body?: unknown;
    requestId?: string;
    origin?: string | null;
  },
): Request {
  const headers = new Headers(options.headers);
  if (options.origin !== null) {
    headers.set("origin", options.origin ?? "http://localhost:3000");
  }
  if (options.requestId) headers.set("x-request-id", options.requestId);
  if (options.body !== undefined) headers.set("content-type", "application/json");
  return new Request(`http://localhost:3000${path}`, {
    method: options.method ?? "GET",
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
}

function params(code: string) {
  return { params: Promise.resolve({ code }) };
}

// 房间创建走 service，避开 `/api/rooms` 的 5 次/小时 IP 限流；
// rematch 本身仍走真实 HTTP 路由，覆盖鉴权、同源、限流与响应契约。
async function createRoom(userId: string, maxPlayers = 2) {
  return createRoomService(userId, {
    name: "Rematch 测试房",
    maxPlayers,
  });
}

async function joinRoom(code: string, userId: string) {
  return joinRoomService(code, userId);
}

async function startGame(userId: string, code: string) {
  return startRoomGame({
    roomCode: code,
    hostUserId: userId,
    gameType: "engine-fixture",
    config: { roundsPerPlayer: 1 },
  });
}

async function sendAction(
  userId: string,
  gameId: string,
  actionId: string,
) {
  return applyGameAction(gameId, {
    actionId,
    type: "add",
    payload: { amount: 1 },
    actorId: userId,
  });
}

async function rematch(
  headers: Headers,
  code: string,
  options: { requestId?: string; origin?: string | null } = {},
) {
  const response = await rematchRoute(
    request(`/api/rooms/${code}/rematch`, {
      method: "POST",
      headers,
      requestId: options.requestId,
      origin: options.origin,
    }),
    params(code),
  );
  const payload = (await response.json()) as {
    ok?: boolean;
    data?: { gameId: string; roomCode: string; roomVersion: number };
    error?: { code?: string; message?: string };
  };
  return { response, payload };
}

async function setupStartedRoom() {
  const host = await signInGuest("房主");
  const guest = await signInGuest("访客");
  const room = await createRoom(host.userId, 2);
  await joinRoom(room.code, guest.userId);
  const started = await startGame(host.userId, room.code);
  return {
    host,
    guest,
    room,
    gameId: started.gameId,
  };
}

async function setupFinishedRoom() {
  const setup = await setupStartedRoom();
  const first = await sendAction(setup.host.userId, setup.gameId, "finish-1");
  expect(first.finished).toBe(false);
  const second = await sendAction(setup.guest.userId, setup.gameId, "finish-2");
  expect(second).toMatchObject({ finished: true, status: "FINISHED" });
  return setup;
}

async function readUntil(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  needle: string,
  timeoutMs = 4000,
): Promise<string> {
  const decoder = new TextDecoder();
  let buffer = "";
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    const timeout = new Promise<never>((_, reject) =>
      setTimeout(
        () => reject(new Error(`timeout waiting for ${needle}`)),
        Math.max(1, deadline - Date.now()),
      ),
    );
    const result = await Promise.race([reader.read(), timeout]);
    if (result.done) break;
    buffer += decoder.decode(result.value, { stream: true });
    if (buffer.includes(needle)) return buffer;
  }
  throw new Error(`stream ended before ${needle}: ${buffer.slice(0, 300)}`);
}

describe("T-062 room rematch", () => {
  it("creates a new game for the host and keeps the old game finished", async () => {
    const { host, guest, room, gameId: oldGameId } = await setupFinishedRoom();

    const before = await prisma.room.findUniqueOrThrow({
      where: { id: room.id },
      include: roomWithMembersInclude,
    });
    const oldGame = await prisma.game.findUniqueOrThrow({
      where: { id: oldGameId },
      include: { players: { orderBy: { seat: "asc" } } },
    });
    expect(oldGame.status).toBe("FINISHED");
    expect(oldGame.mode).toBe("QUICK");

    const result = await rematch(host.headers, room.code);
    expect(result.response.status).toBe(200);
    expect(result.response.headers.get("cache-control")).toBe("no-store");
    expect(result.payload.ok).toBe(true);
    expect(result.payload.data).toEqual({
      gameId: expect.any(String),
      roomCode: room.code,
      roomVersion: before.version + 1,
    });

    const newGameId = result.payload.data!.gameId;
    expect(newGameId).not.toBe(oldGameId);

    const after = await prisma.room.findUniqueOrThrow({
      where: { id: room.id },
    });
    expect(after).toMatchObject({
      status: "IN_GAME",
      gameId: newGameId,
      gameType: "engine-fixture",
      version: before.version + 1,
    });

    const newGame = await prisma.game.findUniqueOrThrow({
      where: { id: newGameId },
      include: { players: { orderBy: { seat: "asc" } } },
    });
    expect(newGame).toMatchObject({
      status: "ACTIVE",
      mode: "QUICK",
      revision: 0,
      gameType: oldGame.gameType,
      schemaVersion: oldGame.schemaVersion,
      config: oldGame.config,
      finishedAt: null,
      outcome: null,
    });
    expect(newGame.seed).not.toBe(oldGame.seed);
    expect(
      newGame.players.map((player) => ({
        userId: player.userId,
        seat: player.seat,
        displayName: player.displayName,
        isAnonymous: player.isAnonymous,
      })),
    ).toEqual(
      before.members
        .slice()
        .sort((left, right) => left.seat - right.seat)
        .map((member) => ({
          userId: member.userId,
          seat: member.seat,
          displayName: member.user.name,
          isAnonymous: member.user.isAnonymous,
        })),
    );

    const oldGameAfter = await prisma.game.findUniqueOrThrow({
      where: { id: oldGameId },
    });
    expect(oldGameAfter.status).toBe("FINISHED");
    expect(
      await prisma.gameAction.count({ where: { gameId: oldGameId } }),
    ).toBe(2);
    expect(
      await prisma.gamePlayer.count({ where: { gameId: oldGameId } }),
    ).toBe(2);

    // 旧局 URL 仍可访问；Room 指向新局。
    const oldView = await getGameRoute(
      request(`/api/games/${oldGameId}`, { headers: host.headers }),
      { params: Promise.resolve({ gameId: oldGameId }) },
    );
    expect(oldView.status).toBe(200);
    const oldViewPayload = (await oldView.json()) as {
      data: { game: { gameId: string; status: string; finished: boolean } };
    };
    expect(oldViewPayload.data.game).toMatchObject({
      gameId: oldGameId,
      status: "FINISHED",
      finished: true,
    });

    const roomView = await getRoomRoute(
      request(`/api/rooms/${room.code}`, { headers: host.headers }),
      params(room.code),
    );
    const roomViewPayload = (await roomView.json()) as {
      data: { room: { status: string; gameId: string; version: number } };
    };
    expect(roomViewPayload.data.room).toMatchObject({
      status: "IN_GAME",
      gameId: newGameId,
      version: before.version + 1,
    });

    const newView = await getGameRoute(
      request(`/api/games/${newGameId}`, { headers: guest.headers }),
      { params: Promise.resolve({ gameId: newGameId }) },
    );
    expect(newView.status).toBe(200);
    const newViewPayload = (await newView.json()) as {
      data: {
        game: {
          gameId: string;
          status: string;
          revision: number;
          selfSeat: number;
          state?: unknown;
        };
      };
    };
    expect(newViewPayload.data.game).toMatchObject({
      gameId: newGameId,
      status: "ACTIVE",
      revision: 0,
      selfSeat: 1,
    });
    expect(newViewPayload.data.game).not.toHaveProperty("state");
  });

  it("rejects non-host, unauthenticated, cross-origin, and non-finished rooms", async () => {
    const { host, guest, room } = await setupFinishedRoom();

    const nonHost = await rematch(guest.headers, room.code);
    expect(nonHost.response.status).toBe(403);
    expect(nonHost.payload.error?.code).toBe("FORBIDDEN");

    const noAuth = await rematch(new Headers(), room.code);
    expect(noAuth.response.status).toBe(401);

    const crossOrigin = await rematch(host.headers, room.code, {
      origin: "https://evil.example",
    });
    expect(crossOrigin.response.status).toBe(403);

    // LOBBY：上一局还没有开始。
    const lobbyHost = await signInGuest("大厅房主");
    const lobbyRoom = await createRoom(lobbyHost.userId, 2);
    const lobby = await rematch(lobbyHost.headers, lobbyRoom.code);
    expect(lobby.response.status).toBe(409);
    expect(lobby.payload.error?.message).toContain("上一局尚未结束");

    // IN_GAME：对局进行中。
    const inGameHost = await signInGuest("进行中房主");
    const inGameGuest = await signInGuest("进行中访客");
    const inGameRoom = await createRoom(inGameHost.userId, 2);
    await joinRoom(inGameRoom.code, inGameGuest.userId);
    await startGame(inGameHost.userId, inGameRoom.code);
    const inGame = await rematch(inGameHost.headers, inGameRoom.code);
    expect(inGame.response.status).toBe(409);
    expect(inGame.payload.error?.code).toBe("ROOM_IN_GAME");

    // CLOSED：已关闭房间。
    const closed = await closeRoomRoute(
      request(`/api/rooms/${room.code}/close`, {
        method: "POST",
        headers: host.headers,
      }),
      params(room.code),
    );
    expect(closed.status).toBe(200);
    const closedRematch = await rematch(host.headers, room.code);
    expect(closedRematch.response.status).toBe(409);
    expect(closedRematch.payload.error?.code).toBe("ROOM_CLOSED");
  });

  it("rejects rematch when the previous game did not actually finish", async () => {
    const { host, room, gameId } = await setupStartedRoom();
    await prisma.room.update({
      where: { id: room.id },
      data: { status: "FINISHED", version: { increment: 1 } },
    });

    const result = await rematch(host.headers, room.code);
    expect(result.response.status).toBe(409);
    expect(result.payload.error?.message).toContain("上一局尚未结束");
    expect(await prisma.game.count()).toBe(1);
    expect((await prisma.game.findUniqueOrThrow({ where: { id: gameId } })).status).toBe(
      "ACTIVE",
    );
  });

  it("rejects member counts outside the game range with 422", async () => {
    // 人数不足：删掉一名成员后只剩房主。
    const below = await setupFinishedRoom();
    await prisma.roomMember.deleteMany({
      where: { roomId: below.room.id, userId: below.guest.userId },
    });
    const tooFew = await rematch(below.host.headers, below.room.code);
    expect(tooFew.response.status).toBe(422);
    expect(tooFew.payload.error?.code).toBe("VALIDATION_FAILED");

    // 人数超限：fixture 上限 4，直接补到 5 名成员。
    const above = await setupFinishedRoom();
    const extras = await Promise.all(
      Array.from({ length: 3 }, (_, index) =>
        createTestUser({
          email: `rematch-extra-${index}-${crypto.randomUUID()}@example.test`,
          name: `额外成员${index}`,
        }),
      ),
    );
    await prisma.roomMember.createMany({
      data: extras.map((user, index) => ({
        roomId: above.room.id,
        userId: user.id,
        seat: index + 2,
      })),
    });
    const tooMany = await rematch(above.host.headers, above.room.code);
    expect(tooMany.response.status).toBe(422);
    expect(tooMany.payload.error?.code).toBe("VALIDATION_FAILED");
    expect(await prisma.game.count()).toBe(2);
  });

  it("allows only one of two concurrent rematches and leaves no orphan game", async () => {
    const { host, room, gameId: oldGameId } = await setupFinishedRoom();
    const before = await prisma.room.findUniqueOrThrow({ where: { id: room.id } });

    const [first, second] = await Promise.all([
      rematch(host.headers, room.code),
      rematch(host.headers, room.code),
    ]);

    const statuses = [first.response.status, second.response.status].sort();
    expect(statuses).toEqual([200, 409]);

    const winner = first.response.status === 200 ? first : second;
    const loser = first.response.status === 200 ? second : first;
    expect(loser.payload.error?.message).toBeTruthy();

    const after = await prisma.room.findUniqueOrThrow({ where: { id: room.id } });
    expect(after).toMatchObject({
      status: "IN_GAME",
      gameId: winner.payload.data!.gameId,
      version: before.version + 1,
    });
    expect(after.gameId).not.toBe(oldGameId);

    // 旧局 + 新局，没有第三次并发产生的孤儿 Game/GamePlayer。
    expect(await prisma.game.count()).toBe(2);
    expect(
      await prisma.gamePlayer.count({
        where: { gameId: winner.payload.data!.gameId },
      }),
    ).toBe(2);
    expect(
      await prisma.gamePlayer.count({ where: { gameId: oldGameId } }),
    ).toBe(2);
  });

  it("rolls back the game insert when the room conditional update loses", async () => {
    const { host, room } = await setupFinishedRoom();
    const snapshot = await prisma.room.findUniqueOrThrow({
      where: { id: room.id },
      include: roomWithMembersInclude,
    });
    const definition = requireGameDefinition("engine-fixture");
    const gamesBefore = await prisma.game.count();
    const playersBefore = await prisma.gamePlayer.count();

    await expect(
      prisma.$transaction((tx) =>
        createRoomGameInTransaction(tx, {
          // 版本落后一个：Game/GamePlayer 已创建，但 Room 条件更新匹配不到。
          room: { ...snapshot, version: snapshot.version - 1 },
          definition,
          gameType: "engine-fixture",
          config: { roundsPerPlayer: 1 },
          seed: "rollback-seed",
          now: 1_700_000_000_000,
          createdById: host.userId,
          expectedStatus: "FINISHED",
          expectedGameId: snapshot.gameId,
        }),
      ),
    ).rejects.toMatchObject({ code: "CONFLICT" });

    expect(await prisma.game.count()).toBe(gamesBefore);
    expect(await prisma.gamePlayer.count()).toBe(playersBefore);
    expect(
      await prisma.game.count({ where: { seed: "rollback-seed" } }),
    ).toBe(0);
    const stored = await prisma.room.findUniqueOrThrow({ where: { id: room.id } });
    expect(stored).toMatchObject({
      status: "FINISHED",
      version: snapshot.version,
    });
  });

  it("broadcasts room.updated with IN_GAME, version, and the new game id", async () => {
    const { host, room } = await setupFinishedRoom();

    const streamResponse = await roomStreamRoute(
      request(`/api/rooms/${room.code}/stream`, { headers: host.headers }),
      params(room.code),
    );
    expect(streamResponse.status).toBe(200);
    const reader = streamResponse.body?.getReader();
    expect(reader).toBeDefined();
    const ready = await readUntil(reader!, "event: ready");
    expect(ready).toContain("event: ready");

    const result = await rematch(host.headers, room.code);
    expect(result.response.status).toBe(200);

    const update = await readUntil(reader!, "event: room.updated");
    expect(update).toContain('"status":"IN_GAME"');
    expect(update).toContain(`"gameId":"${result.payload.data!.gameId}"`);
    expect(update).toContain(`"version":${result.payload.data!.roomVersion}`);

    await reader!.cancel();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(roomHub.roomConnectionCount(room.code)).toBe(0);
  });

  it("rate-limits rematch per user and room without consuming success", async () => {
    const host = await signInGuest("限流房主");
    const room = await createRoom(host.userId, 2);

    const statuses: number[] = [];
    for (let index = 0; index < 6; index += 1) {
      const result = await rematch(host.headers, room.code);
      statuses.push(result.response.status);
    }
    expect(statuses.slice(0, 5)).toEqual([409, 409, 409, 409, 409]);
    expect(statuses[5]).toBe(429);

    const last = await rematch(host.headers, room.code);
    expect(last.response.status).toBe(429);
    expect(last.response.headers.get("retry-after")).toBeTruthy();
  });

  it("logs a request summary without game state or payload", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const { host, room } = await setupFinishedRoom();

    const result = await rematch(host.headers, room.code, {
      requestId: "req-rematch-1",
    });
    expect(result.response.status).toBe(200);

    const lines = log.mock.calls
      .map((call) => String(call[0]))
      .map((line) => {
        try {
          return JSON.parse(line) as Record<string, unknown>;
        } catch {
          return null;
        }
      })
      .filter((line): line is Record<string, unknown> => Boolean(line))
      .filter(
        (line) =>
          line.event === "http_request" &&
          line.route === "/api/rooms/[code]/rematch",
      );

    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({
      method: "POST",
      status: 200,
      requestId: "req-rematch-1",
    });
    expect(lines[0]?.durationMs).toBeDefined();
    const serialized = JSON.stringify(lines);
    expect(serialized).not.toContain("secret-");
    expect(serialized).not.toContain("engine-fixture");
    expect(serialized).not.toContain("state");
  });
});
