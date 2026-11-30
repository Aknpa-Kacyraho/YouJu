import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { auth } from "@/platform/auth/auth";
import { revokeUserSessions } from "@/platform/auth/session-revocation";
import { prisma } from "@/platform/db/client";
import { resetDatabase } from "../helpers/db";
import { POST as createRoomRoute } from "@/app/api/rooms/route";
import { POST as joinRoomRoute } from "@/app/api/rooms/[code]/join/route";
import { POST as startGameRoute } from "@/app/api/rooms/[code]/start/route";
import { GET as getGameRoute } from "@/app/api/games/[gameId]/route";
import { POST as actionRoute } from "@/app/api/games/[gameId]/actions/route";
import { GET as streamRoute } from "@/app/api/games/[gameId]/stream/route";

beforeEach(async () => {
  await resetDatabase();
});

afterAll(async () => {
  await prisma.$disconnect();
});

function cookieHeaders(response: Response): Headers {
  return new Headers({
    cookie: response.headers
      .getSetCookie()
      .map((cookie) => cookie.split(";")[0])
      .filter(Boolean)
      .join("; "),
  });
}

async function signInGuest(name: string) {
  const response = await auth.api.signInAnonymous({ asResponse: true });
  const headers = cookieHeaders(response);
  const session = await auth.api.getSession({ headers });
  const userId = session?.user?.id as string;
  await prisma.user.update({ where: { id: userId }, data: { name } });
  return { headers, userId };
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

interface ApiEnvelope<T> {
  ok: boolean;
  data?: T;
  error?: { code?: string; message?: string };
}

async function createRoom(
  headers: Headers,
  maxPlayers: number,
): Promise<{ status: number; code?: string }> {
  const response = await createRoomRoute(
    request("/api/rooms", {
      method: "POST",
      headers,
      body: { name: "共谋安全测试", maxPlayers },
    }),
  );
  const payload = (await response.json()) as ApiEnvelope<{
    room: { code: string };
  }>;
  return { status: response.status, code: payload.data?.room.code };
}

async function joinRoom(headers: Headers, code: string): Promise<number> {
  const response = await joinRoomRoute(
    request(`/api/rooms/${code}/join`, { method: "POST", headers }),
    { params: Promise.resolve({ code }) },
  );
  return response.status;
}

async function startCoop(
  headers: Headers,
  code: string,
): Promise<{ status: number; gameId?: string }> {
  const response = await startGameRoute(
    request(`/api/rooms/${code}/start`, {
      method: "POST",
      headers,
      body: { gameType: "coop-station" },
    }),
    { params: Promise.resolve({ code }) },
  );
  const payload = (await response.json()) as ApiEnvelope<{ gameId: string }>;
  return { status: response.status, gameId: payload.data?.gameId };
}

interface CoopViewPayload {
  selfSeat: number;
  finished: boolean;
  view: {
    selfSeat: number;
    finished: boolean;
    privateClues: { id: string; text: string; ownerSeat: number }[];
    publicClues: { id: string; text: string }[];
  };
}

async function getGame(
  headers: Headers,
  gameId: string,
): Promise<{ status: number; payload?: ApiEnvelope<{ game: CoopViewPayload }> }> {
  const response = await getGameRoute(
    request(`/api/games/${gameId}`, { headers }),
    { params: Promise.resolve({ gameId }) },
  );
  const payload = (await response.json()) as ApiEnvelope<{
    game: CoopViewPayload;
  }>;
  return { status: response.status, payload };
}

async function act(
  headers: Headers,
  gameId: string,
  body: unknown,
): Promise<{ status: number; payload: ApiEnvelope<{ idempotent?: boolean; revision?: number }> }> {
  const response = await actionRoute(
    request(`/api/games/${gameId}/actions`, {
      method: "POST",
      headers,
      body,
    }),
    { params: Promise.resolve({ gameId }) },
  );
  const payload = (await response.json()) as ApiEnvelope<{
    idempotent?: boolean;
    revision?: number;
  }>;
  return { status: response.status, payload };
}

async function setupGame() {
  const host = await signInGuest("安全房主");
  const guest = await signInGuest("安全队友");
  const outsider = await signInGuest("安全旁观者");
  const room = await createRoom(host.headers, 2);
  expect(room.status).toBe(200);
  expect(room.code).toBeDefined();
  expect(await joinRoom(guest.headers, room.code!)).toBe(200);
  const started = await startCoop(host.headers, room.code!);
  expect(started.status).toBe(200);
  expect(started.gameId).toBeDefined();
  return {
    host,
    guest,
    outsider,
    roomCode: room.code!,
    gameId: started.gameId!,
  };
}

describe("coop-station multiplayer security", () => {
  it("isolates players, rejects outsiders, and ignores forged actor ids", async () => {
    const { host, guest, outsider, gameId } = await setupGame();

    const hostView = await getGame(host.headers, gameId);
    const guestView = await getGame(guest.headers, gameId);
    const outsiderView = await getGame(outsider.headers, gameId);

    expect(hostView.status).toBe(200);
    expect(guestView.status).toBe(200);
    expect(outsiderView.status).toBe(403);

    const hostClues = hostView.payload!.data!.game.view.privateClues;
    const guestClues = guestView.payload!.data!.game.view.privateClues;
    expect(hostClues.length).toBeGreaterThan(0);
    expect(guestClues.length).toBeGreaterThan(0);
    const hostJson = JSON.stringify(hostView.payload);
    const guestJson = JSON.stringify(guestView.payload);
    for (const clue of guestClues) {
      expect(hostJson).not.toContain(clue.text);
    }
    for (const clue of hostClues) {
      expect(guestJson).not.toContain(clue.text);
    }
    expect(hostJson).not.toContain("zoneModule");
    expect(hostJson).not.toContain("zoneCell");

    const forged = await act(host.headers, gameId, {
      actionId: "forged-actor",
      type: "pass",
      payload: {},
      actorId: guest.userId,
    });
    expect(forged.status).toBe(200);
    const stored = await prisma.gameAction.findFirstOrThrow({
      where: { gameId, actionId: "forged-actor" },
      select: { actorId: true },
    });
    expect(stored.actorId).toBe(host.userId);

    await prisma.game.update({
      where: { id: gameId },
      data: { status: "FINISHED", phase: "finished", finishedAt: new Date() },
    });
    const afterFinish = await act(host.headers, gameId, {
      actionId: "after-finish",
      type: "pass",
      payload: {},
    });
    expect(afterFinish.status).toBe(409);
    expect(afterFinish.payload.error?.code).toBe("GAME_FINISHED");
  });

  it("rejects wrong turns, foreign clues, duplicate ids and concurrent writes", async () => {
    const { host, guest, gameId } = await setupGame();
    const hostView = await getGame(host.headers, gameId);
    const guestView = await getGame(guest.headers, gameId);
    const hostClue = hostView.payload!.data!.game.view.privateClues[0]!;
    const guestClue = guestView.payload!.data!.game.view.privateClues[0]!;

    const foreignClue = await act(host.headers, gameId, {
      actionId: "foreign-clue",
      type: "reveal",
      payload: { clueId: guestClue.id },
    });
    expect(foreignClue.status).toBe(422);
    expect(foreignClue.payload.error?.code).toBe("INVALID_ACTION");

    const wrongTurn = await act(guest.headers, gameId, {
      actionId: "wrong-turn",
      type: "pass",
      payload: {},
    });
    expect(wrongTurn.status).toBe(422);

    const first = await act(host.headers, gameId, {
      actionId: "dup-action",
      type: "reveal",
      payload: { clueId: hostClue.id },
    });
    expect(first.status).toBe(200);
    const duplicate = await act(host.headers, gameId, {
      actionId: "dup-action",
      type: "reveal",
      payload: { clueId: hostClue.id },
    });
    expect(duplicate.status).toBe(200);
    expect(duplicate.payload.data?.idempotent).toBe(true);
    expect(duplicate.payload.data?.revision).toBe(first.payload.data?.revision);

    const reused = await act(guest.headers, gameId, {
      actionId: "dup-action",
      type: "reveal",
      payload: { clueId: guestClue.id },
    });
    expect(reused.status).toBe(409);
    expect(reused.payload.error?.code).toBe("CONFLICT");

    const before = await prisma.game.findUniqueOrThrow({
      where: { id: gameId },
      select: { revision: true },
    });
    const current = await getGame(host.headers, gameId);
    expect(current.payload!.data!.game.view.selfSeat).toBe(0);

    const race = await Promise.all([
      act(host.headers, gameId, {
        actionId: "race-a",
        type: "pass",
        payload: {},
      }),
      act(host.headers, gameId, {
        actionId: "race-b",
        type: "pass",
        payload: {},
      }),
    ]);
    const statuses = race.map((item) => item.status).sort();
    expect(statuses).toContain(200);
    expect(statuses.filter((status) => status === 200)).toHaveLength(1);
    const actions = await prisma.gameAction.count({
      where: { gameId, actionId: { in: ["race-a", "race-b"] } },
    });
    expect(actions).toBe(1);
    const after = await prisma.game.findUniqueOrThrow({
      where: { id: gameId },
      select: { revision: true },
    });
    expect(after.revision).toBe(before.revision + 1);
  });

  it("rejects 1 or 3 players for the 2p game", async () => {
    const host = await signInGuest("人数房主");

    const shortRoom = await createRoom(host.headers, 2);
    const shortStart = await startCoop(host.headers, shortRoom.code!);
    expect(shortStart.status).toBe(422);
    expect(await prisma.game.count()).toBe(0);

    await resetDatabase();
    const host2 = await signInGuest("人数房主二");
    const guest2A = await signInGuest("人数甲二");
    const guest2B = await signInGuest("人数乙二");
    const longRoom = await createRoom(host2.headers, 3);
    expect(await joinRoom(guest2A.headers, longRoom.code!)).toBe(200);
    expect(await joinRoom(guest2B.headers, longRoom.code!)).toBe(200);
    const longStart = await startCoop(host2.headers, longRoom.code!);
    expect(longStart.status).toBe(422);
    expect(await prisma.game.count()).toBe(0);
  });

  it("cuts game view, action and stream access after session revocation", async () => {
    const { host, guest, gameId } = await setupGame();
    expect((await getGame(host.headers, gameId)).status).toBe(200);

    const revoked = await revokeUserSessions({ userId: host.userId });
    expect(revoked.revokedSessions).toBeGreaterThan(0);

    expect((await getGame(host.headers, gameId)).status).toBe(401);
    const action = await act(host.headers, gameId, {
      actionId: "after-revoke",
      type: "pass",
      payload: {},
    });
    expect(action.status).toBe(401);

    const stream = await streamRoute(
      request(`/api/games/${gameId}/stream`, { headers: host.headers }),
      { params: Promise.resolve({ gameId }) },
    );
    expect(stream.status).toBe(401);
    await stream.body?.cancel();

    expect((await getGame(guest.headers, gameId)).status).toBe(200);
  });
});
