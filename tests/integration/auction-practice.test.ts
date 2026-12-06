import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { auth } from "@/platform/auth/auth";
import { prisma } from "@/platform/db/client";
import { PRACTICE_BOT_USER_ID } from "@/platform/engine/bots";
import { resetDatabase } from "../helpers/db";
import { POST as practiceRoute } from "@/app/api/practice/auction/route";
import { GET as getGameRoute } from "@/app/api/games/[gameId]/route";
import { POST as gameActionRoute } from "@/app/api/games/[gameId]/actions/route";
import { POST as forfeitRoute } from "@/app/api/games/[gameId]/forfeit/route";
import { POST as feedbackRoute } from "@/app/api/feedback/route";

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

async function createPractice(headers: Headers) {
  const response = await practiceRoute(
    request("/api/practice/auction", {
      method: "POST",
      headers,
      body: {},
    }),
  );
  const payload = (await response.json()) as {
    data?: { gameId: string; roomCode: string };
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
        isPractice: boolean;
        players: Array<{ displayName: string }>;
        view: { round: number; players: unknown[] };
      };
    };
  };
  return { response, game: payload.data.game };
}

describe("auction practice", () => {
  it("creates a bot game and resolves the round after the human bids", async () => {
    const human = await signInGuest();
    const created = await createPractice(human.headers);
    expect(created.response.status).toBe(200);
    const gameId = created.payload.data!.gameId;

    const bot = await prisma.user.findUnique({
      where: { id: PRACTICE_BOT_USER_ID },
    });
    expect(bot).not.toBeNull();

    const before = await view(human.headers, gameId);
    expect(before.game.isPractice).toBe(true);
    expect(before.game.players).toHaveLength(2);
    expect(before.game.players[1]?.displayName).toContain("练习对手");

    const response = await bid(human.headers, gameId, 10);
    expect(response.status).toBe(200);
    const result = (await response.json()) as {
      data: { pending: boolean; revision: number; finished: boolean };
    };
    expect(result.data.pending).toBe(false);
    expect(result.data.revision).toBe(1);
    expect(result.data.finished).toBe(false);

    const after = await view(human.headers, gameId);
    expect(after.game.view.round).toBe(2);

    const funFeedback = await feedbackRoute(
      request("/api/feedback", {
        method: "POST",
        headers: human.headers,
        body: {
          requestId: `fun:${gameId}:s0`,
          type: "FUN",
          body: "GOOD",
          gameId,
          gameType: "auction",
        },
      }),
    );
    expect(funFeedback.status).toBe(422);

    const actions = await prisma.gameAction.findMany({
      where: { gameId, revisionAfter: 1 },
      orderBy: { seq: "asc" },
      select: { actorId: true, type: true },
    });
    expect(actions).toHaveLength(2);
    expect(actions.some((action) => action.actorId === PRACTICE_BOT_USER_ID)).toBe(
      true,
    );
    expect(actions.every((action) => action.type === "bid")).toBe(true);

    const forfeit = await forfeitRoute(
      request(`/api/games/${gameId}/forfeit`, {
        method: "POST",
        headers: human.headers,
        body: {},
      }),
      { params: Promise.resolve({ gameId }) },
    );
    expect(forfeit.status).toBe(200);
    const game = await prisma.game.findUniqueOrThrow({
      where: { id: gameId },
      include: { room: true },
    });
    expect(game.status).toBe("FINISHED");
    expect(game.outcome).toMatchObject({
      result: "CANCELLED",
      endReason: "PLAYER_LEFT",
    });
    expect(game.room?.status).toBe("CLOSED");
  });
});
