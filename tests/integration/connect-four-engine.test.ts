import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { auth } from "@/platform/auth/auth";
import { prisma } from "@/platform/db/client";
import { resetDatabase } from "../helpers/db";
import { POST as createRoomRoute } from "@/app/api/rooms/route";
import { POST as joinRoomRoute } from "@/app/api/rooms/[code]/join/route";
import { POST as startGameRoute } from "@/app/api/rooms/[code]/start/route";
import { GET as getGameRoute } from "@/app/api/games/[gameId]/route";
import { GET as listGamesRoute } from "@/app/api/games/route";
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

interface GameView {
  game: {
    gameId: string;
    gameType: string;
    selfSeat: number;
    view: {
      board: number[];
      currentSeat: number;
      seatOrder: number[];
      phase: string;
    };
  };
}

async function createAndStartConnectFour() {
  const host = await signInGuest();
  const guest = await signInGuest();

  const roomResponse = await createRoomRoute(
    request("/api/rooms", {
      method: "POST",
      headers: host.headers,
      body: { name: "四子棋集成测试", maxPlayers: 2 },
    }),
  );
  const roomPayload = (await roomResponse.json()) as {
    data: { room: { code: string } };
  };
  const code = roomPayload.data.room.code;

  await joinRoomRoute(
    request(`/api/rooms/${code}/join`, {
      method: "POST",
      headers: guest.headers,
    }),
    { params: Promise.resolve({ code }) },
  );

  const startResponse = await startGameRoute(
    request(`/api/rooms/${code}/start`, {
      method: "POST",
      headers: host.headers,
      body: { gameType: "connect-four", config: {} },
    }),
    { params: Promise.resolve({ code }) },
  );
  const startPayload = (await startResponse.json()) as {
    data?: { gameId: string };
    error?: { code?: string; message?: string };
  };
  expect(startPayload.data?.gameId).toBeTruthy();

  return {
    host,
    guest,
    gameId: startPayload.data!.gameId,
  };
}

async function getGame(headers: Headers, gameId: string): Promise<GameView["game"]> {
  const response = await getGameRoute(
    request(`/api/games/${gameId}`, { headers }),
    { params: Promise.resolve({ gameId }) },
  );
  expect(response.status).toBe(200);
  const payload = (await response.json()) as { data: GameView };
  return payload.data.game;
}

describe("connect-four engine wiring", () => {
  it("keeps the archived game out of the lobby and lets the current player drop a disc", async () => {
    const listResponse = await listGamesRoute(
      request("/api/games", { headers: (await signInGuest()).headers }),
    );
    const listPayload = (await listResponse.json()) as {
      data: { games: Array<{ id: string }> };
    };
    expect(listPayload.data.games.map((game) => game.id)).not.toContain(
      "connect-four",
    );

    const { host, guest, gameId } = await createAndStartConnectFour();
    const firstView = await getGame(host.headers, gameId);

    const currentIsHost = firstView.view.currentSeat === firstView.selfSeat;
    const currentHeaders = currentIsHost ? host.headers : guest.headers;
    const currentSeat = firstView.view.currentSeat;

    const actionResponse = await gameActionRoute(
      request(`/api/games/${gameId}/actions`, {
        method: "POST",
        headers: currentHeaders,
        body: {
          actionId: crypto.randomUUID(),
          type: "drop",
          payload: { column: 0 },
        },
      }),
      { params: Promise.resolve({ gameId }) },
    );
    expect(actionResponse.status).toBe(200);

    const nextView = await getGame(host.headers, gameId);
    expect(nextView.view.board[35]).toBe(
      currentSeat === firstView.view.seatOrder[0] ? 1 : 2,
    );
    expect(nextView.view.currentSeat).not.toBe(currentSeat);
  });
});
