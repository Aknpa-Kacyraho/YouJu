import { apiError, apiOk, apiRateLimited } from "@/lib/api";
import { assertSameOrigin } from "@/lib/request";
import { withApiLogging } from "@/lib/with-api-logging";
import { requireUser } from "@/platform/auth/guards";
import { consumeRateLimit } from "@/platform/rate-limit/limiter";
import { createAuctionPractice } from "@/platform/engine/practice";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function handlePost(request: Request) {
  try {
    assertSameOrigin(request);
    const current = await requireUser(request.headers);
    const limit = consumeRateLimit(
      `practice:auction:${current.user.id}`,
      5,
      60_000,
    );
    if (!limit.allowed) {
      return apiRateLimited(limit.retryAfterSeconds, "练习局创建过于频繁");
    }

    const result = await createAuctionPractice(current.user.id);
    return apiOk(result);
  } catch (error) {
    return apiError(error);
  }
}

export const POST = withApiLogging("/api/practice/auction", handlePost);
