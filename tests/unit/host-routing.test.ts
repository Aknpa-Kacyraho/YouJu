import { describe, expect, it } from "vitest";
import {
  normalizeHost,
  resolveHostRoute,
  type HostRoutingConfig,
} from "@/lib/host-routing";

const config: HostRoutingConfig = {
  siteHost: "kacyraho.site",
  playHost: "play.kacyraho.site",
  wwwHost: "www.kacyraho.site",
  siteOrigin: "https://kacyraho.site",
  playOrigin: "https://play.kacyraho.site",
};

function route(host: string | null, pathname: string, search = "") {
  return resolveHostRoute({ host, pathname, search }, config);
}

describe("host normalization", () => {
  it("normalizes case, port, and trailing dot", () => {
    expect(normalizeHost(" KACYRAHO.SITE.:443 ")).toBe("kacyraho.site");
    expect(normalizeHost("play.kacyraho.site:443")).toBe(
      "play.kacyraho.site",
    );
    expect(normalizeHost("localhost:3000")).toBe("localhost");
    expect(normalizeHost("[::1]:3000")).toBe("::1");
  });

  it("rejects empty or malformed hosts", () => {
    expect(normalizeHost("")).toBeNull();
    expect(normalizeHost("   ")).toBeNull();
    expect(normalizeHost("bad host")).toBeNull();
    expect(normalizeHost("evil.example/path")).toBeNull();
    expect(normalizeHost("kacyraho.site:bad")).toBeNull();
  });
});

