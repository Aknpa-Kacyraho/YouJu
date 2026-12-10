import { auth } from "@/platform/auth/auth";
import { guestSchema } from "@/platform/auth/schemas";
import { apiError } from "@/lib/api";
import { logger, safeError } from "@/lib/logger";
import { requestIdFromHeaders } from "@/lib/request-id";
import { withApiLogging } from "@/lib/with-api-logging";
import { consumeRateLimit, getClientIp } from "@/platform/rate-limit/limiter";
import { assertSameOrigin } from "@/lib/request";
import {
  limitGuestSession,
  limitGuestSessionsForUser,
  shortenGuestCookie,
} from "@/platform/auth/guest-session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NAME_UPDATE_ATTEMPTS = 2;

function parseCookieNames(setCookies: string[]): string | undefined {
  const names = setCookies
    .map((cookie) => cookie.split("=")[0]?.trim())
    .filter((name): name is string => Boolean(name));
  return names.length > 0 ? names.join(",") : undefined;
}

function getAppHost(): string | undefined {
  const appUrl = process.env["APP_URL"];
  if (!appUrl) return undefined;
  try {
    return new URL(appUrl).host || undefined;
  } catch {
    return undefined;
  }
}

function getDeploymentVersion(): string | undefined {
  const raw = process.env["APP_VERSION"] ?? process.env["GIT_COMMIT_SHA"];
  const version = raw?.trim();
  return version ? version : undefined;
}

function isAnonymousUser(user: unknown): boolean {
  return Boolean(
    user &&
      typeof user === "object" &&
      (user as { isAnonymous?: unknown }).isAnonymous === true,
  );
}

/**
 * 同一浏览器已经有游客 Session 时复用它，而不是再创建一个匿名 User。
 * 这是阻止“同一个人连续创建多个游客占座”的第一道防线；换浏览器、
 * 清 Cookie 或无痕模式仍可创建新游客，由房主移出成员兜底。
 */
async function findReusableGuest(
  headers: Headers,
): Promise<{ user: Record<string, unknown> } | null> {
  try {
    const session = await auth.api.getSession({ headers });
    if (!session || !isAnonymousUser(session.user)) return null;
    return { user: session.user as unknown as Record<string, unknown> };
  } catch {
    return null;
  }
}

/**
 * updateUser 失败最多重试一次；仍失败时返回最后一次错误，由调用方决定响应。
 */
async function tryUpdateGuestName(
  headers: Headers,
  name: string,
): Promise<{ ok: true } | { ok: false; error: unknown }> {
  let lastError: unknown;
  for (let attempt = 0; attempt < NAME_UPDATE_ATTEMPTS; attempt += 1) {
    try {
      await auth.api.updateUser({ body: { name }, headers });
      return { ok: true };
    } catch (error) {
      lastError = error;
    }
  }
  return { ok: false, error: lastError };
}

/**
 * 更新失败时从 Session 读取数据库实际昵称；读不到时由调用方回退到
 * signInAnonymous 返回的初始昵称，绝不回退到本次提交的昵称。
 */
async function resolveActualGuestName(
  headers: Headers,
): Promise<string | undefined> {
  try {
    const session = await auth.api.getSession({ headers });
    return typeof session?.user?.name === "string"
      ? session.user.name
      : undefined;
  } catch {
    return undefined;
  }
}

