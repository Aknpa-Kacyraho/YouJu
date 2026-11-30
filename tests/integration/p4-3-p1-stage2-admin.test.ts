import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { auth } from "@/platform/auth/auth";
import { prisma } from "@/platform/db/client";
import { POST as userStatusPost } from "@/app/api/admin/users/[id]/status/route";
import { POST as userRolePost } from "@/app/api/admin/users/[id]/role/route";
import { POST as userSessionsRevokePost } from "@/app/api/admin/users/[id]/sessions/revoke/route";
import { POST as revokeAllSessionsPost } from "@/app/api/admin/security/revoke-all-sessions/route";
import { POST as deleteMessagePost } from "@/app/api/admin/messages/[id]/delete/route";
import { POST as createGamePost } from "@/app/api/admin/games/route";
import { POST as lockPost } from "@/app/api/admin/games/[gameId]/days/[dayNumber]/lock/route";
import { POST as previewPost } from "@/app/api/admin/games/[gameId]/days/[dayNumber]/preview/route";
import { POST as settlePost } from "@/app/api/admin/games/[gameId]/days/[dayNumber]/settle/route";
import { POST as rollbackPost } from "@/app/api/admin/games/[gameId]/days/[dayNumber]/rollback/route";
import { POST as pausePost } from "@/app/api/admin/games/[gameId]/days/[dayNumber]/pause/route";
import { POST as resumePost } from "@/app/api/admin/games/[gameId]/days/[dayNumber]/resume/route";
import { grantAdminWithTotp } from "../helpers/admin";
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

const REQUEST_ID = "req-admin-batch-1";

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

async function signUpAdmin() {
  const email = `p4-admin-batch-${crypto.randomUUID()}@example.test`;
  const response = await auth.api.signUpEmail({
    body: { email, password: "CorrectHorseBattery9!", name: "Admin Batch" },
    asResponse: true,
  });
  const headers = cookieHeaders(response);
  const session = await auth.api.getSession({ headers });
  await grantAdminWithTotp(session?.user?.id as string);
  return { email, headers, userId: session?.user?.id as string };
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

function params<T extends Record<string, string>>(value: T) {
  return { params: Promise.resolve(value) };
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

describe("P4-3 P1 stage 2 admin completion logs", () => {
  it("logs a successful permission mutation with requestId and keeps audit/response", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
    const admin = await signUpAdmin();
    const target = await signInGuest();

    const response = await userStatusPost(
      request(
        `/api/admin/users/${target.userId}/status`,
        admin.headers,
        { status: "SUSPENDED" },
      ),
      params({ id: target.userId }),
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      ok: true,
      data: { userId: target.userId, status: "SUSPENDED" },
    });

    const summary = loggedLines(log).find(
      (line) =>
        line.event === "http_request" &&
        line.route === "/api/admin/users/[id]/status",
    );
    expect(summary).toMatchObject({
      requestId: REQUEST_ID,
      method: "POST",
      status: 200,
    });

    const audit = await prisma.adminAuditLog.findFirstOrThrow({
      where: { action: "USER_STATUS_CHANGED" },
    });
    expect(audit.actorId).toBe(admin.userId);
    expect(audit.targetId).toBe(target.userId);
    expect(JSON.stringify(audit.detail)).not.toContain(admin.email);
  });

  it("logs every selected admin handler with the request id", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const empty = new Headers();

    const responses = await Promise.all([
      userStatusPost(request("/api/admin/users/x/status", empty, {}), params({ id: "x" })),
      userRolePost(request("/api/admin/users/x/role", empty, {}), params({ id: "x" })),
      userSessionsRevokePost(
        request("/api/admin/users/x/sessions/revoke", empty),
        params({ id: "x" }),
      ),
      revokeAllSessionsPost(
        request("/api/admin/security/revoke-all-sessions", empty, {
          confirm: true,
        }),
      ),
      deleteMessagePost(
        request("/api/admin/messages/m1/delete", empty),
        params({ id: "m1" }),
      ),
      createGamePost(request("/api/admin/games", empty, {})),
      lockPost(
        request("/api/admin/games/g1/days/1/lock", empty),
        params({ gameId: "g1", dayNumber: "1" }),
      ),
      previewPost(
        request("/api/admin/games/g1/days/1/preview", empty),
        params({ gameId: "g1", dayNumber: "1" }),
      ),
      settlePost(
        request("/api/admin/games/g1/days/1/settle", empty, {}),
        params({ gameId: "g1", dayNumber: "1" }),
      ),
      rollbackPost(
        request("/api/admin/games/g1/days/1/rollback", empty, {}),
        params({ gameId: "g1", dayNumber: "1" }),
      ),
      pausePost(
        request("/api/admin/games/g1/days/1/pause", empty),
        params({ gameId: "g1", dayNumber: "1" }),
      ),
      resumePost(
        request("/api/admin/games/g1/days/1/resume", empty),
        params({ gameId: "g1", dayNumber: "1" }),
      ),
    ]);

    for (const response of responses) {
      expect(response.status).toBe(401);
    }

    const summaries = [...loggedLines(log), ...loggedLines(error)].filter(
      (line) => line.event === "http_request",
    );
    const routes = summaries.map((line) => line.route);
    for (const route of [
      "/api/admin/users/[id]/status",
      "/api/admin/users/[id]/role",
      "/api/admin/users/[id]/sessions/revoke",
      "/api/admin/security/revoke-all-sessions",
      "/api/admin/messages/[id]/delete",
      "/api/admin/games",
      "/api/admin/games/[gameId]/days/[dayNumber]/lock",
      "/api/admin/games/[gameId]/days/[dayNumber]/preview",
      "/api/admin/games/[gameId]/days/[dayNumber]/settle",
      "/api/admin/games/[gameId]/days/[dayNumber]/rollback",
      "/api/admin/games/[gameId]/days/[dayNumber]/pause",
      "/api/admin/games/[gameId]/days/[dayNumber]/resume",
    ]) {
      expect(routes).toContain(route);
    }
    expect(
      summaries.every((line) => line.requestId === REQUEST_ID),
    ).toBe(true);
  });
});
