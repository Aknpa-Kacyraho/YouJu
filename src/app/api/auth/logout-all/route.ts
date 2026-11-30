import { apiError, apiOk, apiRateLimited } from "@/lib/api";
import { assertSameOrigin } from "@/lib/request";
import { requireUser } from "@/platform/auth/guards";
import { withApiLogging } from "@/lib/with-api-logging";
import { revokeUserSessions } from "@/platform/auth/session-revocation";
import { consumeRateLimit } from "@/platform/rate-limit/limiter";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function handlePost(request: Request) {
  try {
    assertSameOrigin(request);
    const current = await requireUser(request.headers);
    const limit = consumeRateLimit(
      `auth:logout-all:${current.user.id}`,
      10,
      60_000,
    );
    if (!limit.allowed) {
      return apiRateLimited(limit.retryAfterSeconds);
    }

    const result = await revokeUserSessions({ userId: current.user.id });

    return apiOk({ revokedSessions: result.revokedSessions });
  } catch (error) {
    return apiError(error);
  }
}

export const POST = withApiLogging("/api/auth/logout-all", handlePost);
