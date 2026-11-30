import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { auth } from "@/platform/auth/auth";
import { gameHub } from "@/platform/realtime/game-hub";
import { prisma } from "@/platform/db/client";
import { resetDatabase } from "../helpers/db";
import { POST as createRoomRoute } from "@/app/api/rooms/route";
import { GET as getRoomRoute } from "@/app/api/rooms/[code]/route";
import { POST as joinRoomRoute } from "@/app/api/rooms/[code]/join/route";
import { POST as closeRoomRoute } from "@/app/api/rooms/[code]/close/route";
import { POST as startGameRoute } from "@/app/api/rooms/[code]/start/route";
import { GET as getGameRoute } from "@/app/api/games/[gameId]/route";
import { GET as listGamesRoute } from "@/app/api/games/route";
import { POST as gameActionRoute } from "@/app/api/games/[gameId]/actions/route";
import { GET as gameStreamRoute } from "@/app/api/games/[gameId]/stream/route";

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

async function signInGuest() {
  const response = await auth.api.signInAnonymous({ asResponse: true });
  const headers = cookieHeaders(response);
  const session = await auth.api.getSession({ headers });
  return { headers, userId: session?.user?.id as string };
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

async function createRoom(headers: Headers, maxPlayers = 2) {
  const response = await createRoomRoute(
    request("/api/rooms", {
      method: "POST",
      headers,
      body: { name: "P2-A API 房", maxPlayers },
    }),
  );
  const payload = (await response.json()) as {
    data: { room: { code: string; id: string } };
  };
  return payload.data.room;
}

async function joinRoom(headers: Headers, code: string) {
  return joinRoomRoute(
    request(`/api/rooms/${code}/join`, { method: "POST", headers }),
    { params: Promise.resolve({ code }) },
  );
}

async function startGame(
  headers: Headers,
  code: string,
  body: Record<string, unknown> = {
    gameType: "engine-fixture",
    config: { roundsPerPlayer: 1 },
  },
) {
  const response = await startGameRoute(
    request(`/api/rooms/${code}/start`, {
      method: "POST",
      headers,
      body,
    }),
    { params: Promise.resolve({ code }) },
  );
  const payload = (await response.json()) as {
    data?: {
      gameId: string;
      started: boolean;
      roomVersion: number;
    };
    error?: { code?: string; message?: string };
  };
  return { response, payload };
}

async function action(
  headers: Headers,
  gameId: string,
  body: Record<string, unknown>,
) {
  return gameActionRoute(
    request(`/api/games/${gameId}/actions`, {
      method: "POST",
      headers,
      body,
    }),
    { params: Promise.resolve({ gameId }) },
  );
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

describe("game HTTP routes", () => {
  it("lists playable games and hides internal fixtures", async () => {
    const guest = await signInGuest();
    const response = await listGamesRoute(
      request("/api/games", { headers: guest.headers }),
    );
    expect(response.status).toBe(200);
    const payload = (await response.json()) as {
      data: { games: Array<{ id: string; players: { min: number } }> };
    };
    const ids = payload.data.games.map((game) => game.id);
    expect(ids).toContain("demo-quick");
    expect(ids).not.toContain("engine-fixture");
    expect(
      payload.data.games.find((game) => game.id === "demo-quick")?.players.min,
    ).toBe(4);
  });

  it("enforces host-only start and returns the same game idempotently", async () => {
    const host = await signInGuest();
    const guest = await signInGuest();
    const room = await createRoom(host.headers, 2);
    expect((await joinRoom(guest.headers, room.code)).status).toBe(200);

    const denied = await startGame(guest.headers, room.code);
    expect(denied.response.status).toBe(403);

    const first = await startGame(host.headers, room.code);
    expect(first.response.status).toBe(200);
    expect(first.payload.data?.started).toBe(true);

    const second = await startGame(host.headers, room.code);
    expect(second.response.status).toBe(200);
    expect(second.payload.data?.started).toBe(false);
    expect(second.payload.data?.gameId).toBe(first.payload.data?.gameId);

    const roomResponse = await getRoomRoute(
      request(`/api/rooms/${room.code}`, { headers: host.headers }),
      { params: Promise.resolve({ code: room.code }) },
    );
    const roomPayload = (await roomResponse.json()) as {
      data: { room: { status: string; gameId: string | null } };
    };
    expect(roomPayload.data.room.status).toBe("IN_GAME");
    expect(roomPayload.data.room.gameId).toBe(first.payload.data?.gameId);
  });

  it("rejects invalid start bodies without creating a game", async () => {
    const host = await signInGuest();
    const guest = await signInGuest();
    const room = await createRoom(host.headers, 2);
    await joinRoom(guest.headers, room.code);

    const unknown = await startGame(host.headers, room.code, {
      gameType: "missing-game",
    });
    expect(unknown.response.status).toBe(404);

    const invalidConfig = await startGame(host.headers, room.code, {
      gameType: "engine-fixture",
      config: { roundsPerPlayer: 9 },
    });
    expect(invalidConfig.response.status).toBe(400);

    const malformed = await startGame(host.headers, room.code, {
      gameType: "bad game type!",
    });
    expect(malformed.response.status).toBe(400);

    expect(await prisma.game.count()).toBe(0);
    const stored = await prisma.room.findUniqueOrThrow({ where: { id: room.id } });
    expect(stored.status).toBe("LOBBY");
  });

  it("projects only the viewer's view and ignores forged actor ids", async () => {
    const host = await signInGuest();
    const guest = await signInGuest();
    const outsider = await signInGuest();
    const room = await createRoom(host.headers, 2);
    await joinRoom(guest.headers, room.code);
    const started = await startGame(host.headers, room.code);
    const gameId = started.payload.data!.gameId;

    const hostViewResponse = await getGameRoute(
      request(`/api/games/${gameId}`, { headers: host.headers }),
      { params: Promise.resolve({ gameId }) },
    );
    expect(hostViewResponse.status).toBe(200);
    const hostPayload = (await hostViewResponse.json()) as {
      data: {
        game: {
          selfSeat: number;
          view: { selfSeat: number; selfSecret: string };
          players: Array<{ seat: number; userId?: string }>;
          state?: unknown;
        };
      };
    };
    expect(hostPayload.data.game.selfSeat).toBe(0);
    expect(hostPayload.data.game.view.selfSeat).toBe(0);

    const guestViewResponse = await getGameRoute(
      request(`/api/games/${gameId}`, { headers: guest.headers }),
      { params: Promise.resolve({ gameId }) },
    );
    const guestPayload = (await guestViewResponse.json()) as {
      data: { game: { view: { selfSecret: string } } };
    };
    const serialized = JSON.stringify(hostPayload);
    expect(serialized).not.toContain(guestPayload.data.game.view.selfSecret);
    expect(serialized).not.toContain('"secrets"');
    expect(hostPayload.data.game).not.toHaveProperty("state");
    expect(hostPayload.data.game.players[0]).not.toHaveProperty("userId");

    const outsiderView = await getGameRoute(
      request(`/api/games/${gameId}`, { headers: outsider.headers }),
      { params: Promise.resolve({ gameId }) },
    );
    expect(outsiderView.status).toBe(403);

    const hostAction = await action(host.headers, gameId, {
      actionId: "http-action-1",
      type: "add",
      payload: { amount: 1 },
      actorId: guest.userId,
    });
    expect(hostAction.status).toBe(200);
    const storedAction = await prisma.gameAction.findFirstOrThrow({
      where: { gameId, actionId: "http-action-1" },
    });
    expect(storedAction.actorId).toBe(host.userId);

    const duplicate = await action(host.headers, gameId, {
      actionId: "http-action-1",
      type: "add",
      payload: { amount: 1 },
    });
    const duplicatePayload = (await duplicate.json()) as {
      data: { idempotent: boolean; revision: number };
    };
    expect(duplicate.status).toBe(200);
    expect(duplicatePayload.data.idempotent).toBe(true);
    expect(duplicatePayload.data.revision).toBe(1);

    const guestAction = await action(guest.headers, gameId, {
      actionId: "http-action-2",
      type: "add",
      payload: { amount: 1 },
    });
    expect(guestAction.status).toBe(200);
    const finished = (await guestAction.json()) as {
      data: { status: string; finished: boolean };
    };
    expect(finished.data).toMatchObject({ status: "FINISHED", finished: true });

    const afterFinish = await action(host.headers, gameId, {
      actionId: "http-action-3",
      type: "add",
      payload: { amount: 1 },
    });
    expect(afterFinish.status).toBe(409);

    const closedByGuest = await closeRoomRoute(
      request(`/api/rooms/${room.code}/close`, {
        method: "POST",
        headers: guest.headers,
      }),
      { params: Promise.resolve({ code: room.code }) },
    );
    expect(closedByGuest.status).toBe(403);
    const closedByHost = await closeRoomRoute(
      request(`/api/rooms/${room.code}/close`, {
        method: "POST",
        headers: host.headers,
      }),
      { params: Promise.resolve({ code: room.code }) },
    );
    expect(closedByHost.status).toBe(200);
    const closedPayload = (await closedByHost.json()) as {
      data: { room: { status: string } };
    };
    expect(closedPayload.data.room.status).toBe("CLOSED");
  });

  it("broadcasts game revision changes over SSE and cleans up", async () => {
    const host = await signInGuest();
    const guest = await signInGuest();
    const room = await createRoom(host.headers, 2);
    await joinRoom(guest.headers, room.code);
    const started = await startGame(host.headers, room.code);
    const gameId = started.payload.data!.gameId;

    const streamResponse = await gameStreamRoute(
      request(`/api/games/${gameId}/stream`, { headers: host.headers }),
      { params: Promise.resolve({ gameId }) },
    );
    expect(streamResponse.status).toBe(200);
    expect(streamResponse.headers.get("content-type")).toContain(
      "text/event-stream",
    );

    const reader = streamResponse.body?.getReader();
    expect(reader).toBeDefined();
    const ready = await readUntil(reader!, "event: ready");
    expect(ready).toContain("event: ready");

    const first = await action(host.headers, gameId, {
      actionId: "sse-action-1",
      type: "add",
      payload: { amount: 1 },
    });
    expect(first.status).toBe(200);
    const update = await readUntil(reader!, "event: game.updated");
    expect(update).toContain("event: game.updated");

    await reader!.cancel();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(gameHub.roomConnectionCount(gameId)).toBe(0);
  });
});
