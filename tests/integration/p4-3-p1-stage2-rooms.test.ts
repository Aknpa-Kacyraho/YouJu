import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { auth } from "@/platform/auth/auth";
import { prisma } from "@/platform/db/client";
import { POST as createRoomPost } from "@/app/api/rooms/route";
import { POST as joinRoomPost } from "@/app/api/rooms/[code]/join/route";
import { POST as leaveRoomPost } from "@/app/api/rooms/[code]/leave/route";
import { POST as closeRoomPost } from "@/app/api/rooms/[code]/close/route";
import { POST as startGamePost } from "@/app/api/rooms/[code]/start/route";
import { POST as postMessagePost } from "@/app/api/rooms/[code]/messages/route";
import { resetDatabase } from "../helpers/db";

beforeEach(async () => {
  await resetDatabase();
});

afterEach(() => {
  vi.restoreAllMocks();
});

afterAll(async () => {
  await prisma.$disconnect();
});

const REQUEST_ID = "req-rooms-batch-1";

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
  headers: Headers = new Headers(),
  body?: unknown,
): Request {
  const next = new Headers(headers);
  next.set("origin", "http://localhost:3000");
  next.set("x-request-id", REQUEST_ID);
  if (body !== undefined) next.set("content-type", "application/json");
  return new Request(`http://localhost:3000${path}`, {
    method: "POST",
    headers: next,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

function params(code: string) {
  return { params: Promise.resolve({ code }) };
}

async function createRoom(headers: Headers, name: string) {
  const response = await createRoomPost(
    request("/api/rooms", headers, { name, maxPlayers: 2 }),
  );
  expect(response.status).toBe(200);
  const payload = (await response.json()) as {
    data: { room: { code: string } };
  };
  return payload.data.room.code;
}

function loggedLines(spy: {
  mock: { calls: unknown[][] };
}): Array<Record<string, unknown>> {
  return spy.mock.calls
    .map((call) => String(call[0]))
    .map((line) => {
      try {
        return JSON.parse(line) as Record<string, unknown>;
      } catch {
        return null;
      }
    })
    .filter((line): line is Record<string, unknown> => Boolean(line));
}

describe("P4-3 P1 stage 2 rooms completion logs", () => {
  it("logs create/join/message/start/leave/close with requestId and no bodies", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const host = await signInGuest();
    const member = await signInGuest();
    const host2 = await signInGuest();
    const member2 = await signInGuest();

    const roomA = await createRoom(host.headers, "Rooms Batch Secret");
    const roomB = await createRoom(host2.headers, "Rooms Batch Close");

    const joined = await joinRoomPost(
      request(`/api/rooms/${roomA}/join`, member.headers),
      params(roomA),
    );
    expect(joined.status).toBe(200);

    const message = await postMessagePost(
      request(`/api/rooms/${roomA}/messages`, member.headers, {
        body: "hello rooms batch",
      }),
      params(roomA),
    );
    expect(message.status).toBe(200);

    const started = await startGamePost(
      request(`/api/rooms/${roomA}/start`, host.headers, {
        gameType: "engine-fixture",
        config: { roundsPerPlayer: 1 },
      }),
      params(roomA),
    );
    expect(started.status).toBe(200);

    const joinedB = await joinRoomPost(
      request(`/api/rooms/${roomB}/join`, member2.headers),
      params(roomB),
    );
    expect(joinedB.status).toBe(200);
    const left = await leaveRoomPost(
      request(`/api/rooms/${roomB}/leave`, member2.headers),
      params(roomB),
    );
    expect(left.status).toBe(200);
    const closed = await closeRoomPost(
      request(`/api/rooms/${roomB}/close`, host2.headers),
      params(roomB),
    );
    expect(closed.status).toBe(200);

    const summaries = [...loggedLines(log), ...loggedLines(error)].filter(
      (line) => line.event === "http_request",
    );
    const routes = summaries.map((line) => line.route);
    expect(routes.filter((route) => route === "/api/rooms")).toHaveLength(2);
    for (const route of [
      "/api/rooms",
      "/api/rooms/[code]/join",
      "/api/rooms/[code]/leave",
      "/api/rooms/[code]/close",
      "/api/rooms/[code]/start",
      "/api/rooms/[code]/messages",
    ]) {
      expect(routes).toContain(route);
    }
    expect(summaries.every((line) => line.requestId === REQUEST_ID)).toBe(true);
    expect(summaries.every((line) => line.durationMs !== undefined)).toBe(true);

    const text = JSON.stringify(summaries);
    expect(text).not.toContain("Rooms Batch Secret");
    expect(text).not.toContain("Rooms Batch Close");
    expect(text).not.toContain("hello rooms batch");
    expect(text).not.toContain("room=");
  });

  it("logs representative business failures as summaries only", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const host = await signInGuest();
    const outsider = await signInGuest();
    const room = await createRoom(host.headers, "Rooms Failure");

    const noAuth = await createRoomPost(
      request("/api/rooms", new Headers(), {
        name: "No Auth",
        maxPlayers: 2,
      }),
    );
    expect(noAuth.status).toBe(401);

    const missing = await joinRoomPost(
      request("/api/rooms/ZZZZZZZZ/join", outsider.headers),
      params("ZZZZZZZZ"),
    );
    expect(missing.status).toBe(404);

    const nonMemberMessage = await postMessagePost(
      request(`/api/rooms/${room}/messages`, outsider.headers, {
        body: "not a member",
      }),
      params(room),
    );
    expect(nonMemberMessage.status).toBe(403);

    const nonHostClose = await closeRoomPost(
      request(`/api/rooms/${room}/close`, outsider.headers),
      params(room),
    );
    expect(nonHostClose.status).toBe(403);

    await closeRoomPost(
      request(`/api/rooms/${room}/close`, host.headers),
      params(room),
    );
    const closedJoin = await joinRoomPost(
      request(`/api/rooms/${room}/join`, outsider.headers),
      params(room),
    );
    expect(closedJoin.status).toBe(409);

    const lines = [...loggedLines(log), ...loggedLines(error)];
    const summaries = lines.filter((line) => line.event === "http_request");
    expect(summaries.some((line) => line.status === 401)).toBe(true);
    expect(summaries.some((line) => line.status === 404)).toBe(true);
    expect(summaries.some((line) => line.status === 403)).toBe(true);
    expect(summaries.some((line) => line.status === 409)).toBe(true);
    expect(lines.some((line) => line.event === "unhandled_api_error")).toBe(false);
    expect(JSON.stringify(lines)).not.toContain("Rooms Failure");
  });
});
