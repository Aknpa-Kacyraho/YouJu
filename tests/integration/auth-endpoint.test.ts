import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { POST as authHandler } from "@/app/api/auth/[...all]/route";
import { POST as registerRoute } from "@/app/api/auth/register/route";
import { createInvite } from "@/platform/invites/service";
import { prisma } from "@/platform/db/client";
import { createTestUser, resetDatabase } from "../helpers/db";

beforeEach(async () => {
  await resetDatabase();
});

afterAll(async () => {
  await prisma.$disconnect();
});

function directSignUpRequest(email: string): Request {
  return new Request("http://localhost:3000/api/auth/sign-up/email", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin: "http://localhost:3000",
    },
    body: JSON.stringify({
      email,
      password: "CorrectHorseBattery9!",
      name: "直接注册",
    }),
  });
}

function registerRequest(
  body: Record<string, unknown>,
  origin = "http://localhost:3000",
  cookies: string | null = null,
): Request {
  const headers: Record<string, string> = {
    "content-type": "application/json",
    origin,
  };
  if (cookies) headers.cookie = cookies;
  return new Request("http://localhost:3000/api/auth/register", {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
}

function cookieHeader(response: Response): string {
  return response.headers
    .getSetCookie()
    .map((cookie) => cookie.split(";")[0])
    .filter(Boolean)
    .join("; ");
}

async function seedAdminAndInvite() {
  const admin = await createTestUser({
    email: `p1-auth-admin-${crypto.randomUUID()}@example.test`,
    role: "ADMIN",
  });
  const invite = await createInvite(admin.id, { maxUses: 1 });
  return { admin, invite };
}

describe("P1-AUTH direct Better Auth sign-up", () => {
  it("is blocked when the platform requires invite-only registration", async () => {
    const email = `direct-signup-${crypto.randomUUID()}@example.test`;
    const response = await authHandler(directSignUpRequest(email));

    expect(response.status).toBe(404);
    expect(
      await prisma.user.count({ where: { email } }),
    ).toBe(0);
  });

  it("still allows the invite-gated wrapper and normal login", async () => {
    const { invite } = await seedAdminAndInvite();
    const email = `invite-signup-${crypto.randomUUID()}@example.test`;
    const password = "CorrectHorseBattery9!";

    const registration = await registerRoute(
      registerRequest({
        inviteCode: invite.code,
        email,
        password,
        name: "邀请码用户",
      }),
    );
    expect(registration.status).toBe(200);
    expect(await prisma.user.count({ where: { email } })).toBe(1);
    expect(
      (await prisma.inviteCode.findUniqueOrThrow({ where: { id: invite.id } }))
        .usedCount,
    ).toBe(1);
    expect(
      await prisma.inviteRedemption.count({
        where: { inviteId: invite.id, status: "CONSUMED" },
      }),
    ).toBe(1);
    await registration.body?.cancel();

    const login = await authHandler(
      new Request("http://localhost:3000/api/auth/sign-in/email", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "http://localhost:3000",
        },
        body: JSON.stringify({ email, password }),
      }),
    );
    expect(login.status).toBe(200);
    const cookies = login.headers.getSetCookie();
    expect(cookies.length).toBeGreaterThan(0);
    expect(
      cookies.some((cookie) => /Max-Age=2592000/i.test(cookie)),
    ).toBe(true);
    const headers = new Headers({
      cookie: cookies
        .map((cookie) => cookie.split(";")[0])
        .filter(Boolean)
        .join("; "),
    });
    const session = await prisma.session.findFirst({ where: { user: { email } } });
    expect(session).not.toBeNull();
    expect(headers.get("cookie")).toBeTruthy();
  });

  it("still upgrades an anonymous guest through the invite wrapper", async () => {
    const { invite } = await seedAdminAndInvite();
    const anonymous = await authHandler(
      new Request("http://localhost:3000/api/auth/sign-in/anonymous", {
        method: "POST",
        headers: { origin: "http://localhost:3000" },
      }),
    );
    expect(anonymous.status).toBe(200);
    const cookies = cookieHeader(anonymous);
    expect(cookies).toBeTruthy();

    const email = `guest-upgrade-${crypto.randomUUID()}@example.test`;
    const registration = await registerRoute(
      registerRequest(
        {
          inviteCode: invite.code,
          email,
          password: "CorrectHorseBattery9!",
          name: "升级游客",
        },
        "http://localhost:3000",
        cookies,
      ),
    );
    expect(registration.status).toBe(200);
    expect(await prisma.user.count({ where: { email } })).toBe(1);
    expect(await prisma.guestLink.count()).toBe(1);
  });

  it("rejects invalid invites and wrong origins without creating users", async () => {
    const email = `invalid-invite-${crypto.randomUUID()}@example.test`;
    const invalid = await registerRoute(
      registerRequest(
        {
          inviteCode: "INVALIDCODE1",
          email,
          password: "CorrectHorseBattery9!",
          name: "无效邀请",
        },
        "http://evil.example.test",
      ),
    );
    expect(invalid.status).toBeGreaterThanOrEqual(400);
    expect(await prisma.user.count({ where: { email } })).toBe(0);

    const validOriginButBadInvite = await registerRoute(
      registerRequest({
        inviteCode: "INVALIDCODE1",
        email,
        password: "CorrectHorseBattery9!",
        name: "无效邀请",
      }),
    );
    expect(validOriginButBadInvite.status).toBeGreaterThanOrEqual(400);
    expect(await prisma.user.count({ where: { email } })).toBe(0);
  });

  it("keeps registration rate limiting in front of invite validation", async () => {
    const email = `rate-limit-${crypto.randomUUID()}@example.test`;
    const statuses: number[] = [];
    for (let index = 0; index < 6; index += 1) {
      const response = await registerRoute(
        registerRequest({
          inviteCode: "INVALIDCODE1",
          email,
          password: "CorrectHorseBattery9!",
          name: "限流测试",
        }),
      );
      statuses.push(response.status);
    }

    expect(statuses.slice(0, 5).every((status) => status !== 429)).toBe(true);
    expect(statuses[5]).toBe(429);
    expect(await prisma.user.count({ where: { email } })).toBe(0);
  });
});
