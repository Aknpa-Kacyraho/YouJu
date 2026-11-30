import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { auth } from "@/platform/auth/auth";
import { prisma } from "@/platform/db/client";
import { resetDatabase } from "../helpers/db";
import {
  createRoom as createRoomService,
  joinRoom as joinRoomService,
} from "@/platform/rooms/service";
import { POST as closeRoomRoute } from "@/app/api/rooms/[code]/close/route";
import { POST as leaveRoomRoute } from "@/app/api/rooms/[code]/leave/route";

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

function request(path: string, headers: Headers): Request {
  const next = new Headers(headers);
  next.set("origin", "http://localhost:3000");
  return new Request(`http://localhost:3000${path}`, {
    method: "POST",
    headers: next,
  });
}

async function closeRoom(headers: Headers, code: string) {
  return closeRoomRoute(request(`/api/rooms/${code}/close`, headers), {
    params: Promise.resolve({ code }),
  });
}

async function leaveRoom(headers: Headers, code: string) {
  return leaveRoomRoute(request(`/api/rooms/${code}/leave`, headers), {
    params: Promise.resolve({ code }),
  });
}

describe("P4-2.6 玩家 mutation 小限流", () => {
  it("rate-limits room close per host", async () => {
    const host = await signInGuest();
    const room = await createRoomService(host.userId, {
      name: "关闭限流房",
      maxPlayers: 2,
    });

    for (let index = 0; index < 10; index += 1) {
      const response = await closeRoom(host.headers, room.code);
      expect(response.status).toBe(200);
      await response.body?.cancel();
    }

    const limited = await closeRoom(host.headers, room.code);
    expect(limited.status).toBe(429);
    expect(Number(limited.headers.get("Retry-After"))).toBeGreaterThan(0);
  });

  it("rate-limits room leave per member", async () => {
    const host = await signInGuest();
    const member = await signInGuest();
    const room = await createRoomService(host.userId, {
      name: "离开限流房",
      maxPlayers: 2,
    });
    await joinRoomService(room.code, member.userId);

    for (let index = 0; index < 20; index += 1) {
      const response = await leaveRoom(member.headers, room.code);
      await response.body?.cancel();
    }

    const limited = await leaveRoom(member.headers, room.code);
    expect(limited.status).toBe(429);
    expect(Number(limited.headers.get("Retry-After"))).toBeGreaterThan(0);
  });
});
