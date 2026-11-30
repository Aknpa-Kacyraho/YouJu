import { apiError, apiOk, apiRateLimited } from "@/lib/api";
import { AppError } from "@/lib/errors";
import { assertSameOrigin } from "@/lib/request";
import { withApiLogging } from "@/lib/with-api-logging";
import { requireAdmin } from "@/platform/auth/guards";
import { revokeUserSessions } from "@/platform/auth/session-revocation";
import { prisma } from "@/platform/db/client";
import { consumeRateLimit } from "@/platform/rate-limit/limiter";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function handlePost(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    assertSameOrigin(request);
    const current = await requireAdmin(request.headers);
    const limit = consumeRateLimit(
      `admin:users:sessions:revoke:${current.user.id}`,
      20,
      60_000,
    );
    if (!limit.allowed) {
      return apiRateLimited(limit.retryAfterSeconds);
    }

    const { id } = await context.params;

    const target = await prisma.user.findUnique({
      where: { id },
      select: { id: true },
    });
    if (!target) {
      throw new AppError("NOT_FOUND", 404, "用户不存在");
    }

    const result = await revokeUserSessions({
      userId: id,
      actorId: current.user.id,
      audit: "USER_SESSIONS_REVOKED",
    });

    return apiOk({ userId: id, revokedSessions: result.revokedSessions });
  } catch (error) {
    return apiError(error);
  }
}

export const POST = withApiLogging<{
  params: Promise<{ id: string }>;
}>("/api/admin/users/[id]/sessions/revoke", handlePost);
