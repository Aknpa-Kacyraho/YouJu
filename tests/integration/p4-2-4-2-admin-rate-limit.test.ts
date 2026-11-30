import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createOTP } from "@better-auth/utils/otp";
import { base32 } from "@better-auth/utils/base32";
import { auth } from "@/platform/auth/auth";
import { prisma } from "@/platform/db/client";
import { resetDatabase } from "../helpers/db";
import { grantAdminWithTotp } from "../helpers/admin";
import { POST as createInviteRoute } from "@/app/api/admin/invites/route";
import { POST as revokeAllSessionsRoute } from "@/app/api/admin/security/revoke-all-sessions/route";
import { POST as enableTwoFactorRoute } from "@/app/api/auth/two-factor/enable/route";
import { POST as verifyTotpRoute } from "@/app/api/auth/two-factor/verify-totp/route";

const PASSWORD = "CorrectHorseBattery9!";
let ipCounter = 0;

beforeEach(async () => {
  await resetDatabase();
});

afterAll(async () => {
  await prisma.$disconnect();
});

function nextIp(): string {
  ipCounter += 1;
  return `198.51.100.${(ipCounter % 240) + 1}`;
}

function cookieHeaders(response: Response): Headers {
  const cookies = response.headers.getSetCookie();
  return new Headers({
    cookie: cookies
      .map((cookie) => cookie.split(";")[0])
      .filter(Boolean)
      .join("; "),
  });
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
  headers.set("x-forwarded-for", nextIp());
  if (options.body !== undefined) {
    headers.set("content-type", "application/json");
  }
  return new Request(`http://localhost:3000${path}`, {
    method: options.method ?? "GET",
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
}

async function signUpAdminUnbound() {
  const email = `p4-2-4-2-admin-${crypto.randomUUID()}@example.test`;
  const response = await auth.api.signUpEmail({
    body: { email, password: PASSWORD, name: "限流管理员" },
    asResponse: true,
  });
  const headers = cookieHeaders(response);
  const session = await auth.api.getSession({ headers });
  const userId = session?.user?.id as string;
  await prisma.user.update({
    where: { id: userId },
    data: { role: "ADMIN" },
  });
  return { email, userId, headers };
}

async function signUpAdminWithTotp() {
  const admin = await signUpAdminUnbound();
  await grantAdminWithTotp(admin.userId);
  return admin;
}

async function bindTotp(admin: { email: string; headers: Headers }) {
  const enabled = await enableTwoFactorRoute(
    request("/api/auth/two-factor/enable", {
      method: "POST",
      headers: admin.headers,
      body: { password: PASSWORD },
    }),
  );
  expect(enabled.status).toBe(200);
  const payload = (await enabled.json()) as {
    totpURI?: string;
    backupCodes?: string[];
  };
  expect(payload.totpURI).toBeTruthy();

  const verified = await verifyTotpRoute(
    request("/api/auth/two-factor/verify-totp", {
      method: "POST",
      headers: admin.headers,
      body: { code: await totpCode(payload.totpURI!) },
    }),
  );
  expect(verified.status).toBe(200);
  return {
    headers: cookieHeaders(verified),
    totpURI: payload.totpURI!,
  };
}

async function totpCode(uri: string): Promise<string> {
  const secret = new URL(uri).searchParams.get("secret");
  if (!secret) throw new Error("missing TOTP secret");
  return createOTP(base32.decode(secret), { period: 30, digits: 6 }).totp();
}

async function createInvite(headers: Headers) {
  return createInviteRoute(
    request("/api/admin/invites", {
      method: "POST",
      headers,
      body: { maxUses: 1 },
    }),
  );
}

async function revokeAllSessions(headers: Headers) {
  return revokeAllSessionsRoute(
    request("/api/admin/security/revoke-all-sessions", {
      method: "POST",
      headers,
      body: { confirm: true },
    }),
  );
}

describe("P4-2.4.2 管理端点限流", () => {
  it("rate-limits invite creation with a consistent 429 response", async () => {
    const admin = await signUpAdminWithTotp();

    for (let index = 0; index < 10; index += 1) {
      const response = await createInvite(admin.headers);
      expect(response.status).toBe(200);
      await response.body?.cancel();
    }

    const limited = await createInvite(admin.headers);
    expect(limited.status).toBe(429);
    expect(Number(limited.headers.get("Retry-After"))).toBeGreaterThan(0);
    expect(await limited.json()).toMatchObject({
      ok: false,
      error: { code: "RATE_LIMITED" },
    });
  });

  it("does not share invite limits between administrators", async () => {
    const adminA = await signUpAdminWithTotp();
    const adminB = await signUpAdminWithTotp();

    for (let index = 0; index < 10; index += 1) {
      const response = await createInvite(adminA.headers);
      expect(response.status).toBe(200);
      await response.body?.cancel();
    }
    expect((await createInvite(adminA.headers)).status).toBe(429);

    const other = await createInvite(adminB.headers);
    expect(other.status).toBe(200);
    await other.body?.cancel();
  });

  it("returns 401 before rate limiting for unauthenticated requests", async () => {
    const response = await createInviteRoute(
      request("/api/admin/invites", {
        method: "POST",
        headers: new Headers(),
        body: { maxUses: 1 },
      }),
    );

    expect(response.status).toBe(401);
    expect(await response.json()).toMatchObject({
      ok: false,
      error: { code: "UNAUTHENTICATED" },
    });
  });

  it("returns a complete invite summary after creation", async () => {
    const admin = await signUpAdminWithTotp();
    const response = await createInvite(admin.headers);
    expect(response.status).toBe(200);
    const payload = (await response.json()) as {
      ok: boolean;
      data?: {
        invite: {
          code: string;
          maxUses: number;
          remaining: number;
          redemptions: unknown[];
        };
      };
    };
    expect(payload.ok).toBe(true);
    expect(payload.data?.invite.code).toHaveLength(12);
    expect(payload.data?.invite).toMatchObject({
      maxUses: 1,
      remaining: 1,
      redemptions: [],
    });
  });

  it("rate-limits full session revocation after the first request", async () => {
    const admin = await signUpAdminUnbound();
    const bound = await bindTotp(admin);

    const first = await revokeAllSessions(bound.headers);
    expect(first.status).toBe(200);
    await first.body?.cancel();
    expect(await prisma.session.count()).toBe(0);

    // 全量撤销会删除当前 Session；重新完成一次密码 + TOTP 登录。
    const signIn = await auth.api.signInEmail({
      body: { email: admin.email, password: PASSWORD },
      asResponse: true,
    });
    const signInPayload = (await signIn.clone().json()) as {
      twoFactorRedirect?: boolean;
    };
    expect(signInPayload.twoFactorRedirect).toBe(true);
    const twoFactorHeaders = cookieHeaders(signIn);

    const reauthenticated = await verifyTotpRoute(
      request("/api/auth/two-factor/verify-totp", {
        method: "POST",
        headers: twoFactorHeaders,
        body: { code: await totpCode(bound.totpURI) },
      }),
    );
    expect(reauthenticated.status).toBe(200);

    const second = await revokeAllSessions(cookieHeaders(reauthenticated));
    expect(second.status).toBe(429);
    expect(Number(second.headers.get("Retry-After"))).toBeGreaterThan(0);
    expect(await second.json()).toMatchObject({
      ok: false,
      error: { code: "RATE_LIMITED" },
    });
  });
});
