export interface HostRoutingConfig {
  siteHost: string;
  playHost: string;
  wwwHost: string;
  siteOrigin: string;
  playOrigin: string;
}

export interface HostRoutingInput {
  host: string | null;
  pathname: string;
  search?: string;
}

export type HostRouteDecision =
  | { type: "next" }
  | { type: "rewrite"; pathname: string }
  | { type: "redirect"; location: string; status: 301 | 308 }
  | { type: "notFound" };

interface PreparedPath {
  raw: string;
  decoded: string;
  hadTrailingSlash: boolean;
}

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "::1"]);

function stripPort(host: string): string {
  if (host === "::1") return host;
  if (host.startsWith("[")) {
    const end = host.indexOf("]");
    if (end === -1) return host;
    return host.slice(1, end);
  }

  const lastColon = host.lastIndexOf(":");
  if (lastColon === -1) return host;
  const suffix = host.slice(lastColon + 1);
  if (!/^\d+$/.test(suffix)) return host;
  return host.slice(0, lastColon);
}

export function normalizeHost(rawHost: string | null | undefined): string | null {
  if (!rawHost) return null;

  let value = rawHost.trim().toLowerCase();
  if (!value || /[\s/\\@]/.test(value)) return null;

  value = stripPort(value);
  value = value.replace(/\.+$/, "");

  if (!value) return null;
  if (value === "::1") return value;
  if (value.includes(":")) return null;
  if (!/^[a-z0-9.-]+$/.test(value)) return null;
  return value;
}

function preparePath(pathname: string): PreparedPath | null {
  if (!pathname.startsWith("/")) return null;
  if (pathname.startsWith("//")) return null;
  if (pathname.includes("\\") || pathname.includes("\0")) return null;
  if (/%2f|%5c|%00|%2e/i.test(pathname)) return null;

  let decoded: string;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return null;
  }

  if (decoded.includes("\\") || decoded.includes("\0")) return null;
  if (decoded.split("/").some((segment) => segment === "..")) return null;

  const normalize = (value: string): string => {
    const collapsed = value.replace(/\/+/g, "/");
    if (collapsed.length > 1) return collapsed.replace(/\/+$/, "");
    return collapsed || "/";
  };

  return {
    raw: normalize(pathname),
    decoded: normalize(decoded),
    hadTrailingSlash: pathname.length > 1 && pathname.endsWith("/"),
  };
}

function isApiPath(path: PreparedPath): boolean {
  return (
    path.decoded === "/api" ||
    path.decoded.startsWith("/api/") ||
    path.raw === "/api" ||
    path.raw.startsWith("/api/")
  );
}

function isLegacyPlayPath(pathname: string): boolean {
  return (
    pathname === "/rooms" ||
    pathname.startsWith("/rooms/") ||
    pathname === "/enter" ||
    pathname === "/register"
  );
}

function isSiteMetadataPath(pathname: string): boolean {
  return (
    pathname === "/site/icon.png" ||
    pathname === "/site/robots.txt" ||
    pathname === "/site/sitemap.xml"
  );
}

function isStudioPath(pathname: string): boolean {
  return pathname === "/studio" || pathname.startsWith("/studio/");
}

function isMediaPath(pathname: string): boolean {
  return pathname === "/media" || pathname.startsWith("/media/");
}

function redirect(
  location: string,
  status: 301 | 308,
): HostRouteDecision {
  return { type: "redirect", location, status };
}

function resolveSitePath(
  path: PreparedPath,
  search: string,
  config: HostRoutingConfig,
): HostRouteDecision {
  if (isApiPath(path)) return { type: "notFound" };
  if (path.raw.startsWith("/_next/") || path.raw.startsWith("/hub/")) {
    return { type: "next" };
  }
  if (isSiteMetadataPath(path.raw)) return { type: "next" };
  if (isStudioPath(path.raw) || isMediaPath(path.raw)) {
    return { type: "next" };
  }

  if (path.raw === "/favicon.ico") {
    return { type: "rewrite", pathname: "/site/icon.png" };
  }
  if (path.raw === "/robots.txt") {
    return { type: "rewrite", pathname: "/site/robots.txt" };
  }
  if (path.raw === "/sitemap.xml") {
    return { type: "rewrite", pathname: "/site/sitemap.xml" };
  }

  if (path.raw === "/site" || path.raw.startsWith("/site/")) {
    return { type: "notFound" };
  }

  if (isLegacyPlayPath(path.raw)) {
    return redirect(`${config.playOrigin}${path.raw}${search}`, 308);
  }

  if (path.raw === "/games" || path.raw.startsWith("/games/")) {
    return {
      type: "rewrite",
      pathname: path.raw === "/games" ? "/site/games" : `/site${path.raw}`,
    };
  }

  if (path.raw === "/") return { type: "rewrite", pathname: "/site" };
  return { type: "rewrite", pathname: `/site${path.raw}` };
}

function resolvePlayPath(
  path: PreparedPath,
  search: string,
  config: HostRoutingConfig,
): HostRouteDecision {
  if (isStudioPath(path.raw) || isMediaPath(path.raw)) {
    return { type: "notFound" };
  }
  if (path.raw === "/site") {
    return redirect(`${config.siteOrigin}/${search}`, 308);
  }
  if (path.raw.startsWith("/site/")) {
    const sitePath = path.raw.slice("/site".length);
    return redirect(`${config.siteOrigin}${sitePath}${search}`, 308);
  }
  if (path.hadTrailingSlash && path.raw !== "/") {
    return redirect(`${config.playOrigin}${path.raw}${search}`, 308);
  }
  return { type: "next" };
}

export function resolveHostRoute(
  input: HostRoutingInput,
  config: HostRoutingConfig,
): HostRouteDecision {
  const host = normalizeHost(input.host);
  if (!host) return { type: "notFound" };

  const path = preparePath(input.pathname);
  if (!path) return { type: "notFound" };

  const search = input.search ?? "";
  const siteOrigin = config.siteOrigin.replace(/\/+$/, "");
  const playOrigin = config.playOrigin.replace(/\/+$/, "");
  const normalizedConfig: HostRoutingConfig = {
    ...config,
    siteOrigin,
    playOrigin,
  };

  if (LOOPBACK_HOSTS.has(host)) return { type: "next" };

  if (host === config.wwwHost) {
    return redirect(`${siteOrigin}${path.raw}${search}`, 301);
  }

  if (host === config.playHost || host === "play.localhost") {
    return resolvePlayPath(path, search, normalizedConfig);
  }

  if (host === config.siteHost || host === "site.localhost") {
    return resolveSitePath(path, search, normalizedConfig);
  }

  return { type: "notFound" };
}
