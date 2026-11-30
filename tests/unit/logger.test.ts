import { afterEach, describe, expect, it, vi } from "vitest";
import { apiError } from "@/lib/api";
import { onRequestError } from "@/instrumentation";
import {
  createLogger,
  parseLogLevel,
  safeError,
  sanitizeText,
} from "@/lib/logger";

afterEach(() => {
  vi.restoreAllMocks();
});

function lastLine(spy: ReturnType<typeof vi.spyOn>): Record<string, unknown> {
  const calls = spy.mock.calls;
  const line = calls[calls.length - 1]?.[0];
  expect(typeof line).toBe("string");
  return JSON.parse(line as string) as Record<string, unknown>;
}

describe("logger", () => {
  it("writes one JSON line with fixed fields", () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const logger = createLogger({ level: "debug" });

    logger.info("http_request", {
      requestId: "req-12345678",
      route: "/api/test",
      method: "GET",
      status: 200,
      durationMs: 1.234,
      count: 2.9,
    });

    const line = lastLine(log);
    expect(line.level).toBe("info");
    expect(line.event).toBe("http_request");
    expect(line.requestId).toBe("req-12345678");
    expect(line.route).toBe("/api/test");
    expect(line.method).toBe("GET");
    expect(line.status).toBe(200);
    expect(line.durationMs).toBe(1.2);
    expect(line.count).toBe(2);
    expect(typeof line.at).toBe("string");
    expect(Number.isNaN(Date.parse(line.at as string))).toBe(false);
  });

  it("filters by LOG_LEVEL and supports silent", () => {
    expect(parseLogLevel("DEBUG")).toBe("debug");
    expect(parseLogLevel("nope")).toBe("info");
    expect(parseLogLevel(undefined)).toBe("info");

    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const logger = createLogger({ level: "warn" });

    logger.debug("debug_event");
    logger.info("info_event");
    logger.warn("warn_event");
    logger.error("error_event");

    expect(log).not.toHaveBeenCalled();
    expect(error).toHaveBeenCalledTimes(2);
    expect(JSON.parse(error.mock.calls[0]![0] as string).event).toBe("warn_event");
    expect(JSON.parse(error.mock.calls[1]![0] as string).event).toBe("error_event");

    const silent = createLogger({ level: "silent" });
    silent.error("silent_event");
    expect(error).toHaveBeenCalledTimes(2);
  });

  it("drops forbidden and unknown fields", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const logger = createLogger({ level: "debug" });

    logger.error("sensitive_test", {
      password: "pw-secret",
      passwordHash: "hash-secret",
      token: "session-token",
      cookie: "session_token=abc",
      state: "{\"secret\":true}",
      payload: "{\"move\":1}",
      message: "chat body",
      email: "a@example.com",
      ip: "1.2.3.4",
      userId: "user-1",
    } as never);

    const line = lastLine(error);
    expect(line.userId).toBe("user-1");
    const text = JSON.stringify(line);
    expect(text).not.toContain("pw-secret");
    expect(text).not.toContain("hash-secret");
    expect(text).not.toContain("session-token");
    expect(text).not.toContain("chat body");
    expect(text).not.toContain("a@example.com");
    expect(text).not.toContain("1.2.3.4");
    expect(text).not.toContain("secret");
  });

  it("redacts values and strips CR/LF/control characters", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const logger = createLogger({ level: "debug" });

    logger.error("redaction_test", {
      reason:
        "mail a@example.com ip 1.2.3.4 Bearer abc.def session_token=xyz\r\n" +
        "AGE-SECRET-KEY-ABCDEF\tend",
    });

    const line = lastLine(error);
    const reason = String(line.reason);
    expect(reason).not.toContain("a@example.com");
    expect(reason).not.toContain("1.2.3.4");
    expect(reason).not.toContain("Bearer abc.def");
    expect(reason).not.toContain("session_token=xyz");
    expect(reason).not.toContain("AGE-SECRET-KEY-ABCDEF");
    expect(reason).toContain("[redacted-email]");
    expect(reason).toContain("[redacted-ip]");
    expect(reason).not.toMatch(/[\r\n\t]/);
    expect(sanitizeText("a\r\nb\tc")).toBe("a b c");
  });

  it("omits empty values and keeps event required fallback", () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const logger = createLogger({ level: "info" });

    logger.info("empty_test", {
      requestId: null,
      reason: "",
      userId: undefined,
    });
    const line = lastLine(log);
    expect(line.requestId).toBeUndefined();
    expect(line.reason).toBeUndefined();
    expect(line.userId).toBeUndefined();

    logger.info("");
    expect(lastLine(log).event).toBe("unknown_event");
  });

  it("keeps guest diagnostic fields and boolean cookie presence", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const logger = createLogger({ level: "info" });

    logger.error("guest_name_update_failed", {
      cookieName: "better-auth.session_token",
      cookiePresent: true,
      appHost: "play.example.test",
      appVersion: "0.1.0",
      count: 2,
    });

    const line = lastLine(error);
    expect(line.cookieName).toBe("better-auth.session_token");
    expect(line.cookiePresent).toBe(true);
    expect(line.appHost).toBe("play.example.test");
    expect(line.appVersion).toBe("0.1.0");
    expect(line.count).toBe(2);
  });

  it("still rejects raw cookie fields and cookie values", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const logger = createLogger({ level: "info" });

    logger.error("guest_name_update_failed", {
      cookie: "better-auth.session_token=secret-value",
      setCookie: "better-auth.session_token=secret-value",
      cookieValue: "secret-value",
    } as never);

    const line = lastLine(error);
    const text = JSON.stringify(line);
    expect(text).not.toContain("secret-value");
    expect(text).not.toContain("better-auth.session_token=");
    expect(line.cookie).toBeUndefined();
    expect(line.setCookie).toBeUndefined();
    expect((line as Record<string, unknown>).cookieValue).toBeUndefined();
  });

  it("apiError keeps request context and stable INTERNAL code", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const response = apiError(new Error("internal detail"), {
      requestId: "req-error-1234",
      route: "/api/test",
      method: "POST",
      durationMs: 4.56,
    });
    expect(response.status).toBe(500);
    const line = JSON.parse(error.mock.calls[0]![0] as string) as Record<
      string,
      unknown
    >;
    expect(line.event).toBe("unhandled_api_error");
    expect(line.requestId).toBe("req-error-1234");
    expect(line.route).toBe("/api/test");
    expect(line.method).toBe("POST");
    expect(line.status).toBe(500);
    expect(line.durationMs).toBe(4.6);
    expect(line.errorCode).toBe("INTERNAL");
    expect(JSON.stringify(line)).not.toContain("internal detail");
  });

  it("onRequestError logs request id without query or cookie/body", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});

    await onRequestError(
      new Error("request failed"),
      {
        path: "/api/test?token=secret-query",
        method: "POST",
        headers: { "x-request-id": "req-instrumentation-1" },
      },
      {
        routerKind: "App Router",
        routePath: "/api/test",
        routeType: "route",
        renderSource: "server-rendering",
        revalidateReason: undefined,
      },
    );

    const line = lastLine(error);
    expect(line.event).toBe("unhandled_request_error");
    expect(line.requestId).toBe("req-instrumentation-1");
    expect(line.route).toBe("/api/test");
    expect(line.method).toBe("POST");
    expect(JSON.stringify(line)).not.toContain("secret-query");
    expect(JSON.stringify(line)).not.toContain("cookie");
  });

  it("safeError excludes stack/message unless debug", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const cause = Object.assign(new Error("boom message"), {
      code: "E_TEST",
      digest: "digest-1",
      stack: "SECRET_STACK_SHOULD_NOT_LOG",
    });

    const infoLogger = createLogger({ level: "info" });
    infoLogger.error("error_info", safeError(cause));
    const infoLine = lastLine(error);
    expect(infoLine.errorName).toBe("Error");
    expect(infoLine.errorCode).toBe("E_TEST");
    expect(infoLine.errorDigest).toBe("digest-1");
    expect(infoLine.errorMessage).toBeUndefined();
    expect(JSON.stringify(infoLine)).not.toContain("SECRET_STACK");

    const debugLogger = createLogger({ level: "debug" });
    debugLogger.error("error_debug", safeError(cause));
    const debugLine = lastLine(error);
    expect(debugLine.errorMessage).toContain("boom message");
    expect(JSON.stringify(debugLine)).not.toContain("SECRET_STACK");

    const long = new Error("x".repeat(800));
    debugLogger.error("error_long", safeError(long));
    expect(String(lastLine(error).errorMessage).length).toBe(500);
  });
});
