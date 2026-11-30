import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { auth } from "@/platform/auth/auth";
import { prisma } from "@/platform/db/client";
import { GET as adminUsersGet } from "@/app/api/admin/users/route";
import { createTestUser, resetDatabase } from "../helpers/db";
import { grantAdminWithTotp } from "../helpers/admin";

beforeEach(async () => {
  await resetDatabase();
});

afterAll(async () => {
  await prisma.$disconnect();
});

function cookieHeaders(response: Response): Headers {
  return new Headers({
    cookie: response.headers
      .getSetCookie()
      .map((cookie) => cookie.split(";")[0])
      .filter(Boolean)
      .join("; "),
  });
}

async function signInGuest(name: string) {
  const response = await auth.api.signInAnonymous({ asResponse: true });
  const headers = cookieHeaders(response);
  const session = await auth.api.getSession({ headers });
  const userId = session?.user?.id as string;
  await prisma.user.update({ where: { id: userId }, data: { name } });
  return { headers, userId };
}

async function listUsers(headers: Headers, query = "") {
  const response = await adminUsersGet(
    new Request(`http://localhost:3000/api/admin/users${query}`, { headers }),
  );
  return {
    status: response.status,
    payload: (await response.json()) as {
      ok: boolean;
      data?: {
        users: Array<{
          id: string;
          email: string;
          name: string;
          role: string;
          status: string;
          isAnonymous: boolean;
          twoFactorEnabled: boolean;
          createdAt: string;
          sessionCount: number;
        }>;
        nextCursor: string | null;
      };
      error?: { code?: string };
    },
  };
}

describe("admin users list", () => {
  it("requires a TOTP-verified administrator", async () => {
    expect((await listUsers(new Headers())).status).toBe(401);

    const player = await signInGuest("普通用户");
    expect((await listUsers(player.headers)).status).toBe(403);

    const unbound = await signInGuest("未验证管理员");
    await prisma.user.update({
      where: { id: unbound.userId },
      data: { role: "ADMIN" },
    });
    expect((await listUsers(unbound.headers)).status).toBe(403);
  });

  it("lists users with safe fields, search, and filters", async () => {
    const admin = await signInGuest("列表管理员");
    await grantAdminWithTotp(admin.userId);

    const alice = await createTestUser({
      email: "alice-search@example.test",
      name: "Alice Search",
    });
    const bob = await createTestUser({
      email: "bob@example.test",
      name: "Bob Suspended",
      status: "SUSPENDED",
    });
    const adminTwo = await createTestUser({
      email: "admin-two@example.test",
      name: "Admin Two",
      role: "ADMIN",
    });
    await prisma.session.create({
      data: {
        id: crypto.randomUUID(),
        token: crypto.randomUUID(),
        userId: alice.id,
        expiresAt: new Date(Date.now() + 60_000),
      },
    });

    const all = await listUsers(admin.headers);
    expect(all.status).toBe(200);
    const items = all.payload.data?.users ?? [];
    expect(items.some((item) => item.id === alice.id)).toBe(true);
    expect(items.some((item) => item.id === bob.id)).toBe(true);
    expect(items.some((item) => item.id === adminTwo.id)).toBe(true);
    const aliceItem = items.find((item) => item.id === alice.id);
    expect(aliceItem?.sessionCount).toBe(1);
    expect(Object.keys(aliceItem ?? {}).sort()).toEqual(
      [
        "createdAt",
        "email",
        "id",
        "isAnonymous",
        "name",
        "role",
        "sessionCount",
        "status",
        "twoFactorEnabled",
      ].sort(),
    );
    expect(JSON.stringify(all.payload)).not.toContain("token");
    expect(JSON.stringify(all.payload)).not.toContain("password");

    const byEmail = await listUsers(
      admin.headers,
      "?q=alice-search@example.test",
    );
    expect(byEmail.payload.data?.users.map((item) => item.id)).toEqual([
      alice.id,
    ]);

    const byName = await listUsers(admin.headers, "?q=Bob%20Suspended");
    expect(byName.payload.data?.users.map((item) => item.id)).toEqual([bob.id]);

    const admins = await listUsers(admin.headers, "?role=ADMIN&limit=100");
    expect(
      admins.payload.data?.users.every((item) => item.role === "ADMIN"),
    ).toBe(true);

    const suspended = await listUsers(admin.headers, "?status=SUSPENDED");
    expect(suspended.payload.data?.users.map((item) => item.id)).toEqual([
      bob.id,
    ]);
  });

  it("paginates identical timestamps without duplicates or gaps", async () => {
    const admin = await signInGuest("分页用户管理员");
    await grantAdminWithTotp(admin.userId);

    const base = new Date("2026-11-28T12:00:00.000Z");
    const created: string[] = [];
    for (let index = 0; index < 5; index += 1) {
      const user = await prisma.user.create({
        data: {
          id: crypto.randomUUID(),
          email: `paged-${index}@example.test`,
          name: `分页用户 ${index}`,
          createdAt: base,
        },
      });
      created.push(user.id);
    }

    const seen: string[] = [];
    let cursor: string | null = null;
    for (let page = 0; page < 5; page += 1) {
      const response = await listUsers(
        admin.headers,
        `?limit=2${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`,
      );
      expect(response.status).toBe(200);
      seen.push(...(response.payload.data?.users.map((item) => item.id) ?? []));
      cursor = response.payload.data?.nextCursor ?? null;
      if (!cursor) break;
    }

    expect(seen).toHaveLength(6);
    expect(new Set(seen).size).toBe(6);
    expect(seen).toEqual(expect.arrayContaining(created));

    expect((await listUsers(admin.headers, "?cursor=bad-cursor")).status).toBe(
      400,
    );
  });
});
