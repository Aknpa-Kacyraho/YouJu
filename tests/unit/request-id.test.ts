import { describe, expect, it } from "vitest";
import {
  newRequestId,
  normalizeRequestId,
  requestIdFromHeaders,
} from "@/lib/request-id";

describe("request id", () => {
  it("generates and normalizes valid ids", () => {
    const generated = newRequestId();
    expect(generated).toMatch(/^[A-Za-z0-9_-]{8,64}$/);
    expect(normalizeRequestId(` ${generated} `)).toBe(generated);
    expect(normalizeRequestId("req-12345678")).toBe("req-12345678");
  });

  it("rejects invalid/oversized/empty ids", () => {
    expect(normalizeRequestId(null)).toBeNull();
    expect(normalizeRequestId(undefined)).toBeNull();
    expect(normalizeRequestId("")).toBeNull();
    expect(normalizeRequestId("short")).toBeNull();
    expect(normalizeRequestId("bad id with spaces")).toBeNull();
    expect(normalizeRequestId("x".repeat(65))).toBeNull();
  });

  it("reads request id from headers", () => {
    const headers = new Headers({ "x-request-id": "req-abcdefgh" });
    expect(requestIdFromHeaders(headers)).toBe("req-abcdefgh");
    expect(requestIdFromHeaders(new Headers())).toBeNull();
  });
});
