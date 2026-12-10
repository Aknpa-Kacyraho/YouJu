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

interface AtaxxView {
  currentSeat: number;
  seatOrder: number[];
  board: number[];
  legalMoves: Array<{ from: number; to: number }>;
  moveCount: number;
  phase: string;
}

interface GameDto {
  gameId: string;
  gameType: string;
  selfSeat: number;
  view: AtaxxView;
}

async function createAndStartAtaxx() {
  const host = await signInGuest();
  const guest = await signInGuest();

  const roomResponse = await createRoomRoute(
    request("/api/rooms", {
      method: "POST",
      headers: host.headers,
      body: { name: "翻色棋集成测试", maxPlayers: 2 },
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
      body: { gameType: "ataxx", config: {} },
    }),
    { params: Promise.resolve({ code }) },
  );
  const startPayload = (await startResponse.json()) as {
    data?: { gameId: string };
  };
  expect(startPayload.data?.gameId).toBeTruthy();

  return { host, guest, gameId: startPayload.data!.gameId };
}

async function getGame(
  headers: Headers,
  gameId: string,
): Promise<GameDto> {
  const response = await getGameRoute(
    request(`/api/games/${gameId}`, { headers }),
    { params: Promise.resolve({ gameId }) },
  );
  expect(response.status).toBe(200);
  const payload = (await response.json()) as { data: { game: GameDto } };
  return payload.data.game;
}

describe("ataxx engine wiring", () => {
  it("keeps the archived game out of the lobby and accepts a legal move", async () => {
    const listResponse = await listGamesRoute(
      request("/api/games", { headers: (await signInGuest()).headers }),
    );
    const listPayload = (await listResponse.json()) as {
      data: { games: Array<{ id: string }> };
    };
    expect(listPayload.data.games.map((game) => game.id)).not.toContain(
      "ataxx",
    );

    const { host, guest, gameId } = await createAndStartAtaxx();
    const firstView = await getGame(host.headers, gameId);
    const currentIsHost = firstView.view.currentSeat === firstView.selfSeat;
    const currentHeaders = currentIsHost ? host.headers : guest.headers;

    const move = firstView.view.legalMoves[0]!;
    expect(move).toBeDefined();

    const actionResponse = await gameActionRoute(
      request(`/api/games/${gameId}/actions`, {
        method: "POST",
        headers: currentHeaders,
        body: {
          actionId: crypto.randomUUID(),
          type: "move",
          payload: { from: move.from, to: move.to },
        },
      }),
      { params: Promise.resolve({ gameId }) },
    );
    expect(actionResponse.status).toBe(200);

    const nextView = await getGame(host.headers, gameId);
    expect(nextView.view.board[move.to]).not.toBe(0);
    expect(nextView.view.moveCount).toBe(1);
    expect(nextView.view.phase).toBe("playing");
  });
});
