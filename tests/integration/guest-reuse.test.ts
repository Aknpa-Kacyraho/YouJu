import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as guestRoute } from "@/app/api/auth/guest/route";
import { auth } from "@/platform/auth/auth";
import { prisma } from "@/platform/db/client";
import { createRoom, joinRoom } from "@/platform/rooms/service";
import { createTestUser, resetDatabase } from "../helpers/db";

const appOrigin = new URL(
  process.env["APP_URL"] ?? "http://localhost:3000",
).origin;

let ipSeed = 0;

function nextIp(): string {
  ipSeed += 1;
  return `10.9.${Math.floor(ipSeed / 256) % 256}.${ipSeed % 256}`;
}

function guestRequest(
  name: string,
  options: { cookie?: string } = {},
): Request {
  const headers: Record<string, string> = {
    "content-type": "application/json",
    origin: appOrigin,
    "x-forwarded-for": nextIp(),
  };
  if (options.cookie) headers.cookie = options.cookie;
  return new Request(`${appOrigin}/api/auth/guest`, {
    method: "POST",
    headers,
    body: JSON.stringify({ name }),
  });
}

interface GuestPayload {
  ok: boolean;
  data: {
    user: { id?: string; name?: string; isAnonymous?: boolean };
    nameUpdated: boolean;
    reused?: boolean;
  };
}

beforeEach(async () => {
  vi.stubEnv("TRUST_PROXY", "true");
  await resetDatabase();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe("guest identity reuse", () => {
  it("reuses the existing anonymous session instead of creating another user", async () => {
    const first = await guestRoute(guestRequest("游客甲"));
    expect(first.status).toBe(200);
    const firstPayload = (await first.json()) as GuestPayload;
    const firstUserId = firstPayload.data.user.id;
    expect(firstUserId).toBeTruthy();
    const cookie = first.headers
      .getSetCookie()[0]
      ?.split(";")[0];
    expect(cookie).toBeTruthy();

    const second = await guestRoute(
      guestRequest("游客甲改", { cookie: cookie! }),
    );
    expect(second.status).toBe(200);
    const secondPayload = (await second.json()) as GuestPayload;
    expect(secondPayload.data.reused).toBe(true);
    expect(secondPayload.data.user.id).toBe(firstUserId);
    expect(secondPayload.data.user.name).toBe("游客甲改");

    const users = await prisma.user.findMany({
      where: { isAnonymous: true },
      select: { id: true, name: true },
    });
    expect(users).toHaveLength(1);
    expect(users[0]?.id).toBe(firstUserId);
    expect(users[0]?.name).toBe("游客甲改");
  });

  it("keeps a new guest session for 24 hours, not 30 days", async () => {
    const response = await guestRoute(guestRequest("临时游客"));
    const payload = (await response.json()) as GuestPayload;
    const userId = payload.data.user.id!;
    const sessionCookie = response.headers
      .getSetCookie()
      .find((cookie) => cookie.startsWith("better-auth.session_token="));

    expect(sessionCookie).toBeTruthy();
    expect(sessionCookie).toMatch(/Max-Age=86400/i);

    const session = await prisma.session.findFirstOrThrow({
      where: { userId },
    });
    const hours =
      (session.expiresAt.getTime() - Date.now()) / (60 * 60_000);
    expect(hours).toBeGreaterThan(23.9);
    expect(hours).toBeLessThan(24.1);
  });

  it("still prevents one guest session from taking two seats", async () => {
    const first = await guestRoute(guestRequest("游客乙"));
    const firstPayload = (await first.json()) as GuestPayload;
    const userId = firstPayload.data.user.id!;
    const host = await createTestUser({
      email: `guest-reuse-host-${crypto.randomUUID()}@example.test`,
    });
    const room = await createRoom(host.id, {
      name: "游客复用测试",
      maxPlayers: 4,
    });

    const joined = await joinRoom(room.code, userId);
    const joinedAgain = await joinRoom(room.code, userId);

    expect(joined.joined).toBe(true);
    expect(joinedAgain.joined).toBe(false);
    expect(joinedAgain.room.memberCount).toBe(2);
    expect(
      await prisma.roomMember.count({ where: { roomId: room.id } }),
    ).toBe(2);
  });

  it("reuses the same session under concurrent guest requests", async () => {
    const first = await guestRoute(guestRequest("并发游客"));
    const cookie = first.headers.getSetCookie()[0]?.split(";")[0];
    expect(cookie).toBeTruthy();
    const before = await prisma.user.count();

    const responses = await Promise.all([
      guestRoute(guestRequest("并发游客甲", { cookie: cookie! })),
      guestRoute(guestRequest("并发游客乙", { cookie: cookie! })),
    ]);
    expect(responses.map((response) => response.status)).toEqual([200, 200]);

    const payloads = (await Promise.all(
      responses.map((response) => response.json()),
    )) as GuestPayload[];
    expect(new Set(payloads.map((payload) => payload.data.user.id)).size).toBe(
      1,
    );
    expect(await prisma.user.count()).toBe(before);
  });

  it("does not reuse a registered account as a guest", async () => {
    const signUp = await auth.api.signUpEmail({
      body: {
        email: `registered-login-${crypto.randomUUID()}@example.test`,
        password: "CorrectHorseBattery9!",
        name: "注册玩家",
      },
      asResponse: true,
    });
    const cookie = signUp.headers
      .getSetCookie()[0]
      ?.split(";")[0];
    expect(cookie).toBeTruthy();

    const registeredSession = await auth.api.getSession({
      headers: new Headers({ cookie: cookie! }),
    });
    expect(registeredSession?.user.id).toBeTruthy();

    const response = await guestRoute(
      guestRequest("新游客", { cookie: cookie! }),
    );
    expect(response.status).toBe(200);
    const payload = (await response.json()) as GuestPayload;
    expect(payload.data.user.id).not.toBe(registeredSession?.user.id);
    expect(payload.data.reused).toBeFalsy();
  });
});
