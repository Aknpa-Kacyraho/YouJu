import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { auth } from "@/platform/auth/auth";
import { prisma } from "@/platform/db/client";
import { resetDatabase } from "../helpers/db";
import { POST as createRoomRoute } from "@/app/api/rooms/route";
import { POST as joinRoomRoute } from "@/app/api/rooms/[code]/join/route";
import { POST as startGameRoute } from "@/app/api/rooms/[code]/start/route";

beforeEach(async () => {
  await resetDatabase();
});

afterEach(() => {
  vi.unstubAllEnvs();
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

describe("archived game start guard", () => {
  it("returns 410 when a host tries to start an archived game", async () => {
    const host = await signInGuest();
    const guest = await signInGuest();

    const roomResponse = await createRoomRoute(
      request("/api/rooms", {
        method: "POST",
        headers: host.headers,
        body: { name: "归档拦截测试", maxPlayers: 2 },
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

    vi.stubEnv("NODE_ENV", "production");
    const startResponse = await startGameRoute(
      request(`/api/rooms/${code}/start`, {
        method: "POST",
        headers: host.headers,
        body: { gameType: "sync", config: {} },
      }),
      { params: Promise.resolve({ code }) },
    );

    expect(startResponse.status).toBe(410);
    const payload = (await startResponse.json()) as {
      ok: boolean;
      error?: { code?: string };
    };
    expect(payload.ok).toBe(false);
    expect(payload.error?.code).toBe("GAME_ARCHIVED");
  });

  it("still starts an active game", async () => {
    const host = await signInGuest();
    const guest = await signInGuest();

    const roomResponse = await createRoomRoute(
      request("/api/rooms", {
        method: "POST",
        headers: host.headers,
        body: { name: "活跃游戏测试", maxPlayers: 2 },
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

    vi.stubEnv("NODE_ENV", "production");
    const startResponse = await startGameRoute(
      request(`/api/rooms/${code}/start`, {
        method: "POST",
        headers: host.headers,
        body: { gameType: "artillery", config: {} },
      }),
      { params: Promise.resolve({ code }) },
    );

    expect(startResponse.status).toBe(200);
  });
});
