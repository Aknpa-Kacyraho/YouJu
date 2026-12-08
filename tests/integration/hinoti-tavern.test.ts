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

async function createRoom(headers: Headers) {
  const response = await createRoomRoute(
    request("/api/rooms", {
      method: "POST",
      headers,
      body: { name: "日之地酒馆测试", maxPlayers: 2 },
    }),
  );
  const payload = (await response.json()) as { data: { room: { code: string } } };
  return payload.data.room.code;
}

async function joinRoom(headers: Headers, code: string) {
  return joinRoomRoute(
    request(`/api/rooms/${code}/join`, { method: "POST", headers }),
    { params: Promise.resolve({ code }) },
  );
}

async function startTavern(headers: Headers, code: string) {
  const response = await startGameRoute(
    request(`/api/rooms/${code}/start`, {
      method: "POST",
      headers,
      body: { gameType: "hinoti-tavern", config: {} },
    }),
    { params: Promise.resolve({ code }) },
  );
  const payload = (await response.json()) as {
    data?: { gameId: string };
    error?: { message?: string };
  };
  return { response, payload };
}

async function act(headers: Headers, gameId: string, action: string) {
  return gameActionRoute(
    request(`/api/games/${gameId}/actions`, {
      method: "POST",
      headers,
      body: {
        actionId: crypto.randomUUID(),
        type: "day",
        payload: { action, vote: "go" },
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
        finished: boolean;
        view: {
          day: number;
          phase: string;
          you: { goal: string; privateLog: string[] };
          outcome: { goals: unknown[] } | null;
        };
      };
    };
  };
  return { response, game: payload.data.game };
}

describe("hinoti tavern", () => {
  it("starts a 2p tavern, resolves a day and finishes after five days", async () => {
    const p1 = await signInGuest();
    const p2 = await signInGuest();
    const code = await createRoom(p1.headers);
    await joinRoom(p2.headers, code);

    const started = await startTavern(p1.headers, code);
    expect(started.response.status).toBe(200);
    const gameId = started.payload.data!.gameId;

    const first = await act(p1.headers, gameId, "investigate");
    expect(first.status).toBe(200);
    const firstPayload = (await first.json()) as {
      data: { pending: boolean; submittedSeats: number[] };
    };
    expect(firstPayload.data.pending).toBe(true);
    expect(firstPayload.data.submittedSeats).toEqual([0]);

    const second = await act(p2.headers, gameId, "ask-mira");
    expect(second.status).toBe(200);
    const secondPayload = (await second.json()) as {
      data: { pending: boolean; revision: number };
    };
    expect(secondPayload.data.pending).toBe(false);
    expect(secondPayload.data.revision).toBe(1);

    const day2 = await view(p1.headers, gameId);
    expect(day2.game.view.day).toBe(2);
    expect(day2.game.view.you.privateLog.length).toBeGreaterThan(0);

    let current = day2.game.view;
    let guard = 0;
    while (current.phase === "playing" && guard < 6) {
      await act(p1.headers, gameId, "investigate");
      await act(p2.headers, gameId, "ask-mira");
      current = (await view(p1.headers, gameId)).game.view;
      guard += 1;
    }
    expect(current.phase).toBe("finished");
    expect(current.outcome).not.toBeNull();
    expect(current.outcome?.goals).toHaveLength(2);

    const game = await prisma.game.findUniqueOrThrow({ where: { id: gameId } });
    expect(game.status).toBe("FINISHED");
  });
});
