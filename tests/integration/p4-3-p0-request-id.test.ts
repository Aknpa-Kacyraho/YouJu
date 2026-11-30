import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { auth } from "@/platform/auth/auth";
import { prisma } from "@/platform/db/client";
import { POST as guestRoute } from "@/app/api/auth/guest/route";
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

describe("P4-3 P0 request id in route logs", () => {
  it("uses the request header id in a request-context error event", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const updateUser = vi
      .spyOn(auth.api, "updateUser")
      .mockRejectedValue(new Error("forced update failure"));

    const response = await guestRoute(
      new Request("http://localhost:3000/api/auth/guest", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "http://localhost:3000",
          "x-request-id": "req-guest-1234",
        },
        body: JSON.stringify({ name: "P0 Guest" }),
      }),
    );
    expect(response.status).toBe(200);
    expect(updateUser).toHaveBeenCalledTimes(2);
    const payload = (await response.json()) as {
      data: { nameUpdated: boolean; user: { name?: string } };
    };
    expect(payload.data.nameUpdated).toBe(false);
    expect(payload.data.user.name).not.toBe("P0 Guest");

    const lines = error.mock.calls
      .map((call) => String(call[0]))
      .map((line) => {
        try {
          return JSON.parse(line) as Record<string, unknown>;
        } catch {
          return null;
        }
      })
      .filter((line): line is Record<string, unknown> => Boolean(line));

    const event = lines.find((line) => line.event === "guest_name_update_failed");
    expect(event).toBeDefined();
    expect(event?.requestId).toBe("req-guest-1234");
    expect(event?.route).toBe("/api/auth/guest");
    expect(event?.method).toBe("POST");
    expect(event?.count).toBe(2);
    expect(event?.cookiePresent).toBe(true);
    expect(String(event?.cookieName)).toContain("better-auth.session_token");
    expect(event?.appHost).toBe(new URL(process.env["APP_URL"]!).host);
    expect(event?.reason).toBe("update_failed");
    expect(JSON.stringify(event)).not.toContain("P0 Guest");
  });
});
