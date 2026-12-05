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
      body: { name: "猫鼠测试房", maxPlayers: 2 },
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

async function startCatMouse(headers: Headers, code: string) {
  const response = await startGameRoute(
    request(`/api/rooms/${code}/start`, {
      method: "POST",
      headers,
      body: { gameType: "cat-mouse", config: {} },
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
          role: string;
          mouseCell: string | null;
          exit: string | null;
        };
      };
    };
  };
  return { response, game: payload.data.game };
}

describe("cat-mouse simultaneous actions", () => {
  it("starts a two-player game and keeps the first submission hidden", async () => {
    const mouse = await signInGuest();
    const cat = await signInGuest();
    const code = await createRoom(mouse.headers);
    expect((await joinRoom(cat.headers, code)).status).toBe(200);

    const started = await startCatMouse(mouse.headers, code);
    expect(started.response.status).toBe(200);
    const gameId = started.payload.data?.gameId;
    expect(gameId).toBeTruthy();

    const mouseSubmit = await action(mouse.headers, gameId!, {
      actionId: crypto.randomUUID(),
      type: "mouse-move",
      payload: { dir: "right", fake: false, trace: "right" },
    });
    expect(mouseSubmit.status).toBe(200);
    const mousePayload = (await mouseSubmit.json()) as {
      data: { pending: boolean; submittedSeats: number[]; revision: number };
    };
    expect(mousePayload.data.pending).toBe(true);
    expect(mousePayload.data.submittedSeats).toEqual([0]);
    expect(mousePayload.data.revision).toBe(0);

    const catView = await view(cat.headers, gameId!);
    expect(catView.game.submittedSeats).toEqual([0]);
    expect(catView.game.view.role).toBe("cat");
    expect(catView.game.view.mouseCell).toBeNull();
    expect(catView.game.view.exit).toBeNull();
    expect(catView.game.revision).toBe(0);

    const catSubmit = await action(cat.headers, gameId!, {
      actionId: crypto.randomUUID(),
      type: "cat-move",
      payload: { dir: "stay" },
    });
    expect(catSubmit.status).toBe(200);
    const catPayload = (await catSubmit.json()) as {
      data: { pending: boolean; revision: number; finished: boolean };
    };
    expect(catPayload.data.pending).toBe(false);
    expect(catPayload.data.revision).toBe(1);

    const after = await view(mouse.headers, gameId!);
    expect(after.game.revision).toBe(1);
    expect(after.game.submittedSeats).toEqual([]);
    expect(after.game.view.round).toBe(2);
  });

  it("is idempotent for the same actionId and rejects a second submission", async () => {
    const mouse = await signInGuest();
    const cat = await signInGuest();
    const code = await createRoom(mouse.headers);
    await joinRoom(cat.headers, code);
    const started = await startCatMouse(mouse.headers, code);
    const gameId = started.payload.data!.gameId;

    const actionId = crypto.randomUUID();
    const first = await action(mouse.headers, gameId, {
      actionId,
      type: "mouse-move",
      payload: { dir: "right", fake: false, trace: "right" },
    });
    expect(first.status).toBe(200);

    const duplicate = await action(mouse.headers, gameId, {
      actionId,
      type: "mouse-move",
      payload: { dir: "right", fake: false, trace: "right" },
    });
    expect(duplicate.status).toBe(200);
    const duplicatePayload = (await duplicate.json()) as {
      data: { idempotent: boolean };
    };
    expect(duplicatePayload.data.idempotent).toBe(true);

    const secondSeat = await action(mouse.headers, gameId, {
      actionId: crypto.randomUUID(),
      type: "mouse-move",
      payload: { dir: "left", fake: false, trace: "left" },
    });
    expect(secondSeat.status).toBe(409);
  });

  it("resolves when the cat submits first", async () => {
    const mouse = await signInGuest();
    const cat = await signInGuest();
    const code = await createRoom(mouse.headers);
    await joinRoom(cat.headers, code);
    const started = await startCatMouse(mouse.headers, code);
    const gameId = started.payload.data!.gameId;

    const catSubmit = await action(cat.headers, gameId, {
      actionId: crypto.randomUUID(),
      type: "cat-search",
      payload: { target: "A1" },
    });
    expect(catSubmit.status).toBe(200);
    const catPayload = (await catSubmit.json()) as {
      data: { pending: boolean };
    };
    expect(catPayload.data.pending).toBe(true);

    const mouseSubmit = await action(mouse.headers, gameId, {
      actionId: crypto.randomUUID(),
      type: "mouse-move",
      payload: { dir: "right", fake: false, trace: "right" },
    });
    expect(mouseSubmit.status).toBe(200);
    const mousePayload = (await mouseSubmit.json()) as {
      data: { pending: boolean; revision: number };
    };
    expect(mousePayload.data.pending).toBe(false);
    expect(mousePayload.data.revision).toBe(1);
  });
});
