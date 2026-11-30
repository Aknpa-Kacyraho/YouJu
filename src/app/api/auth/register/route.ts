import { auth } from "@/platform/auth/auth";
import { registerSchema } from "@/platform/auth/schemas";
import { apiError } from "@/lib/api";
import { logger, safeError } from "@/lib/logger";
import { requestIdFromHeaders } from "@/lib/request-id";
import { withApiLogging } from "@/lib/with-api-logging";
import {
  consumeInvite,
  releaseExpiredReservations,
  releaseInvite,
  reserveInvite,
} from "@/platform/invites/service";
import { consumeRateLimit, getClientIp } from "@/platform/rate-limit/limiter";
import { prisma } from "@/platform/db/client";
import { assertSameOrigin } from "@/lib/request";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function rateLimitResponse(retryAfterSeconds: number): Response {
  return Response.json(
    {
      ok: false,
      error: {
        code: "RATE_LIMITED",
        message: "注册请求过于频繁，请稍后再试",
      },
    },
    {
      status: 429,
      headers: {
        "Cache-Control": "no-store",
        "Retry-After": String(retryAfterSeconds),
      },
    },
  );
}

async function handlePost(request: Request) {
  const requestId = requestIdFromHeaders(request.headers);
  let reservationId: string | undefined;
  let reservedEmail: string | undefined;

  try {
    assertSameOrigin(request);
    const body = registerSchema.parse(await request.json());
    reservedEmail = body.email;
    const ip = getClientIp(request);

    const ipLimit = consumeRateLimit(`register:ip:${ip}`, 10, 60_000);
    if (!ipLimit.allowed) {
      return rateLimitResponse(ipLimit.retryAfterSeconds);
    }

    const emailLimit = consumeRateLimit(
      `register:email:${body.email}`,
      5,
      60_000,
    );
    if (!emailLimit.allowed) {
      return rateLimitResponse(emailLimit.retryAfterSeconds);
    }

    await releaseExpiredReservations();

    const reservation = await reserveInvite(body.inviteCode, body.email);
    reservationId = reservation.redemptionId;

    const signUpResponse = await auth.api.signUpEmail({
      body: {
        email: body.email,
        password: body.password,
        name: body.name,
      },
      headers: request.headers,
      asResponse: true,
    });

    if (!signUpResponse.ok) {
      await releaseInvite(reservationId).catch((error) => {
        logger.error("invite_release_failed", {
          requestId,
          route: "/api/auth/register",
          method: "POST",
          reservationId,
          ...safeError(error),
        });
      });
      return signUpResponse;
    }

    const payload = (await signUpResponse
      .clone()
      .json()
      .catch(() => null)) as { user?: { id?: string } } | null;
    const userId = payload?.user?.id;

    if (userId) {
      await consumeInvite(reservationId, userId).catch((error) => {
        // 用户已经创建，绝不能释放名额；保留 PENDING 记录供审计/对账。
        logger.error("invite_consume_failed", {
          requestId,
          route: "/api/auth/register",
          method: "POST",
          reservationId,
          userId,
          ...safeError(error),
        });
      });
    } else {
      logger.warn("signup_succeeded_without_user_id", {
        requestId,
        route: "/api/auth/register",
        method: "POST",
        reservationId,
      });
    }

    return signUpResponse;
  } catch (error) {
    if (reservationId) {
      const existing = reservedEmail
        ? await prisma.user.findUnique({ where: { email: reservedEmail } })
        : null;

      if (existing) {
        // 用户可能已在 Better Auth 侧创建成功；不释放名额，按消费处理。
        await consumeInvite(reservationId, existing.id).catch((consumeError) => {
          logger.error("invite_consume_failed_after_exception", {
            requestId,
            route: "/api/auth/register",
            method: "POST",
            reservationId,
            userId: existing.id,
            ...safeError(consumeError),
          });
        });
      } else {
        await releaseInvite(reservationId).catch((releaseError) => {
          logger.error("invite_release_failed", {
            requestId,
            route: "/api/auth/register",
            method: "POST",
            reservationId,
            ...safeError(releaseError),
          });
        });
      }
    }

    return apiError(error, {
      requestId,
      route: "/api/auth/register",
      method: "POST",
    });
  }
}

export const POST = withApiLogging("/api/auth/register", handlePost);
