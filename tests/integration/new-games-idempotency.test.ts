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

interface GameView {
  currentSeat: number;
  legalMoves?: number[] | Array<{ from: number; to: number }>;
  board?: number[];
  moveCount?: number;
  shotCount?: number;
  tanks?: Array<{ seat: number; hp: number }>;
}

interface GameDto {
  gameId: string;
  gameType: string;
  selfSeat: number;
  revision: number;
  view: GameView;
}

async function setup(gameType: string) {
  const host = await signInGuest();
  const guest = await signInGuest();

  const roomResponse = await createRoomRoute(
    request("/api/rooms", {
      method: "POST",
      headers: host.headers,
      body: { name: `幂等测试-${gameType}`, maxPlayers: 2 },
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
      body: { gameType, config: {} },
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

async function postAction(
  headers: Headers,
  gameId: string,
  body: Record<string, unknown>,
) {
  const response = await gameActionRoute(
    request(`/api/games/${gameId}/actions`, {
      method: "POST",
      headers,
      body,
    }),
    { params: Promise.resolve({ gameId }) },
  );
  expect(response.status).toBe(200);
  return (await response.json()) as {
    data: { revision: number; idempotent: boolean };
  };
}

async function assertIdempotent(
  gameType: string,
  buildAction: (game: GameDto) => Record<string, unknown>,
) {
  const { host, guest, gameId } = await setup(gameType);
  const first = await getGame(host.headers, gameId);
  const currentHeaders =
    first.view.currentSeat === first.selfSeat ? host.headers : guest.headers;
  const actionId = `idem-${gameType}`;
  const body = { actionId, ...buildAction(first) };

  const once = await postAction(currentHeaders, gameId, body);
  expect(once.data.idempotent).toBe(false);

  const afterOnce = await getGame(host.headers, gameId);
  const twice = await postAction(currentHeaders, gameId, body);
  expect(twice.data.idempotent).toBe(true);

  const afterTwice = await getGame(host.headers, gameId);
  expect(afterTwice.revision).toBe(afterOnce.revision);
  expect(afterTwice.view).toEqual(afterOnce.view);
}

describe("new game idempotency", () => {
  it("does not double-apply connect-four drops", async () => {
    await assertIdempotent("connect-four", () => ({
      type: "drop",
      payload: { column: 0 },
    }));
  });

  it("does not double-apply reversi placements", async () => {
    await assertIdempotent("reversi", (game) => ({
      type: "place",
      payload: {
        index: (game.view.legalMoves as number[])[0]!,
      },
    }));
  });

  it("does not double-apply ataxx moves", async () => {
    await assertIdempotent("ataxx", (game) => {
      const move = (
        game.view.legalMoves as Array<{ from: number; to: number }>
      )[0]!;
      return {
        type: "move",
        payload: { from: move.from, to: move.to },
      };
    });
  });

  it("does not double-apply artillery shots", async () => {
    await assertIdempotent("artillery", () => ({
      type: "fire",
      payload: { angle: 45, power: 40 },
    }));
  });
});
