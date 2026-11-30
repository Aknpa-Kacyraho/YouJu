import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { proxy } from "@/proxy";

const REQUEST_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function request(url: string, host: string, requestId?: string) {
  return new NextRequest(url, {
    headers: {
      host,
      ...(requestId ? { "x-request-id": requestId } : {}),
    },
  });
}

describe("proxy request id", () => {
  it("generates a request id and ignores a client-supplied id", () => {
    const response = proxy(
      request("https://kacyraho.site/about", "kacyraho.site", "req-client-1234"),
    );
    const id = response.headers.get("x-request-id");
    expect(id).toMatch(REQUEST_ID);
    expect(id).not.toBe("req-client-1234");
    expect(response.headers.get("x-middleware-request-x-request-id")).toBe(id);
  });

  it("returns a request id on rewrite, redirect, and not-found responses", () => {
    const rewrite = proxy(
      request("https://kacyraho.site/projects", "kacyraho.site"),
    );
    expect(rewrite.headers.get("x-request-id")).toMatch(REQUEST_ID);
    expect(rewrite.headers.get("x-middleware-request-x-request-id")).toBe(
      rewrite.headers.get("x-request-id"),
    );

    const next = proxy(
      request("http://localhost:3000/api/auth/me", "localhost"),
    );
    expect(next.headers.get("x-request-id")).toMatch(REQUEST_ID);
    expect(next.headers.get("x-middleware-request-x-request-id")).toBe(
      next.headers.get("x-request-id"),
    );

    const redirect = proxy(
      request("https://www.kacyraho.site/projects?x=1", "www.kacyraho.site"),
    );
    expect(redirect.status).toBe(301);
    expect(redirect.headers.get("x-request-id")).toMatch(REQUEST_ID);

    const notFound = proxy(
      request("https://unknown.example/", "unknown.example"),
    );
    expect(notFound.status).toBe(404);
    expect(notFound.headers.get("x-request-id")).toMatch(REQUEST_ID);
  });
});
