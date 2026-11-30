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
import { revokeUserSessions } from "@/platform/auth/session-revocation";
import { applyGameAction } from "@/platform/engine/game-action";
import { startRoomGame } from "@/platform/engine/start-game";
import { prisma } from "@/platform/db/client";
import {
  closeRoom,
  createRoom,
  joinRoom,
  leaveRoom,
  postMessage,
} from "@/platform/rooms/service";
import { resetDatabase } from "../helpers/db";
import { POST as rematchRoute } from "@/app/api/rooms/[code]/rematch/route";
import { GET as getRoomRoute } from "@/app/api/rooms/[code]/route";
import { GET as getGameRoute } from "@/app/api/games/[gameId]/route";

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
    origin?: string | null;
    requestId?: string;
  } = { headers: new Headers() },
): Request {
  const headers = new Headers(options.headers);
  if (options.origin !== null) {
    headers.set("origin", options.origin ?? "http://localhost:3000");
  }
  if (options.requestId) headers.set("x-request-id", options.requestId);
  return new Request(`http://localhost:3000${path}`, {
    method: options.method ?? "GET",
    headers,
  });
}

function roomParams(code: string) {
  return { params: Promise.resolve({ code }) };
}

function gameParams(gameId: string) {
  return { params: Promise.resolve({ gameId }) };
}

async function rematch(
  headers: Headers,
  code: string,
  options: { origin?: string | null; requestId?: string } = {},
) {
  const response = await rematchRoute(
    request(`/api/rooms/${code}/rematch`, {
      method: "POST",
      headers,
      origin: options.origin,
      requestId: options.requestId,
    }),
    roomParams(code),
  );
  const payload = (await response.json()) as {
    ok?: boolean;
    data?: { gameId: string; roomCode: string; roomVersion: number };
    error?: { code?: string; message?: string };
  };
  return { response, payload };
}

async function getRoom(headers: Headers, code: string) {
  return getRoomRoute(
    request(`/api/rooms/${code}`, { headers }),
    roomParams(code),
  );
}

async function getGame(headers: Headers, gameId: string) {
  return getGameRoute(
    request(`/api/games/${gameId}`, { headers }),
    gameParams(gameId),
  );
}

async function startGame(hostUserId: string, code: string) {
  return startRoomGame({
    roomCode: code,
    hostUserId,
    gameType: "engine-fixture",
    config: { roundsPerPlayer: 1 },
  });
}

async function finishGame(gameId: string, actorIds: readonly string[]) {
  for (let index = 0; index < actorIds.length; index += 1) {
    const result = await applyGameAction(gameId, {
      actionId: `finish-${index + 1}`,
      type: "add",
      payload: { amount: 1 },
      actorId: actorIds[index]!,
    });
    expect(result.finished).toBe(index === actorIds.length - 1);
  }
  const stored = await prisma.game.findUniqueOrThrow({ where: { id: gameId } });
  expect(stored.status).toBe("FINISHED");
}

async function setupStartedRoom(playerCount = 2) {
  const host = await signInGuest("房主");
  const members = await Promise.all(
    Array.from({ length: playerCount - 1 }, (_, index) =>
      signInGuest(`成员${index + 1}`),
    ),
  );
  const room = await createRoom(host.userId, {
    name: "T-067 权限房",
    maxPlayers: playerCount,
  });
  for (const member of members) {
    await joinRoom(room.code, member.userId);
  }
  const started = await startGame(host.userId, room.code);
  return { host, members, room, gameId: started.gameId };
}

async function setupFinishedRoom() {
  const setup = await setupStartedRoom(2);
  await finishGame(setup.gameId, [setup.host.userId, setup.members[0]!.userId]);
  return setup;
}

function loggedLines(spy: {
  mock: { calls: unknown[][] };
}): Array<Record<string, unknown>> {
  return spy.mock.calls
    .map((call) => String(call[0]))
    .map((line) => {
      try {
        return JSON.parse(line) as Record<string, unknown>;
      } catch {
        return null;
      }
    })
    .filter((line): line is Record<string, unknown> => Boolean(line));
}

