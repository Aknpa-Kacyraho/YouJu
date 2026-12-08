import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { auth } from "@/platform/auth/auth";
import { prisma } from "@/platform/db/client";
import { resetDatabase } from "../helpers/db";
import { POST as createRoomRoute } from "@/app/api/rooms/route";
import { POST as joinRoomRoute } from "@/app/api/rooms/[code]/join/route";
import { POST as startGameRoute } from "@/app/api/rooms/[code]/start/route";
import { GET as getGameRoute } from "@/app/api/games/[gameId]/route";
import { POST as gameActionRoute } from "@/app/api/games/[gameId]/actions/route";
import { POST as forfeitRoute } from "@/app/api/games/[gameId]/forfeit/route";
import {
  resetGameCleanupForTests,
  runGameCleanupOnce,
} from "@/platform/engine/game-cleanup";
import { GAME_LIFECYCLE } from "@/platform/engine/constants";

beforeEach(async () => {
  resetGameCleanupForTests();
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
      body: { name: "逆页酒馆测试", maxPlayers: 2 },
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

async function startStory(headers: Headers, code: string) {
  const response = await startGameRoute(
    request(`/api/rooms/${code}/start`, {
      method: "POST",
      headers,
      body: { gameType: "reverse-tavern", config: {} },
    }),
    { params: Promise.resolve({ code }) },
  );
  const payload = (await response.json()) as {
    data?: { gameId: string };
    error?: { message?: string };
  };
  return { response, payload };
}

async function act(
  headers: Headers,
  gameId: string,
  focus: string,
  response: string,
  vote: string,
) {
  return gameActionRoute(
    request(`/api/games/${gameId}/actions`, {
      method: "POST",
      headers,
      body: {
        actionId: crypto.randomUUID(),
        type: "chapter",
        payload: { focus, response, vote },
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
        submittedSeats: number[];
        view: {
          chapter: number;
          phase: string;
          chapterContent: { title: string };
          you: { memories: string[]; clues: string[] };
          outcome: { title: string; personal: string[] } | null;
        };
      };
    };
  };
  return { response, game: payload.data.game };
}

describe("reverse tavern", () => {
  it("runs a 2p story through three chapters without auto-cleanup", async () => {
    const p1 = await signInGuest();
    const p2 = await signInGuest();
    const code = await createRoom(p1.headers);
    await joinRoom(p2.headers, code);
    const started = await startStory(p1.headers, code);
    expect(started.response.status).toBe(200);
    const gameId = started.payload.data!.gameId;

    await runGameCleanupOnce(
      Date.now() + GAME_LIFECYCLE.staleActivityMs * 10,
      true,
    );
    const alive = await prisma.game.findUniqueOrThrow({ where: { id: gameId } });
    expect(alive.status).toBe("ACTIVE");

    const forfeit = await forfeitRoute(
      request(`/api/games/${gameId}/forfeit`, {
        method: "POST",
        headers: p1.headers,
      }),
      { params: Promise.resolve({ gameId }) },
    );
    expect(forfeit.status).toBe(409);

    const first = await act(p1.headers, gameId, "sumi", "help-sort", "record");
    expect(first.status).toBe(200);
    const pending = (await first.json()) as {
      data: { pending: boolean; submittedSeats: number[] };
    };
    expect(pending.data.pending).toBe(true);
    expect(pending.data.submittedSeats).toEqual([0]);

    const second = await act(p2.headers, gameId, "rin", "ask-partner", "open");
    expect(second.status).toBe(200);
    const resolved = (await second.json()) as {
      data: { pending: boolean; revision: number };
    };
    expect(resolved.data.pending).toBe(false);
    expect(resolved.data.revision).toBe(1);

    const chapter2 = await view(p1.headers, gameId);
    expect(chapter2.game.view.chapter).toBe(2);
    expect(chapter2.game.view.you.memories.length).toBeGreaterThan(0);
    expect(chapter2.game.view.you.clues.length).toBeGreaterThan(0);
    expect(chapter2.game.view.outcome).toBeNull();

    await act(p1.headers, gameId, "sumi", "ask-fear", "wall");
    await act(p2.headers, gameId, "chikage", "ask-signature", "archive");
    await act(p1.headers, gameId, "sumi", "record-route", "follow");
    await act(p2.headers, gameId, "ritsu", "urge-report", "coordinate");

    const finished = await view(p1.headers, gameId);
    expect(finished.game.finished).toBe(true);
    expect(finished.game.view.phase).toBe("finished");
    expect(finished.game.view.outcome?.title).toContain("地图之外的人");
    expect(finished.game.view.outcome?.personal.length).toBeGreaterThan(0);
  });
});
