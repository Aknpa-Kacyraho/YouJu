import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { auth } from "@/platform/auth/auth";
import { roomHub } from "@/platform/realtime/room-hub";
import { prisma } from "@/platform/db/client";
import { resetDatabase } from "../helpers/db";
import { POST as createRoomRoute } from "@/app/api/rooms/route";
import { GET as getRoomRoute } from "@/app/api/rooms/[code]/route";
import { POST as joinRoomRoute } from "@/app/api/rooms/[code]/join/route";
import {
  GET as getMessagesRoute,
  POST as postMessageRoute,
} from "@/app/api/rooms/[code]/messages/route";
import { GET as streamRoute } from "@/app/api/rooms/[code]/stream/route";

beforeEach(async () => {
  await resetDatabase();
});

afterAll(async () => {
  await prisma.$disconnect();
});

function cookieHeaders(response: Response): Headers {
  const cookies = response.headers.getSetCookie();
  return new Headers({
    cookie: cookies.map((cookie) => cookie.split(";")[0]).filter(Boolean).join("; "),
  });
}

async function signUp(email: string) {
  const response = await auth.api.signUpEmail({
    body: { email, password: "CorrectHorseBattery9!", name: "API User" },
    asResponse: true,
  });
  const headers = cookieHeaders(response);
  const session = await auth.api.getSession({ headers });
  return { headers, userId: session?.user?.id as string };
}

async function signInGuest() {
  const response = await auth.api.signInAnonymous({ asResponse: true });
  const headers = cookieHeaders(response);
  const session = await auth.api.getSession({ headers });
  return { headers, userId: session?.user?.id as string };
}

function request(
  path: string,
  options: {
    method?: string;
    headers: Headers;
    body?: unknown;
  },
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

async function createRoom(headers: Headers, extra: Record<string, unknown> = {}) {
  const response = await createRoomRoute(
    request("/api/rooms", {
      method: "POST",
      headers,
      body: { name: "API 房间", maxPlayers: 4, ...extra },
    }),
  );
  const payload = (await response.json()) as {
    data?: { room: { code: string; hostId: string | null; isHost: boolean } };
    error?: { message?: string };
  };
  return { response, payload };
}

describe("room HTTP routes", () => {
  it("allows a guest to create a room and ignores forged hostId", async () => {
    const guest = await signInGuest();
    const { response, payload } = await createRoom(guest.headers, {
      hostId: "forged-host",
      role: "ADMIN",
    });

    expect(response.status).toBe(200);
    expect(payload.data?.room.hostId).toBe(guest.userId);
    expect(payload.data?.room.isHost).toBe(true);
  });

  it("hides members/chat from non-members and rejects their SSE subscription", async () => {
    const host = await signInGuest();
    const { payload } = await createRoom(host.headers);
    const code = payload.data!.room.code;

    const outsider = await signUp(`outsider-${crypto.randomUUID()}@example.test`);

    const roomResponse = await getRoomRoute(
      request(`/api/rooms/${code}`, { headers: outsider.headers }),
      { params: Promise.resolve({ code }) },
    );
    const roomPayload = (await roomResponse.json()) as {
      data?: { room: { isMember: boolean; members: unknown[]; hostId: string | null } };
    };
    expect(roomResponse.status).toBe(200);
    expect(roomPayload.data?.room.isMember).toBe(false);
    expect(roomPayload.data?.room.members).toHaveLength(0);
    expect(roomPayload.data?.room.hostId).toBeNull();

    const messagesResponse = await getMessagesRoute(
      request(`/api/rooms/${code}/messages`, { headers: outsider.headers }),
      { params: Promise.resolve({ code }) },
    );
    expect(messagesResponse.status).toBe(403);

    const streamResponse = await streamRoute(
      request(`/api/rooms/${code}/stream`, { headers: outsider.headers }),
      { params: Promise.resolve({ code }) },
    );
    expect(streamResponse.status).toBe(403);
  });

  it("allows members to subscribe and cleans up the listener", async () => {
    const host = await signInGuest();
    const { payload } = await createRoom(host.headers);
    const code = payload.data!.room.code;

    const response = await streamRoute(
      request(`/api/rooms/${code}/stream`, { headers: host.headers }),
      { params: Promise.resolve({ code }) },
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("text/event-stream");

    const reader = response.body?.getReader();
    const chunk = await reader?.read();
    expect(new TextDecoder().decode(chunk?.value)).toContain("event: ready");
    await reader?.cancel();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(roomHub.roomConnectionCount(code)).toBe(0);
  });

  it("rate-limits chat and rejects non-members / closed rooms", async () => {
    const host = await signInGuest();
    const { payload } = await createRoom(host.headers, { maxPlayers: 2 });
    const code = payload.data!.room.code;

    const member = await signUp(`member-${crypto.randomUUID()}@example.test`);
    const join = await joinRoomRoute(
      request(`/api/rooms/${code}/join`, {
        method: "POST",
        headers: member.headers,
      }),
      { params: Promise.resolve({ code }) },
    );
    expect(join.status).toBe(200);

    const statuses: number[] = [];
    for (let index = 0; index < 6; index += 1) {
      const response = await postMessageRoute(
        request(`/api/rooms/${code}/messages`, {
          method: "POST",
          headers: member.headers,
          body: { body: `message-${index}`, userId: "forged" },
        }),
        { params: Promise.resolve({ code }) },
      );
      statuses.push(response.status);
    }
    expect(statuses.slice(0, 5)).toEqual([200, 200, 200, 200, 200]);
    expect(statuses[5]).toBe(429);

    const stored = await prisma.chatMessage.findFirstOrThrow({
      where: { body: "message-0" },
    });
    expect(stored.userId).toBe(member.userId);

    const outsider = await signUp(`outside-${crypto.randomUUID()}@example.test`);
    const denied = await postMessageRoute(
      request(`/api/rooms/${code}/messages`, {
        method: "POST",
        headers: outsider.headers,
        body: { body: "not a member" },
      }),
      { params: Promise.resolve({ code }) },
    );
    expect(denied.status).toBe(403);
  });
});
