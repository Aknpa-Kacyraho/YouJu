import { apiError, apiOk, apiRateLimited } from "@/lib/api";
import { requireUser } from "@/platform/auth/guards";
import { consumeRateLimit } from "@/platform/rate-limit/limiter";
import { listGameDefinitions } from "@/games/registry";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const current = await requireUser(request.headers);
    const limit = consumeRateLimit(
      `game:list:${current.user.id}`,
      60,
      60_000,
    );
    if (!limit.allowed) {
      return apiRateLimited(limit.retryAfterSeconds);
    }

    const games = listGameDefinitions()
      .filter(
        (definition) =>
          !definition.meta.tags.includes("internal") &&
          !definition.meta.tags.includes("archived"),
      )
      .map((definition) => definition.meta);

    return apiOk({ games });
  } catch (error) {
    return apiError(error);
  }
}
