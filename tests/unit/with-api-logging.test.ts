import { afterEach, describe, expect, it, vi } from "vitest";
import { AppError } from "@/lib/errors";
import { withApiLogging } from "@/lib/with-api-logging";

afterEach(() => {
  vi.restoreAllMocks();
});

function parseLines(spy: {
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

function request(body = "a@example.com password=secret token=abc") {
  return new Request("http://localhost:3000/api/auth/test?secret=query", {
    method: "POST",
    headers: {
      origin: "http://localhost:3000",
      "x-request-id": "req-wrapper-1234",
      "content-type": "application/json",
    },
    body: JSON.stringify({ body }),
  });
}

describe("withApiLogging", () => {
  it("logs one completion summary and preserves response/body/Set-Cookie", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const handler = withApiLogging("/api/auth/test", async () =>
      new Response("original body", {
        status: 200,
        headers: { "Set-Cookie": "session=a; Path=/; HttpOnly" },
      }),
    );

    const response = await handler(request());
    expect(response.status).toBe(200);
    expect(await response.text()).toBe("original body");
    expect(response.headers.get("set-cookie")).toBe(
      "session=a; Path=/; HttpOnly",
    );

    const lines = parseLines(log);
    const summary = lines.find((line) => line.event === "http_request");
    expect(summary).toMatchObject({
      requestId: "req-wrapper-1234",
      route: "/api/auth/test",
      method: "POST",
      status: 200,
    });
    expect(summary?.durationMs).toEqual(expect.any(Number));
    expect(JSON.stringify(summary)).not.toContain("a@example.com");
    expect(JSON.stringify(summary)).not.toContain("secret=query");
  });

  it("uses warn for 4xx and error for 5xx without error details", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const clientError = withApiLogging("/api/auth/c", async () =>
      new Response("bad", { status: 401 }),
    );
    await clientError(request());
    const serverError = withApiLogging("/api/auth/s", async () =>
      new Response("boom", { status: 500 }),
    );
    await serverError(request());

    const lines = parseLines(error);
    expect(lines.find((line) => line.route === "/api/auth/c")).toMatchObject({
      event: "http_request",
      status: 401,
    });
    expect(lines.find((line) => line.route === "/api/auth/s")).toMatchObject({
      event: "http_request",
      status: 500,
    });
    expect(lines.every((line) => line.errorMessage === undefined)).toBe(true);
    expect(lines.every((line) => line.stack === undefined)).toBe(true);
  });

  it("logs one unhandled_api_error when the handler throws, with requestId", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const handler = withApiLogging("/api/auth/throw", async () => {
      throw new Error("boom\nsecret stack");
    });

    const response = await handler(request());
    expect(response.status).toBe(500);
    const body = (await response.json()) as {
      ok: boolean;
      error: { code: string };
    };
    expect(body).toEqual({
      ok: false,
      error: {
        code: "INTERNAL",
        message: "服务器暂时无法处理该请求",
      },
    });

    const lines = parseLines(error);
    expect(lines.filter((line) => line.event === "http_request")).toHaveLength(1);
    expect(lines.filter((line) => line.event === "unhandled_api_error")).toHaveLength(1);
    const summary = lines.find((line) => line.event === "http_request");
    const detail = lines.find((line) => line.event === "unhandled_api_error");
    expect(summary).toMatchObject({ status: 500, requestId: "req-wrapper-1234" });
    expect(detail).toMatchObject({
      requestId: "req-wrapper-1234",
      status: 500,
      errorCode: "INTERNAL",
    });
    expect(JSON.stringify(lines)).not.toContain("secret stack");
  });

  it("does not add an error detail for a caught AppError response", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const handler = withApiLogging("/api/auth/app-error", async () => {
      throw new AppError("FORBIDDEN", 403, "no");
    });

    const response = await handler(request());
    expect(response.status).toBe(403);
    const lines = parseLines(error);
    expect(lines.filter((line) => line.event === "http_request")).toHaveLength(1);
    expect(lines.filter((line) => line.event === "unhandled_api_error")).toHaveLength(0);
  });
});
