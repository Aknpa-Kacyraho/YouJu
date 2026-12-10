import { apiError, apiOk, apiRateLimited } from "@/lib/api";
import { requireUser } from "@/platform/auth/guards";
import { getLeaderboard } from "@/platform/engine/leaderboard";
import { consumeRateLimit } from "@/platform/rate-limit/limiter";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const current = await requireUser(request.headers);
    const limit = consumeRateLimit(
      `leaderboard:view:${current.user.id}`,
      30,
      60_000,
    );
    if (!limit.allowed) {
      return apiRateLimited(limit.retryAfterSeconds);
    }

    return apiOk(await getLeaderboard(current.user.id));
  } catch (error) {
    return apiError(error);
  }
}
