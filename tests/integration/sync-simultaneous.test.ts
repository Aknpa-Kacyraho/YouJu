import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { auth } from "@/platform/auth/auth";
import { prisma } from "@/platform/db/client";
import { resetDatabase } from "../helpers/db";
import { POST as createRoomRoute } from "@/app/api/rooms/route";
import { POST as joinRoomRoute } from "@/app/api/rooms/[code]/join/route";
import { POST as startGameRoute } from "@/app/api/rooms/[code]/start/route";
import { GET as getGameRoute } from "@/app/api/games/[gameId]/route";
import { POST as gameActionRoute } from "@/app/api/games/[gameId]/actions/route";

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
  options: { method?: string; headers: Headers; body?: unknown },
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

async function createRoom(headers: Headers, maxPlayers: number) {
  const response = await createRoomRoute(
    request("/api/rooms", {
      method: "POST",
      headers,
      body: { name: "同步测试房", maxPlayers },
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

async function startSync(headers: Headers, code: string) {
  const response = await startGameRoute(
    request(`/api/rooms/${code}/start`, {
      method: "POST",
      headers,
      body: { gameType: "sync", config: {} },
    }),
    { params: Promise.resolve({ code }) },
  );
  const payload = (await response.json()) as {
    data?: { gameId: string };
    error?: { message?: string };
  };
  return { response, payload };
}

async function action(
  headers: Headers,
  gameId: string,
  items: Array<Record<string, unknown>>,
) {
  return gameActionRoute(
    request(`/api/games/${gameId}/actions`, {
      method: "POST",
      headers,
      body: {
        actionId: crypto.randomUUID(),
        type: "sync-round",
        payload: { items },
      },
    }),
    { params: Promise.resolve({ gameId }) },
  );
}

async function view(headers: Headers, gameId: string) {
  const response = await getGameRoute(
    request(`/api/games/${gameId}`, { headers }),
    { params: Promise.resolve({ gameId }) },
  );
  const payload = (await response.json()) as {
    data: {
      game: {
        revision: number;
        submittedSeats: number[];
        view: {
          round: number;
          players: Array<{ seat: number; goal?: unknown }>;
        };
      };
    };
  };
  return { response, game: payload.data.game };
}

const waitRound = [
  { type: "wait" },
  { type: "wait" },
  { type: "wait" },
];

describe("sync simultaneous actions", () => {
  it("waits for all three players and resolves once", async () => {
    const p1 = await signInGuest();
    const p2 = await signInGuest();
    const p3 = await signInGuest();
    const code = await createRoom(p1.headers, 3);
    expect((await joinRoom(p2.headers, code)).status).toBe(200);
    expect((await joinRoom(p3.headers, code)).status).toBe(200);

    const started = await startSync(p1.headers, code);
    expect(started.response.status).toBe(200);
    const gameId = started.payload.data!.gameId;

    const first = await action(p1.headers, gameId, waitRound);
    expect(first.status).toBe(200);
    const firstPayload = (await first.json()) as {
      data: { pending: boolean; submittedSeats: number[]; revision: number };
    };
    expect(firstPayload.data.pending).toBe(true);
    expect(firstPayload.data.submittedSeats).toEqual([0]);
    expect(firstPayload.data.revision).toBe(0);

    const second = await action(p2.headers, gameId, waitRound);
    expect(second.status).toBe(200);
    const secondPayload = (await second.json()) as {
      data: { pending: boolean; submittedSeats: number[] };
    };
    expect(secondPayload.data.pending).toBe(true);
    expect(secondPayload.data.submittedSeats).toEqual([0, 1]);

    const third = await action(p3.headers, gameId, waitRound);
    expect(third.status).toBe(200);
    const thirdPayload = (await third.json()) as {
      data: { pending: boolean; revision: number; submittedSeats: number[] };
    };
    expect(thirdPayload.data.pending).toBe(false);
    expect(thirdPayload.data.revision).toBe(1);
    expect(thirdPayload.data.submittedSeats).toEqual([]);

    const after = await view(p1.headers, gameId);
    expect(after.game.revision).toBe(1);
    expect(after.game.view.round).toBe(2);
  });

  it("does not expose other players' secret goals", async () => {
    const p1 = await signInGuest();
    const p2 = await signInGuest();
    const p3 = await signInGuest();
    const code = await createRoom(p1.headers, 3);
    await joinRoom(p2.headers, code);
    await joinRoom(p3.headers, code);
    const started = await startSync(p1.headers, code);
    const gameId = started.payload.data!.gameId;

    const own = await view(p1.headers, gameId);
    expect(own.game.view.players[0]).toHaveProperty("goal");
    expect(own.game.view.players[1]).not.toHaveProperty("goal");
    expect(own.game.view.players[2]).not.toHaveProperty("goal");
  });
});
