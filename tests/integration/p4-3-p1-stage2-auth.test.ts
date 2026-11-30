import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { auth } from "@/platform/auth/auth";
import { prisma } from "@/platform/db/client";
import { GET as authGet, POST as authPost } from "@/app/api/auth/[...all]/route";
import { GET as meGet } from "@/app/api/auth/me/route";
import { POST as registerPost } from "@/app/api/auth/register/route";
import { POST as guestPost } from "@/app/api/auth/guest/route";
import { POST as logoutAllPost } from "@/app/api/auth/logout-all/route";
import { POST as enablePost } from "@/app/api/auth/two-factor/enable/route";
import { POST as getTotpUriPost } from "@/app/api/auth/two-factor/get-totp-uri/route";
import { POST as generateBackupCodesPost } from "@/app/api/auth/two-factor/generate-backup-codes/route";
import { POST as verifyTotpPost } from "@/app/api/auth/two-factor/verify-totp/route";
import { POST as verifyBackupCodePost } from "@/app/api/auth/two-factor/verify-backup-code/route";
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

const REQUEST_ID = "req-auth-batch-1";

function cookieHeaders(response: Response): Headers {
  const cookies = response.headers.getSetCookie();
  return new Headers({
    cookie: cookies
      .map((cookie) => cookie.split(";")[0])
      .filter(Boolean)
      .join("; "),
  });
}

async function signUp() {
  const response = await auth.api.signUpEmail({
    body: {
      email: `p4-p1-auth-${crypto.randomUUID()}@example.test`,
      password: "CorrectHorseBattery9!",
      name: "Auth Batch",
    },
    asResponse: true,
  });
  return cookieHeaders(response);
}

function request(
  path: string,
  method: string,
  headers: Headers = new Headers(),
  body?: unknown,
): Request {
  const next = new Headers(headers);
  next.set("origin", "http://localhost:3000");
  next.set("x-request-id", REQUEST_ID);
  if (body !== undefined) next.set("content-type", "application/json");
  return new Request(`http://localhost:3000${path}`, {
    method,
    headers: next,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

function logLines(spy: {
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

describe("P4-3 P1 stage 2 auth completion logs", () => {
  it("logs successful and business-failure auth requests with requestId", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const headers = await signUp();

    const me = await meGet(request("/api/auth/me", "GET", headers));
    expect(me.status).toBe(200);
    const meBody = (await me.json()) as { ok: boolean };
    expect(meBody.ok).toBe(true);

    const guest = await guestPost(
      request("/api/auth/guest", "POST", new Headers(), { name: "Log Guest" }),
    );
    expect(guest.status).toBe(200);

    const unauthorized = await meGet(
      request("/api/auth/me", "GET", new Headers()),
    );
    expect(unauthorized.status).toBe(401);
    const unauthorizedBody = (await unauthorized.json()) as {
      ok: boolean;
      error: { code: string };
    };
    expect(unauthorizedBody).toEqual({
      ok: false,
      error: { code: "UNAUTHENTICATED", message: "请先登录" },
    });

    const invalidRegister = await registerPost(
      request("/api/auth/register", "POST", new Headers(), {}),
    );
    expect(invalidRegister.status).toBe(400);

    const lines = [...logLines(log), ...logLines(error)];
    const summaries = lines.filter((line) => line.event === "http_request");
    expect(summaries.find((line) => line.route === "/api/auth/me" && line.status === 200)).toMatchObject({
      requestId: REQUEST_ID,
      method: "GET",
    });
    expect(summaries.find((line) => line.route === "/api/auth/guest")).toMatchObject({
      status: 200,
      requestId: REQUEST_ID,
      method: "POST",
    });
    expect(summaries.find((line) => line.route === "/api/auth/me" && line.status === 401)).toMatchObject({
      status: 401,
      requestId: REQUEST_ID,
    });
    expect(summaries.find((line) => line.route === "/api/auth/register")).toMatchObject({
      status: 400,
      requestId: REQUEST_ID,
    });
    expect(lines.some((line) => line.event === "unhandled_api_error")).toBe(false);
    expect(JSON.stringify(lines)).not.toContain("CorrectHorseBattery9");
    expect(JSON.stringify(lines)).not.toContain("Log Guest");
  });

  it("emits http_request for every auth route file/handler", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const error = vi.spyOn(console, "error").mockImplementation(() => {});

    const calls: Array<Promise<Response> | Response> = [
      authGet(request("/api/auth/get-session", "GET")),
      authPost(request("/api/auth/sign-out", "POST")),
      meGet(request("/api/auth/me", "GET")),
      registerPost(request("/api/auth/register", "POST", new Headers(), {})),
      guestPost(
        request("/api/auth/guest", "POST", new Headers(), { name: "All Routes" }),
      ),
      logoutAllPost(request("/api/auth/logout-all", "POST")),
      enablePost(request("/api/auth/two-factor/enable", "POST", new Headers(), {})),
      getTotpUriPost(
        request("/api/auth/two-factor/get-totp-uri", "POST", new Headers(), {}),
      ),
      generateBackupCodesPost(
        request(
          "/api/auth/two-factor/generate-backup-codes",
          "POST",
          new Headers(),
          {},
        ),
      ),
      verifyTotpPost(
        request(
          "/api/auth/two-factor/verify-totp",
          "POST",
          new Headers(),
          { code: "000000" },
        ),
      ),
      verifyBackupCodePost(
        request(
          "/api/auth/two-factor/verify-backup-code",
          "POST",
          new Headers(),
          { code: "00000000" },
        ),
      ),
    ];

    const responses = await Promise.all(calls);
    for (const response of responses) {
      expect(response.status).toBeGreaterThanOrEqual(200);
      expect(response.status).toBeLessThan(600);
    }

    const lines = [...logLines(log), ...logLines(error)];
    const routeValues = lines
      .filter((line) => line.event === "http_request")
      .map((line) => line.route);

    for (const route of [
      "/api/auth/[...all]",
      "/api/auth/me",
      "/api/auth/register",
      "/api/auth/guest",
      "/api/auth/logout-all",
      "/api/auth/two-factor/enable",
      "/api/auth/two-factor/get-totp-uri",
      "/api/auth/two-factor/generate-backup-codes",
      "/api/auth/two-factor/verify-totp",
      "/api/auth/two-factor/verify-backup-code",
    ]) {
      expect(routeValues).toContain(route);
    }
    expect(
      lines
        .filter((line) => line.event === "http_request")
        .every((line) => line.requestId === REQUEST_ID),
    ).toBe(true);
  });
});