describe("site host routing", () => {
  it("rewrites personal pages under /site", () => {
    expect(route("kacyraho.site", "/")).toEqual({
      type: "rewrite",
      pathname: "/site",
    });
    expect(route("kacyraho.site", "/projects")).toEqual({
      type: "rewrite",
      pathname: "/site/projects",
    });
    expect(route("kacyraho.site", "/projects", "?from=home")).toEqual({
      type: "rewrite",
      pathname: "/site/projects",
    });
    expect(route("kacyraho.site", "/projects/")).toEqual({
      type: "rewrite",
      pathname: "/site/projects",
    });
  });

  it("keeps /games and /games/* on the personal site", () => {
    for (const pathname of ["/games", "/games/", "/games/example"]) {
      const decision = route("kacyraho.site", pathname);
      expect(decision.type).toBe("rewrite");
      if (decision.type === "rewrite") {
        expect(decision.pathname).toMatch(/^\/site\/games/);
        expect(decision.pathname).not.toContain("play");
      }
    }

    expect(route("kacyraho.site", "/games", "?from=home")).toEqual({
      type: "rewrite",
      pathname: "/site/games",
    });
    expect(route("kacyraho.site", "/games/", "?from=home")).toEqual({
      type: "rewrite",
      pathname: "/site/games",
    });
    expect(route("kacyraho.site", "/games/example", "?from=home")).toEqual({
      type: "rewrite",
      pathname: "/site/games/example",
    });
  });

  it("redirects legacy game paths with query preserved", () => {
    expect(route("kacyraho.site", "/rooms", "?x=1")).toEqual({
      type: "redirect",
      location: "https://play.kacyraho.site/rooms?x=1",
      status: 308,
    });
    expect(route("kacyraho.site", "/rooms/ABCD", "?x=1")).toEqual({
      type: "redirect",
      location: "https://play.kacyraho.site/rooms/ABCD?x=1",
      status: 308,
    });
    expect(route("kacyraho.site", "/enter")).toEqual({
      type: "redirect",
      location: "https://play.kacyraho.site/enter",
      status: 308,
    });
    expect(route("kacyraho.site", "/register")).toEqual({
      type: "redirect",
      location: "https://play.kacyraho.site/register",
      status: 308,
    });
  });

  it("blocks all root API forms without redirecting", () => {
    for (const pathname of [
      "/api",
      "/api/",
      "/api/auth/get-session",
      "/api/health",
    ]) {
      expect(route("kacyraho.site", pathname)).toEqual({ type: "notFound" });
    }
    expect(route("kacyraho.site", "/api%2Fauth")).toEqual({
      type: "notFound",
    });
  });

  it("protects the internal /site namespace but allows metadata files", () => {
    for (const pathname of ["/site", "/site/", "/site/projects"]) {
      expect(route("kacyraho.site", pathname)).toEqual({ type: "notFound" });
    }
    for (const pathname of [
      "/site/icon.png",
      "/site/robots.txt",
      "/site/sitemap.xml",
    ]) {
      expect(route("kacyraho.site", pathname)).toEqual({ type: "next" });
    }
  });

  it("maps root metadata to the personal site", () => {
    expect(route("kacyraho.site", "/favicon.ico")).toEqual({
      type: "rewrite",
      pathname: "/site/icon.png",
    });
    expect(route("kacyraho.site", "/robots.txt")).toEqual({
      type: "rewrite",
      pathname: "/site/robots.txt",
    });
    expect(route("kacyraho.site", "/sitemap.xml")).toEqual({
      type: "rewrite",
      pathname: "/site/sitemap.xml",
    });
  });

  it("passes Next and hub assets through", () => {
    expect(route("kacyraho.site", "/_next/static/chunk.js")).toEqual({
      type: "next",
    });
    expect(route("kacyraho.site", "/hub/cover.webp")).toEqual({
      type: "next",
    });
  });

  it("passes studio and media through on the site host", () => {
    for (const pathname of [
      "/studio",
      "/studio/",
      "/studio/login",
      "/studio/api/auth/get-session",
      "/media/example.webp",
    ]) {
      expect(route("kacyraho.site", pathname)).toEqual({ type: "next" });
    }
  });

  it("does not let encoded paths trigger legacy redirects", () => {
    const encoded = route("kacyraho.site", "/%72ooms");
    expect(encoded.type).toBe("rewrite");
    if (encoded.type === "rewrite") {
      expect(encoded.pathname).toMatch(/^\/site\//);
      expect(encoded.pathname).not.toContain("play");
    }

    expect(route("kacyraho.site", "/%2e%2e/api")).toEqual({
      type: "notFound",
    });
    expect(route("kacyraho.site", "/rooms%2F..%2Fapi")).toEqual({
      type: "notFound",
    });
    expect(route("kacyraho.site", "//rooms")).toEqual({ type: "notFound" });
  });
});

describe("play host routing", () => {
  it("blocks studio and media on the play host", () => {
    for (const pathname of [
      "/studio",
      "/studio/login",
      "/studio/api/auth/get-session",
      "/media/example.webp",
    ]) {
      expect(route("play.kacyraho.site", pathname)).toEqual({
        type: "notFound",
      });
    }
  });

  it("keeps all existing game paths", () => {
    for (const pathname of [
      "/",
      "/rooms",
      "/rooms/ABCD",
      "/games/abc",
      "/enter",
      "/register",
      "/api/auth/get-session",
    ]) {
      expect(route("play.kacyraho.site", pathname)).toEqual({ type: "next" });
    }
  });

  it("redirects /site paths back to the personal site", () => {
    expect(route("play.kacyraho.site", "/site")).toEqual({
      type: "redirect",
      location: "https://kacyraho.site/",
      status: 308,
    });
    expect(route("play.kacyraho.site", "/site/projects", "?x=1")).toEqual({
      type: "redirect",
      location: "https://kacyraho.site/projects?x=1",
      status: 308,
    });
  });

  it("preserves the old trailing-slash behavior on play", () => {
    expect(route("play.kacyraho.site", "/rooms/", "?x=1")).toEqual({
      type: "redirect",
      location: "https://play.kacyraho.site/rooms?x=1",
      status: 308,
    });
    expect(route("play.kacyraho.site", "/games/example/")).toEqual({
      type: "redirect",
      location: "https://play.kacyraho.site/games/example",
      status: 308,
    });
    expect(route("play.kacyraho.site", "/enter/")).toEqual({
      type: "redirect",
      location: "https://play.kacyraho.site/enter",
      status: 308,
    });
    expect(route("play.kacyraho.site", "/register/")).toEqual({
      type: "redirect",
      location: "https://play.kacyraho.site/register",
      status: 308,
    });
    expect(route("play.kacyraho.site", "/api/")).toEqual({
      type: "redirect",
      location: "https://play.kacyraho.site/api",
      status: 308,
    });
    expect(route("play.kacyraho.site", "/api/auth/get-session/")).toEqual({
      type: "redirect",
      location: "https://play.kacyraho.site/api/auth/get-session",
      status: 308,
    });
  });
});

describe("www, loopback, and unknown hosts", () => {
  it("redirects www to the root site and preserves path/query", () => {
    expect(route("www.kacyraho.site", "/")).toEqual({
      type: "redirect",
      location: "https://kacyraho.site/",
      status: 301,
    });
    expect(route("www.kacyraho.site", "/projects", "?x=1")).toEqual({
      type: "redirect",
      location: "https://kacyraho.site/projects?x=1",
      status: 301,
    });
  });

  it("allows loopback health checks to reach the app", () => {
    expect(route("127.0.0.1", "/api/health")).toEqual({ type: "next" });
    expect(route("localhost", "/api/health")).toEqual({ type: "next" });
    expect(route("[::1]", "/api/health")).toEqual({ type: "next" });
  });

  it("rejects unknown hosts", () => {
    expect(route("evil.example", "/")).toEqual({ type: "notFound" });
    expect(route(null, "/")).toEqual({ type: "notFound" });
    expect(route("", "/")).toEqual({ type: "notFound" });
  });
});