async function handlePost(request: Request) {
  const requestId = requestIdFromHeaders(request.headers);
  try {
    assertSameOrigin(request);
    const body = guestSchema.parse(await request.json());
    const ip = getClientIp(request);

    const limit = consumeRateLimit(`guest:ip:${ip}`, 5, 60 * 60_000);
    if (!limit.allowed) {
      return Response.json(
        {
          ok: false,
          error: {
            code: "RATE_LIMITED",
            message: "游客创建过于频繁，请稍后再试",
          },
        },
        {
          status: 429,
          headers: {
            "Cache-Control": "no-store",
            "Retry-After": String(limit.retryAfterSeconds),
          },
        },
      );
    }

    const reusableGuest = await findReusableGuest(request.headers);
    if (reusableGuest) {
      const updateResult = await tryUpdateGuestName(request.headers, body.name);
      if (typeof reusableGuest.user.id === "string") {
        await limitGuestSessionsForUser(reusableGuest.user.id).catch(() => {});
      }
      const user = updateResult.ok
        ? { ...reusableGuest.user, name: body.name }
        : reusableGuest.user;
      return Response.json(
        {
          ok: true,
          data: {
            user,
            nameUpdated: updateResult.ok,
            reused: true,
          },
        },
        {
          headers: {
            "Content-Type": "application/json",
            "Cache-Control": "no-store",
          },
        },
      );
    }

    const signInResponse = await auth.api.signInAnonymous({
      headers: request.headers,
      asResponse: true,
    });

    if (!signInResponse.ok) {
      return signInResponse;
    }

    const payload = (await signInResponse
      .clone()
      .json()
      .catch(() => null)) as {
      token?: string;
      user?: Record<string, unknown> & { id?: string; name?: string };
    } | null;

    const setCookies = (
      typeof signInResponse.headers.getSetCookie === "function"
        ? signInResponse.headers.getSetCookie()
        : []
    ).map((cookie) => shortenGuestCookie(cookie));

    const cookieHeader = setCookies
      .map((cookie) => cookie.split(";")[0])
      .filter(Boolean)
      .join("; ");

    let nameUpdated = false;
    let resolvedName = payload?.user?.name;

    if (!cookieHeader) {
      logger.error("guest_name_update_failed", {
        requestId,
        route: "/api/auth/guest",
        method: "POST",
        count: 0,
        cookiePresent: false,
        cookieName: parseCookieNames(setCookies),
        appHost: getAppHost(),
        appVersion: getDeploymentVersion(),
        reason: "missing_session_cookie",
      });
    } else {
      // 复用原始请求头（保留 Origin/Host 等上下文），只把旧 Cookie 换成
      // signInAnonymous 刚签发的新 Session Cookie。
      const updateHeaders = new Headers(request.headers);
      updateHeaders.set("cookie", cookieHeader);

      const updateResult = await tryUpdateGuestName(updateHeaders, body.name);
      if (updateResult.ok) {
        nameUpdated = true;
        resolvedName = body.name;
      } else {
        resolvedName =
          (await resolveActualGuestName(updateHeaders)) ?? resolvedName;
        // 只记录 Cookie 名称/是否存在、APP_URL host、部署版本与安全错误字段；
        // 不记录 Cookie 值/长度、原始请求头、IP、邮箱、昵称。
        logger.error("guest_name_update_failed", {
          requestId,
          route: "/api/auth/guest",
          method: "POST",
          count: NAME_UPDATE_ATTEMPTS,
          cookiePresent: true,
          cookieName: parseCookieNames(setCookies),
          appHost: getAppHost(),
          appVersion: getDeploymentVersion(),
          reason: "update_failed",
          ...safeError(updateResult.error),
        });
      }
    }

    // updateUser 可能刷新 Session 过期时间；必须在改名之后再压回 24 小时。
    if (payload?.token && payload.user?.id) {
      try {
        await limitGuestSession(payload.token, payload.user.id);
      } catch (error) {
        logger.warn("guest_session_shorten_failed", {
          requestId,
          route: "/api/auth/guest",
          method: "POST",
          ...safeError(error),
        });
      }
    }

    const responseUser: Record<string, unknown> = payload?.user
      ? { ...payload.user }
      : { isAnonymous: true };

    if (nameUpdated) {
      responseUser.name = body.name;
    } else if (resolvedName) {
      responseUser.name = resolvedName;
    }

    const headers = new Headers({
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    });
    for (const cookie of setCookies) {
      headers.append("Set-Cookie", cookie);
    }

    return new Response(
      JSON.stringify({
        ok: true,
        data: {
          user: responseUser,
          nameUpdated,
        },
      }),
      { status: 200, headers },
    );
  } catch (error) {
    return apiError(error, {
      requestId,
      route: "/api/auth/guest",
      method: "POST",
    });
  }
}

export const POST = withApiLogging("/api/auth/guest", handlePost);
