import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { auth } from "@/platform/auth/auth";
import {
  requireAdmin,
  requireRegistered,
  requireUser,
} from "@/platform/auth/guards";
import { prisma } from "@/platform/db/client";
import { POST as logoutAll } from "@/app/api/auth/logout-all/route";
import { POST as setUserStatus } from "@/app/api/admin/users/[id]/status/route";
import { createTestUser, resetDatabase } from "../helpers/db";
import { grantAdminWithTotp } from "../helpers/admin";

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

async function signUp(email: string, password: string) {
  const response = await auth.api.signUpEmail({
    body: { email, password, name: "Auth Test" },
    asResponse: true,
  });
  return { response, headers: cookieHeaders(response) };
}

describe("Better Auth integration", () => {
  it("persists a 30-day session and default role/status", async () => {
    const email = `auth-${crypto.randomUUID()}@example.test`;
    const password = "CorrectHorseBattery9!";
    const { response } = await signUp(email, password);

    expect(response.status).toBe(200);

    const user = await prisma.user.findUniqueOrThrow({ where: { email } });
    expect(user.role).toBe("PLAYER");
    expect(user.status).toBe("ACTIVE");
    expect(user.isAnonymous).toBe(false);
    expect(user.twoFactorEnabled).toBe(false);

    const account = await prisma.account.findFirstOrThrow({
      where: { userId: user.id, providerId: "credential" },
    });
    expect(account.password).toBeTruthy();
    expect(account.password).not.toBe(password);

    const session = await prisma.session.findFirstOrThrow({
      where: { userId: user.id },
    });
    const days = (session.expiresAt.getTime() - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(29.9);
    expect(days).toBeLessThan(30.1);
  });

  it("enforces user, registered, and admin guards from server-side data", async () => {
    const email = `guard-${crypto.randomUUID()}@example.test`;
    const password = "CorrectHorseBattery9!";
    const { headers } = await signUp(email, password);

    const current = await requireUser(headers);
    expect(current.user.email).toBe(email);
    await expect(requireAdmin(headers)).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await requireRegistered(headers);

    await prisma.user.update({
      where: { id: current.user.id },
      data: { role: "ADMIN" },
    });
    await expect(requireAdmin(headers)).rejects.toMatchObject({
      code: "TOTP_SETUP_REQUIRED",
    });

    await grantAdminWithTotp(current.user.id);
    await requireAdmin(headers);

    await prisma.user.update({
      where: { id: current.user.id },
      data: { status: "SUSPENDED" },
    });
    await expect(requireUser(headers)).rejects.toMatchObject({
      code: "UNAUTHENTICATED",
    });
  });

  it("rejects guests from registered-only guards", async () => {
    const response = await auth.api.signInAnonymous({ asResponse: true });
    const headers = cookieHeaders(response);

    const current = await requireUser(headers);
    expect(current.user.isAnonymous).toBe(true);
    await expect(requireRegistered(headers)).rejects.toMatchObject({
      code: "REGISTERED_ONLY",
    });
  });

  it("requires a session for protected access", async () => {
    await expect(requireUser(new Headers())).rejects.toMatchObject({
      code: "UNAUTHENTICATED",
    });
  });

  it("revokes all sessions through the logout-all route", async () => {
    const email = `logout-${crypto.randomUUID()}@example.test`;
    const password = "CorrectHorseBattery9!";
    const { headers } = await signUp(email, password);

    const response = await logoutAll(
      new Request("http://localhost:3000/api/auth/logout-all", {
        method: "POST",
        headers: new Headers({
          ...Object.fromEntries(headers.entries()),
          origin: "http://localhost:3000",
        }),
      }),
    );

    expect(response.status).toBe(200);
    const user = await prisma.user.findUniqueOrThrow({ where: { email } });
    expect(await prisma.session.count({ where: { userId: user.id } })).toBe(0);
  });

  it("does not allow a client to promote itself via user update", async () => {
    const email = `inject-${crypto.randomUUID()}@example.test`;
    const password = "CorrectHorseBattery9!";
    const { response, headers } = await signUp(email, password);
    const user = await prisma.user.findUniqueOrThrow({ where: { email } });

    const update = await auth.handler(
      new Request("http://localhost:3000/api/auth/update-user", {
        method: "POST",
        headers: new Headers({
          ...Object.fromEntries(headers.entries()),
          "content-type": "application/json",
          origin: "http://localhost:3000",
        }),
        body: JSON.stringify({ role: "ADMIN", status: "SUSPENDED" }),
      }),
    );

    const after = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(update.status).toBe(400);
    expect(after.role).toBe("PLAYER");
    expect(after.status).toBe("ACTIVE");
    expect(response.status).toBe(200);
  });

  it("does not allow ordinary users to change account status", async () => {
    const email = `status-${crypto.randomUUID()}@example.test`;
    const password = "CorrectHorseBattery9!";
    const { headers } = await signUp(email, password);
    const current = await prisma.user.findUniqueOrThrow({ where: { email } });
    const target = await createTestUser({
      email: `target-${crypto.randomUUID()}@example.test`,
    });

    const denied = await setUserStatus(
      new Request(`http://localhost:3000/api/admin/users/${target.id}/status`, {
        method: "POST",
        headers: new Headers({
          ...Object.fromEntries(headers.entries()),
          "content-type": "application/json",
          origin: "http://localhost:3000",
        }),
        body: JSON.stringify({ status: "SUSPENDED" }),
      }),
      { params: Promise.resolve({ id: target.id }) },
    );

    expect(denied.status).toBe(403);
    expect(
      (await prisma.user.findUniqueOrThrow({ where: { id: target.id } })).status,
    ).toBe("ACTIVE");

    await grantAdminWithTotp(current.id);

    const allowed = await setUserStatus(
      new Request(`http://localhost:3000/api/admin/users/${target.id}/status`, {
        method: "POST",
        headers: new Headers({
          ...Object.fromEntries(headers.entries()),
          "content-type": "application/json",
          origin: "http://localhost:3000",
        }),
        body: JSON.stringify({ status: "SUSPENDED" }),
      }),
      { params: Promise.resolve({ id: target.id }) },
    );

    expect(allowed.status).toBe(200);
    expect(
      (await prisma.user.findUniqueOrThrow({ where: { id: target.id } })).status,
    ).toBe("SUSPENDED");
  });

  it("keeps role/status change permission out of ordinary users", async () => {
    const user = await createTestUser({
      email: `ordinary-${crypto.randomUUID()}@example.test`,
    });
    expect(user.role).toBe("PLAYER");
    // 真正的写入口在 admin routes，由 requireAdmin 保护；此处验证数据默认值。
    await expect(
      requireAdmin(new Headers()),
    ).rejects.toMatchObject({ code: "UNAUTHENTICATED" });
  });
});
