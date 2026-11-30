import { NextResponse, type NextRequest } from "next/server";
import {
  normalizeHost,
  resolveHostRoute,
  type HostRoutingConfig,
} from "@/lib/host-routing";
import { newRequestId } from "@/lib/request-id";

function hostFromEnv(name: string, fallback: string): string {
  return normalizeHost(process.env[name]) ?? fallback;
}

const siteHost = hostFromEnv("SITE_HOST", "kacyraho.site");
const playHost = hostFromEnv("PLAY_HOST", "play.kacyraho.site");
const wwwHost = hostFromEnv("WWW_HOST", "www.kacyraho.site");

const routingConfig: HostRoutingConfig = {
  siteHost,
  playHost,
  wwwHost,
  siteOrigin: process.env.SITE_ORIGIN ?? `https://${siteHost}`,
  playOrigin: process.env.PLAY_ORIGIN ?? `https://${playHost}`,
};

function notFoundResponse(): Response {
  return new Response("Not Found", {
    status: 404,
    headers: {
      "Cache-Control": "no-store",
      "Content-Type": "text/plain; charset=utf-8",
      "X-Robots-Tag": "noindex",
    },
  });
}

function withRequestId(response: Response, requestId: string): Response {
  response.headers.set("x-request-id", requestId);
  return response;
}

export function proxy(request: NextRequest): NextResponse | Response {
  // 默认不信任客户端传入的 x-request-id；每个请求重新生成。
  const requestId = newRequestId();
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-request-id", requestId);

  const decision = resolveHostRoute(
    {
      host: request.headers.get("host"),
      pathname: request.nextUrl.pathname,
      search: request.nextUrl.search,
    },
    routingConfig,
  );

  switch (decision.type) {
    case "next":
      return withRequestId(
        NextResponse.next({ request: { headers: requestHeaders } }),
        requestId,
      );
    case "rewrite": {
      const url = request.nextUrl.clone();
      url.pathname = decision.pathname;
      return withRequestId(
        NextResponse.rewrite(url, { request: { headers: requestHeaders } }),
        requestId,
      );
    }
    case "redirect":
      return withRequestId(
        NextResponse.redirect(decision.location, decision.status),
        requestId,
      );
    case "notFound":
      return withRequestId(notFoundResponse(), requestId);
  }
}

export const config = {
  // Host routing 需要覆盖页面、API 与 metadata；只跳过 Next 内部资源。
  matcher: ["/((?!_next/).*)"],
};
