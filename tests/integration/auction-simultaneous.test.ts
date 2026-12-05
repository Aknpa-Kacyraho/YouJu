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
      body: { name: "落槌测试房", maxPlayers },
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

async function startAuction(headers: Headers, code: string) {
  const response = await startGameRoute(
    request(`/api/rooms/${code}/start`, {
      method: "POST",
      headers,
      body: { gameType: "auction", config: {} },
    }),
    { params: Promise.resolve({ code }) },
  );
  const payload = (await response.json()) as {
    data?: { gameId: string };
    error?: { message?: string };
  };
  return { response, payload };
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
          lot: { actual: number | null } | null;
          lastResult: { winner: number | null; actual: number } | null;
          players: Array<{ seat: number; contract?: unknown }>;
        };
      };
    };
  };
  return { response, game: payload.data.game };
}

describe("auction simultaneous bids", () => {
  it("waits for all bids and publishes the result", async () => {
    const p1 = await signInGuest();
    const p2 = await signInGuest();
    const p3 = await signInGuest();
    const code = await createRoom(p1.headers, 3);
    await joinRoom(p2.headers, code);
    await joinRoom(p3.headers, code);

    const started = await startAuction(p1.headers, code);
    expect(started.response.status).toBe(200);
    const gameId = started.payload.data!.gameId;

    const first = await bid(p1.headers, gameId, 10);
    expect(first.status).toBe(200);
    const firstPayload = (await first.json()) as {
      data: { pending: boolean; submittedSeats: number[] };
    };
    expect(firstPayload.data.pending).toBe(true);
    expect(firstPayload.data.submittedSeats).toEqual([0]);

    const second = await bid(p2.headers, gameId, 20);
    expect(second.status).toBe(200);
    const secondPayload = (await second.json()) as {
      data: { pending: boolean };
    };
    expect(secondPayload.data.pending).toBe(true);

    const third = await bid(p3.headers, gameId, 5);
    expect(third.status).toBe(200);
    const thirdPayload = (await third.json()) as {
      data: { pending: boolean; revision: number };
    };
    expect(thirdPayload.data.pending).toBe(false);
    expect(thirdPayload.data.revision).toBe(1);

    const after = await view(p1.headers, gameId);
    expect(after.game.revision).toBe(1);
    expect(after.game.view.round).toBe(2);
    expect(after.game.view.lastResult?.winner).toBe(1);
    expect(after.game.view.lastResult?.actual).toBeGreaterThan(0);
    expect(after.game.view.lot?.actual).toBeNull();
  });

  it("does not expose other players' contracts", async () => {
    const p1 = await signInGuest();
    const p2 = await signInGuest();
    const p3 = await signInGuest();
    const code = await createRoom(p1.headers, 3);
    await joinRoom(p2.headers, code);
    await joinRoom(p3.headers, code);
    const started = await startAuction(p1.headers, code);
    const gameId = started.payload.data!.gameId;

    const own = await view(p1.headers, gameId);
    expect(own.game.view.players[0]).not.toHaveProperty("contract");
    expect(own.game.view.players[1]).not.toHaveProperty("contract");
    expect(own.game.view.players[2]).not.toHaveProperty("contract");
  });
});
