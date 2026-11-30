import { apiError, apiOk, apiRateLimited } from "@/lib/api";
import { assertSameOrigin } from "@/lib/request";
import { withApiLogging } from "@/lib/with-api-logging";
import { requireAdmin } from "@/platform/auth/guards";
import { revokeAllSessionsSchema } from "@/platform/auth/schemas";
import { revokeAllSessions } from "@/platform/auth/session-revocation";
import { consumeRateLimit } from "@/platform/rate-limit/limiter";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function handlePost(request: Request) {
  try {
    assertSameOrigin(request);
    const current = await requireAdmin(request.headers);
    const limit = consumeRateLimit(
      `admin:security:revoke-all:${current.user.id}`,
      1,
      5 * 60_000,
    );
    if (!limit.allowed) {
      return apiRateLimited(limit.retryAfterSeconds, "全量撤销过于频繁");
    }

    revokeAllSessionsSchema.parse(await request.json());

    const result = await revokeAllSessions({
      actorId: current.user.id,
      audit: "ALL_SESSIONS_REVOKED",
    });

    return apiOk({ revokedSessions: result.revokedSessions });
  } catch (error) {
    return apiError(error);
  }
}

export const POST = withApiLogging(
  "/api/admin/security/revoke-all-sessions",
  handlePost,
);
