import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { auth } from "@/platform/auth/auth";
import { prisma } from "@/platform/db/client";
import { GET as adminAuditGet } from "@/app/api/admin/audit/route";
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

async function listAudit(headers: Headers, query = "") {
  const response = await adminAuditGet(
    new Request(`http://localhost:3000/api/admin/audit${query}`, { headers }),
  );
  return {
    status: response.status,
    payload: (await response.json()) as {
      ok: boolean;
      data?: {
        logs: Array<{
          id: string;
          action: string;
          targetType: string;
          targetId: string | null;
          detail: unknown;
          createdAt: string;
          actor: { id: string; name: string; email: string };
        }>;
        nextCursor: string | null;
      };
      error?: { code?: string };
    },
  };
}

describe("admin audit list", () => {
  it("requires a TOTP-verified administrator", async () => {
    expect((await listAudit(new Headers())).status).toBe(401);

    const player = await signInGuest("审计普通用户");
    expect((await listAudit(player.headers)).status).toBe(403);

    const unbound = await signInGuest("审计未验证管理员");
    await prisma.user.update({
      where: { id: unbound.userId },
      data: { role: "ADMIN" },
    });
    expect((await listAudit(unbound.headers)).status).toBe(403);
  });

  it("lists, filters, and paginates audit entries safely", async () => {
    const admin = await signInGuest("审计管理员");
    await grantAdminWithTotp(admin.userId);
    const actor = await createTestUser({
      email: "audit-actor@example.test",
      name: "Audit Actor",
    });

    const base = new Date("2026-11-28T12:00:00.000Z");
    const created: string[] = [];
    for (let index = 0; index < 5; index += 1) {
      const log = await prisma.adminAuditLog.create({
        data: {
          actorId: actor.id,
          action: "USER_STATUS_CHANGED",
          targetType: "User",
          targetId: `target-${index}`,
          detail: { from: "ACTIVE", to: "SUSPENDED" },
          createdAt: base,
        },
      });
      created.push(log.id);
    }
    await prisma.adminAuditLog.create({
      data: {
        actorId: actor.id,
        action: "INVITE_CREATED",
        targetType: "InviteCode",
        targetId: "invite-1",
        detail: { maxUses: 2 },
        createdAt: new Date("2026-11-27T12:00:00.000Z"),
      },
    });

    const first = await listAudit(admin.headers, "?limit=2");
    expect(first.status).toBe(200);
    const firstLogs = first.payload.data?.logs ?? [];
    expect(firstLogs).toHaveLength(2);
    expect(first.payload.data?.nextCursor).not.toBeNull();
    expect(firstLogs[0]?.actor.email).toBe("audit-actor@example.test");
    expect(Object.keys(firstLogs[0] ?? {}).sort()).toEqual(
      [
        "action",
        "actor",
        "createdAt",
        "detail",
        "id",
        "targetId",
        "targetType",
      ].sort(),
    );
    expect(JSON.stringify(first.payload)).not.toContain("token");

    const seen: string[] = [];
    let cursor: string | null = null;
    for (let page = 0; page < 5; page += 1) {
      const response = await listAudit(
        admin.headers,
        `?limit=2${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`,
      );
      const logs = response.payload.data?.logs ?? [];
      seen.push(...logs.map((log) => log.id));
      cursor = response.payload.data?.nextCursor ?? null;
      if (!cursor) break;
    }
    expect(seen).toHaveLength(6);
    expect(new Set(seen).size).toBe(6);
    expect(seen).toEqual(expect.arrayContaining(created));

    const filtered = await listAudit(
      admin.headers,
      "?action=INVITE_CREATED&limit=100",
    );
    expect(filtered.payload.data?.logs).toHaveLength(1);
    expect(filtered.payload.data?.logs[0]?.targetId).toBe("invite-1");

    expect((await listAudit(admin.headers, "?cursor=bad")).status).toBe(400);
    expect((await listAudit(admin.headers, "?action=lowercase")).status).toBe(
      400,
    );
  });
});