describe("T-067 rematch permission matrix", () => {
  it("rejects unauthenticated rematch and resource views with 401", async () => {
    const { room, gameId } = await setupFinishedRoom();
    const noSession = new Headers();

    const denied = await rematch(noSession, room.code);
    expect(denied.response.status).toBe(401);
    expect(denied.payload.error?.code).toBe("UNAUTHENTICATED");

    const roomView = await getRoom(noSession, room.code);
    expect(roomView.status).toBe(401);

    const gameView = await getGame(noSession, gameId);
    expect(gameView.status).toBe(401);

    const stored = await prisma.room.findUniqueOrThrow({
      where: { id: room.id },
    });
    expect(stored).toMatchObject({ status: "FINISHED", gameId });
    expect(await prisma.game.count()).toBe(1);
  });

  it("rejects a non-host member without changing host or game state", async () => {
    const { host, members, room, gameId } = await setupFinishedRoom();
    const before = await prisma.room.findUniqueOrThrow({
      where: { id: room.id },
    });

    const denied = await rematch(members[0]!.headers, room.code);
    expect(denied.response.status).toBe(403);
    expect(denied.payload.error?.code).toBe("FORBIDDEN");

    const after = await prisma.room.findUniqueOrThrow({
      where: { id: room.id },
    });
    expect(after).toMatchObject({
      hostId: host.userId,
      status: "FINISHED",
      gameId,
      version: before.version,
    });
    expect(await prisma.game.count()).toBe(1);

    const memberView = await getRoom(members[0]!.headers, room.code);
    expect(memberView.status).toBe(200);
    const memberPayload = (await memberView.json()) as {
      data: { room: { isHost: boolean; hostId: string | null } };
    };
    expect(memberPayload.data.room).toMatchObject({
      isHost: false,
      hostId: host.userId,
    });
  });

  it("rejects rematch in LOBBY, IN_GAME, and CLOSED rooms", async () => {
    // LOBBY：还没有上一局。
    const lobbyHost = await signInGuest("大厅房主");
    const lobbyRoom = await createRoom(lobbyHost.userId, {
      name: "T-067 大厅房",
      maxPlayers: 2,
    });
    const lobby = await rematch(lobbyHost.headers, lobbyRoom.code);
    expect(lobby.response.status).toBe(409);
    expect(lobby.payload.error?.message).toContain("上一局尚未结束");
    expect(await prisma.game.count()).toBe(0);

    // IN_GAME：上一局进行中。
    const inGame = await setupStartedRoom(2);
    const inGameDenied = await rematch(inGame.host.headers, inGame.room.code);
    expect(inGameDenied.response.status).toBe(409);
    expect(inGameDenied.payload.error?.code).toBe("ROOM_IN_GAME");
    expect(
      (await prisma.room.findUniqueOrThrow({ where: { id: inGame.room.id } }))
        .status,
    ).toBe("IN_GAME");
    expect(await prisma.game.count()).toBe(1);

    // CLOSED：房间已关闭，即使上一局已结束也不能 rematch。
    const closed = await setupFinishedRoom();
    await closeRoom(closed.room.code, closed.host.userId);
    const closedDenied = await rematch(closed.host.headers, closed.room.code);
    expect(closedDenied.response.status).toBe(409);
    expect(closedDenied.payload.error?.code).toBe("ROOM_CLOSED");
    expect(await prisma.game.count()).toBe(2);
  });

  it("rejects FINISHED rooms with an ACTIVE previous game, missing game, or missing room", async () => {
    // Room 被人为置为 FINISHED，但上一局仍是 ACTIVE。
    const activeGame = await setupStartedRoom(2);
    await prisma.room.update({
      where: { id: activeGame.room.id },
      data: { status: "FINISHED", version: { increment: 1 } },
    });
    const activeDenied = await rematch(
      activeGame.host.headers,
      activeGame.room.code,
    );
    expect(activeDenied.response.status).toBe(409);
    expect(activeDenied.payload.error?.message).toContain("上一局尚未结束");
    expect(
      (await prisma.game.findUniqueOrThrow({ where: { id: activeGame.gameId } }))
        .status,
    ).toBe("ACTIVE");
    expect(await prisma.game.count()).toBe(1);

    // FINISHED 房间没有 gameId 关联。
    const missingGame = await setupStartedRoom(2);
    await prisma.room.update({
      where: { id: missingGame.room.id },
      data: {
        status: "FINISHED",
        gameId: null,
        version: { increment: 1 },
      },
    });
    const missingGameDenied = await rematch(
      missingGame.host.headers,
      missingGame.room.code,
    );
    expect(missingGameDenied.response.status).toBe(409);
    expect(missingGameDenied.payload.error?.message).toContain(
      "房间没有可复用的上一局",
    );
    expect(await prisma.game.count()).toBe(2);

    // 房间不存在。
    const stranger = await signInGuest("找不到房间的人");
    const missingRoom = await rematch(stranger.headers, "ZZZZZZZZ");
    expect(missingRoom.response.status).toBe(404);
    expect(missingRoom.payload.error?.code).toBe("NOT_FOUND");
    expect(await prisma.game.count()).toBe(2);
  });

  it("lets the host rematch a finished game without widening access", async () => {
    const { host, members, room, gameId: oldGameId } =
      await setupFinishedRoom();
    const guest = members[0]!;

    const beforeRoom = await prisma.room.findUniqueOrThrow({
      where: { id: room.id },
      include: {
        members: {
          orderBy: { seat: "asc" },
          include: { user: { select: { name: true, isAnonymous: true } } },
        },
      },
    });
    const oldGame = await prisma.game.findUniqueOrThrow({
      where: { id: oldGameId },
    });

    const result = await rematch(host.headers, room.code);
    expect(result.response.status).toBe(200);
    expect(result.payload.data).toEqual({
      gameId: expect.any(String),
      roomCode: room.code,
      roomVersion: beforeRoom.version + 1,
    });
    const newGameId = result.payload.data!.gameId;
    expect(newGameId).not.toBe(oldGameId);

    const afterRoom = await prisma.room.findUniqueOrThrow({
      where: { id: room.id },
    });
    expect(afterRoom).toMatchObject({
      status: "IN_GAME",
      gameId: newGameId,
      version: beforeRoom.version + 1,
    });

    expect(
      (await prisma.game.findUniqueOrThrow({ where: { id: oldGameId } }))
        .status,
    ).toBe("FINISHED");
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
    });
    expect(
      newGame.players.map((player) => ({
        userId: player.userId,
        seat: player.seat,
        displayName: player.displayName,
        isAnonymous: player.isAnonymous,
      })),
    ).toEqual(
      beforeRoom.members.map((member) => ({
        userId: member.userId,
        seat: member.seat,
        displayName: member.user.name,
        isAnonymous: member.user.isAnonymous,
      })),
    );

    // 原成员可看新旧局；旧局保留 FINISHED 与旧 URL，roomCode 因不再反指房间而为 null。
    const hostOld = await getGame(host.headers, oldGameId);
    expect(hostOld.status).toBe(200);
    const hostOldPayload = (await hostOld.json()) as {
      data: { game: { status: string; roomCode: string | null } };
    };
    expect(hostOldPayload.data.game).toMatchObject({
      status: "FINISHED",
      roomCode: null,
    });

    const guestOld = await getGame(guest.headers, oldGameId);
    expect(guestOld.status).toBe(200);

    const hostNew = await getGame(host.headers, newGameId);
    const guestNew = await getGame(guest.headers, newGameId);
    expect(hostNew.status).toBe(200);
    expect(guestNew.status).toBe(200);
    const guestNewPayload = (await guestNew.json()) as {
      data: { game: { status: string; selfSeat: number; state?: unknown } };
    };
    expect(guestNewPayload.data.game).toMatchObject({
      status: "ACTIVE",
      selfSeat: 1,
    });
    expect(guestNewPayload.data.game).not.toHaveProperty("state");

    // 外部用户不能看私局、不能 rematch，也不能借 rematch 加入。
    const outsider = await signInGuest("局外人");
    expect((await getGame(outsider.headers, oldGameId)).status).toBe(403);
    expect((await getGame(outsider.headers, newGameId)).status).toBe(403);
    const outsiderRematch = await rematch(outsider.headers, room.code);
    expect(outsiderRematch.response.status).toBe(403);

    const outsiderRoom = await getRoom(outsider.headers, room.code);
    expect(outsiderRoom.status).toBe(200);
    const outsiderRoomPayload = (await outsiderRoom.json()) as {
      data: {
        room: {
          isMember: boolean;
          members: unknown[];
          hostId: string | null;
        };
      };
    };
    expect(outsiderRoomPayload.data.room).toMatchObject({
      isMember: false,
      members: [],
      hostId: null,
    });

    // rematch 回到 IN_GAME 后，join/leave/close 仍按 IN_GAME 拒绝。
    await expect(joinRoom(room.code, outsider.userId)).rejects.toMatchObject({
      code: "ROOM_IN_GAME",
    });
    await expect(leaveRoom(room.code, guest.userId)).rejects.toMatchObject({
      code: "ROOM_IN_GAME",
    });
    await expect(closeRoom(room.code, host.userId)).rejects.toMatchObject({
      code: "ROOM_IN_GAME",
    });
  });

  it("rejects cross-origin and origin-less rematch before any write", async () => {
    const { host, room, gameId } = await setupFinishedRoom();

    const crossOrigin = await rematch(host.headers, room.code, {
      origin: "https://evil.example",
    });
    expect(crossOrigin.response.status).toBe(403);
    expect(crossOrigin.payload.error?.code).toBe("FORBIDDEN");

    const noOrigin = await rematch(host.headers, room.code, { origin: null });
    expect(noOrigin.response.status).toBe(403);

    expect(
      await prisma.room.findUniqueOrThrow({ where: { id: room.id } }),
    ).toMatchObject({ status: "FINISHED", gameId });
    expect(await prisma.game.count()).toBe(1);

    const allowed = await rematch(host.headers, room.code);
    expect(allowed.response.status).toBe(200);
  });

  it("rate-limits rematch per user and room with Retry-After", async () => {
    const host = await signInGuest("限流房主");
    const room = await createRoom(host.userId, {
      name: "T-067 限流房",
      maxPlayers: 2,
    });

    const statuses: number[] = [];
    for (let index = 0; index < 6; index += 1) {
      const result = await rematch(host.headers, room.code);
      statuses.push(result.response.status);
    }
    expect(statuses.slice(0, 5)).toEqual([409, 409, 409, 409, 409]);
    expect(statuses[5]).toBe(429);

    const limited = await rematch(host.headers, room.code);
    expect(limited.response.status).toBe(429);
    expect(limited.response.headers.get("retry-after")).toBeTruthy();

    expect(
      (await prisma.room.findUniqueOrThrow({ where: { id: room.id } })).status,
    ).toBe("LOBBY");
    expect(await prisma.game.count()).toBe(0);
  });

  it("treats sequential duplicate submit as a conflict and concurrent rematch as one winner", async () => {
    const sequential = await setupFinishedRoom();
    const sequentialBefore = await prisma.room.findUniqueOrThrow({
      where: { id: sequential.room.id },
    });

    const first = await rematch(sequential.host.headers, sequential.room.code);
    expect(first.response.status).toBe(200);
    const second = await rematch(sequential.host.headers, sequential.room.code);
    expect(second.response.status).toBe(409);
    expect(second.payload.error?.code).toBe("ROOM_IN_GAME");

    expect(await prisma.game.count()).toBe(2);
    const sequentialRoom = await prisma.room.findUniqueOrThrow({
      where: { id: sequential.room.id },
    });
    expect(sequentialRoom).toMatchObject({
      status: "IN_GAME",
      gameId: first.payload.data!.gameId,
      version: sequentialBefore.version + 1,
    });

    // 并发：两个请求同时到达，只有一个 200。
    const concurrent = await setupFinishedRoom();
    const concurrentBefore = await prisma.room.findUniqueOrThrow({
      where: { id: concurrent.room.id },
    });
    const [left, right] = await Promise.all([
      rematch(concurrent.host.headers, concurrent.room.code),
      rematch(concurrent.host.headers, concurrent.room.code),
    ]);
    expect(
      [left.response.status, right.response.status].sort(),
    ).toEqual([200, 409]);

    const winner = left.response.status === 200 ? left : right;
    expect(await prisma.game.count()).toBe(4);
    const concurrentRoom = await prisma.room.findUniqueOrThrow({
      where: { id: concurrent.room.id },
    });
    expect(concurrentRoom).toMatchObject({
      status: "IN_GAME",
      gameId: winner.payload.data!.gameId,
      version: concurrentBefore.version + 1,
    });
    expect(
      await prisma.gamePlayer.count({
        where: { gameId: winner.payload.data!.gameId },
      }),
    ).toBe(2);
  });

  it("does not let a former host regain rematch permission after host transfer", async () => {
    const formerHost = await signInGuest("旧房主");
    const nextHost = await signInGuest("新房主");
    const member = await signInGuest("成员");
    const room = await createRoom(formerHost.userId, {
      name: "T-067 转移房",
      maxPlayers: 3,
    });
    await joinRoom(room.code, nextHost.userId);
    await joinRoom(room.code, member.userId);

    const left = await leaveRoom(room.code, formerHost.userId);
    expect(left).toMatchObject({ left: true, newHostId: nextHost.userId });

    const started = await startGame(nextHost.userId, room.code);
    await finishGame(started.gameId, [nextHost.userId, member.userId]);

    const oldHostDenied = await rematch(formerHost.headers, room.code);
    expect(oldHostDenied.response.status).toBe(403);
    expect(oldHostDenied.payload.error?.code).toBe("FORBIDDEN");

    const stored = await prisma.room.findUniqueOrThrow({
      where: { id: room.id },
    });
    expect(stored).toMatchObject({
      hostId: nextHost.userId,
      status: "FINISHED",
      gameId: started.gameId,
    });

    const newHostResult = await rematch(nextHost.headers, room.code);
    expect(newHostResult.response.status).toBe(200);
    const newGame = await prisma.game.findUniqueOrThrow({
      where: { id: newHostResult.payload.data!.gameId },
      include: { players: { orderBy: { seat: "asc" } } },
    });
    expect(newGame.createdById).toBe(nextHost.userId);
    expect(newGame.players.map((player) => player.userId)).toEqual([
      nextHost.userId,
      member.userId,
    ]);

    // 旧房主已离房且不是玩家，rematch 后仍不能查看新局。
    expect(
      (await getGame(formerHost.headers, newHostResult.payload.data!.gameId))
        .status,
    ).toBe(403);
  });

  it("rejects rematch and views after session revocation or suspension", async () => {
    const revoked = await setupFinishedRoom();
    const revokeResult = await revokeUserSessions({
      userId: revoked.host.userId,
    });
    expect(revokeResult.revokedSessions).toBe(1);

    const revokedRematch = await rematch(revoked.host.headers, revoked.room.code);
    expect(revokedRematch.response.status).toBe(401);
    expect((await getRoom(revoked.host.headers, revoked.room.code)).status).toBe(
      401,
    );
    expect((await getGame(revoked.host.headers, revoked.gameId)).status).toBe(
      401,
    );
    expect(await prisma.game.count()).toBe(1);
    // 同一房间的其他成员 Session 不受影响。
    expect((await getGame(revoked.members[0]!.headers, revoked.gameId)).status).toBe(
      200,
    );

    const suspended = await setupFinishedRoom();
    await prisma.user.update({
      where: { id: suspended.host.userId },
      data: { status: "SUSPENDED" },
    });
    expect(
      await prisma.session.count({ where: { userId: suspended.host.userId } }),
    ).toBeGreaterThan(0);

    const suspendedRematch = await rematch(
      suspended.host.headers,
      suspended.room.code,
    );
    expect(suspendedRematch.response.status).toBe(401);
    expect((await getGame(suspended.host.headers, suspended.gameId)).status).toBe(
      401,
    );
    expect(await prisma.game.count()).toBe(2);
  });

  it("logs only a rematch request summary without state, payload, or chat", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const error = vi.spyOn(console, "error").mockImplementation(() => {});

    const host = await signInGuest("日志房主");
    const guest = await signInGuest("日志成员");
    const room = await createRoom(host.userId, {
      name: "T067-SECRET-ROOM",
      maxPlayers: 2,
    });
    await joinRoom(room.code, guest.userId);
    await postMessage(room.code, host.userId, "T067-SECRET-CHAT");
    const started = await startGame(host.userId, room.code);
    await finishGame(started.gameId, [host.userId, guest.userId]);

    const result = await rematch(host.headers, room.code, {
      requestId: "req-t067-rematch",
    });
    expect(result.response.status).toBe(200);

    const lines = [...loggedLines(log), ...loggedLines(error)];
    const summaries = lines.filter(
      (line) =>
        line.event === "http_request" &&
        line.route === "/api/rooms/[code]/rematch",
    );
    expect(summaries).toHaveLength(1);
    expect(summaries[0]).toMatchObject({
      method: "POST",
      status: 200,
      requestId: "req-t067-rematch",
    });
    expect(summaries[0]?.durationMs).toBeDefined();

    const serialized = JSON.stringify(lines);
    expect(serialized).not.toContain("T067-SECRET-ROOM");
    expect(serialized).not.toContain("T067-SECRET-CHAT");
    expect(serialized).not.toContain("secret-");
    expect(serialized).not.toContain('"state"');
    expect(serialized).not.toContain('"payload"');
    expect(serialized).not.toContain('"seed"');
    expect(lines.some((line) => line.event === "unhandled_api_error")).toBe(
      false,
    );
  });
});
