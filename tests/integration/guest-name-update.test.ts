import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as meRoute } from "@/app/api/auth/me/route";
import { POST as guestRoute } from "@/app/api/auth/guest/route";
import { auth } from "@/platform/auth/auth";
import { prisma } from "@/platform/db/client";
import { resetDatabase } from "../helpers/db";

const appOrigin = new URL(
  process.env["APP_URL"] ?? "http://localhost:3000",
).origin;

let ipSeed = 0;

function nextIp(): string {
  ipSeed += 1;
  return `10.1.${Math.floor(ipSeed / 256) % 256}.${ipSeed % 256}`;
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

function cookiePair(response: Response): string {
  const cookie = response.headers.getSetCookie()[0];
  expect(cookie).toBeTruthy();
  return cookie!.split(";")[0]!;
}

interface GuestPayload {
  ok: boolean;
  data: {
    user: { id?: string; name?: string; isAnonymous?: boolean };
    nameUpdated: boolean;
    reused?: boolean;
  };
}

function parseErrorEvents(spy: {
  mock: { calls: unknown[][] };
}): Record<string, unknown>[] {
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

describe("T-038 guest name update result semantics", () => {
  it("returns nameUpdated true and the submitted name after a successful update", async () => {
    const name = "游客成功甲";
    const response = await guestRoute(guestRequest(name));

    expect(response.status).toBe(200);
    const payload = (await response.json()) as GuestPayload;
    expect(payload.ok).toBe(true);
    expect(payload.data.nameUpdated).toBe(true);
    expect(payload.data.user.name).toBe(name);

    const user = await prisma.user.findFirst({
      where: { isAnonymous: true },
      select: { id: true, name: true },
    });
    expect(user?.name).toBe(name);

    const me = await meRoute(
      new Request(`${appOrigin}/api/auth/me`, {
        headers: { cookie: cookiePair(response) },
      }),
    );
    expect(me.status).toBe(200);
    const mePayload = (await me.json()) as {
      data: { user: { name: string } };
    };
    expect(mePayload.data.user.name).toBe(name);
  });

  it("returns nameUpdated false and the actual DB name after two failed attempts", async () => {
    const submitted = "提交昵称甲";
    const updateUser = vi
      .spyOn(auth.api, "updateUser")
      .mockRejectedValue(new Error("forced update failure"));
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const response = await guestRoute(guestRequest(submitted));
    expect(response.status).toBe(200);
    expect(updateUser).toHaveBeenCalledTimes(2);

    const payload = (await response.json()) as GuestPayload;
    expect(payload.data.nameUpdated).toBe(false);

    const user = await prisma.user.findFirst({
      where: { isAnonymous: true },
      select: { id: true, name: true },
    });
    expect(user).not.toBeNull();
    expect(payload.data.user.name).toBe(user!.name);
    expect(user!.name).not.toBe(submitted);

    const me = await meRoute(
      new Request(`${appOrigin}/api/auth/me`, {
        headers: { cookie: cookiePair(response) },
      }),
    );
    expect(me.status).toBe(200);
    const mePayload = (await me.json()) as {
      data: { user: { name: string } };
    };
    expect(mePayload.data.user.name).toBe(user!.name);

    const event = parseErrorEvents(errorSpy).find(
      (line) => line.event === "guest_name_update_failed",
    );
    expect(event).toBeDefined();
    expect(event?.route).toBe("/api/auth/guest");
    expect(event?.method).toBe("POST");
    expect(event?.count).toBe(2);
    expect(event?.cookiePresent).toBe(true);
    expect(String(event?.cookieName)).toContain("better-auth.session_token");
    expect(event?.appHost).toBe(new URL(process.env["APP_URL"]!).host);
    expect(event?.reason).toBe("update_failed");
    expect(event?.errorName).toBe("Error");

    const cookie = cookiePair(response);
    const cookieValue = cookie.slice(cookie.indexOf("=") + 1);
    const serialized = JSON.stringify(event);
    expect(serialized).not.toContain(submitted);
    expect(serialized).not.toContain(cookieValue);
    expect(serialized).not.toContain("10.1.");
  });

  it("uses the session-resolved DB name in the failed response when it differs from the sign-in name", async () => {
    const submitted = "提交昵称乙";
    const signIn = vi.spyOn(auth.api, "signInAnonymous");
    vi.spyOn(auth.api, "updateUser").mockRejectedValue(
      new Error("forced update failure"),
    );
    vi.spyOn(auth.api, "getSession").mockResolvedValue({
      user: { id: "db-user", name: "db-actual-name" },
      session: { id: "db-session" },
    } as never);
    vi.spyOn(console, "error").mockImplementation(() => {});

    const response = await guestRoute(guestRequest(submitted));
    expect(response.status).toBe(200);

    const payload = (await response.json()) as GuestPayload;
    expect(payload.data.nameUpdated).toBe(false);
    expect(payload.data.user.name).toBe("db-actual-name");
    expect(payload.data.user.name).not.toBe(submitted);
    expect(payload.data.user.name).not.toBe("Anonymous");

    const signInResponse = (await (
      signIn.mock.results[0]?.value as Promise<Response>
    )) as Response;
    expect(signInResponse).toBeDefined();
    const normalizeMaxAge = (cookies: string[]) =>
      cookies.map((cookie) => cookie.replace(/Max-Age=\d+/i, "Max-Age"));
    expect(normalizeMaxAge(response.headers.getSetCookie())).toEqual(
      normalizeMaxAge(signInResponse.headers.getSetCookie()),
    );
    expect(response.headers.getSetCookie()[0]).toMatch(/Max-Age=86400/i);
  });

  it("retries once and reports success when the second update attempt works", async () => {
    const name = "重试成功甲";
    const updateUser = vi
      .spyOn(auth.api, "updateUser")
      .mockRejectedValueOnce(new Error("transient failure"));
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const response = await guestRoute(guestRequest(name));
    expect(response.status).toBe(200);
    expect(updateUser).toHaveBeenCalledTimes(2);

    const payload = (await response.json()) as GuestPayload;
    expect(payload.data.nameUpdated).toBe(true);
    expect(payload.data.user.name).toBe(name);

    const user = await prisma.user.findFirst({
      where: { isAnonymous: true },
      select: { name: true },
    });
    expect(user?.name).toBe(name);

    const failedEvents = parseErrorEvents(errorSpy).filter(
      (line) => line.event === "guest_name_update_failed",
    );
    expect(failedEvents).toHaveLength(0);
  });

  it("reuses an existing valid guest session instead of creating another user", async () => {
    const first = await guestRoute(guestRequest("有效旧游客"));
    expect(first.status).toBe(200);
    const firstPayload = (await first.json()) as GuestPayload;
    const oldCookie = cookiePair(first);
    const before = await prisma.user.count();

    const second = await guestRoute(
      guestRequest("重复游客", { cookie: oldCookie }),
    );
    expect(second.status).toBe(200);
    const secondPayload = (await second.json()) as GuestPayload;
    expect(secondPayload.data.reused).toBe(true);
    expect(secondPayload.data.user.id).toBe(firstPayload.data.user.id);
    expect(await prisma.user.count()).toBe(before);
    expect(
      await prisma.user.findFirst({
        where: { id: firstPayload.data.user.id },
        select: { name: true, isAnonymous: true },
      }),
    ).toMatchObject({ name: "重复游客", isAnonymous: true });
  });

  it("creates a new guest when the carried cookie is stale", async () => {
    const response = await guestRoute(
      guestRequest("过期Cookie游客", {
        cookie: "better-auth.session_token=invalid.token",
      }),
    );
    expect(response.status).toBe(200);
    const payload = (await response.json()) as GuestPayload;
    expect(payload.data.nameUpdated).toBe(true);
    expect(payload.data.user.name).toBe("过期Cookie游客");

    const created = await prisma.user.findFirst({
      where: { name: "过期Cookie游客" },
      select: { id: true, isAnonymous: true },
    });
    expect(created?.isAnonymous).toBe(true);
  });

  it("reports nameUpdated false when sign-in returns no session cookie", async () => {
    vi.spyOn(auth.api, "signInAnonymous").mockResolvedValue(
      new Response(
        JSON.stringify({
          user: { id: "fake-guest", name: "Anonymous", isAnonymous: true },
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      ) as never,
    );
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const response = await guestRoute(guestRequest("无Cookie游客"));
    expect(response.status).toBe(200);
    const payload = (await response.json()) as GuestPayload;
    expect(payload.data.nameUpdated).toBe(false);
    expect(payload.data.user.name).toBe("Anonymous");

    const event = parseErrorEvents(errorSpy).find(
      (line) => line.event === "guest_name_update_failed",
    );
    expect(event).toBeDefined();
    expect(event?.count).toBe(0);
    expect(event?.cookiePresent).toBe(false);
    expect(event?.cookieName).toBeUndefined();
    expect(event?.reason).toBe("missing_session_cookie");
  });

  it("keeps two concurrent guest creations independent", async () => {
    const [first, second] = await Promise.all([
      guestRoute(guestRequest("并发甲")),
      guestRoute(guestRequest("并发乙")),
    ]);

    expect(first.status).toBe(200);
    expect(second.status).toBe(200);

    const firstPayload = (await first.json()) as GuestPayload;
    const secondPayload = (await second.json()) as GuestPayload;
    expect(firstPayload.data.nameUpdated).toBe(true);
    expect(secondPayload.data.nameUpdated).toBe(true);
    expect(firstPayload.data.user.name).toBe("并发甲");
    expect(secondPayload.data.user.name).toBe("并发乙");

    const count = await prisma.user.count({
      where: { name: { in: ["并发甲", "并发乙"] } },
    });
    expect(count).toBe(2);
  });
});
