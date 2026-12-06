import { apiError, apiOk, apiRateLimited } from "@/lib/api";
import { requireAdmin } from "@/platform/auth/guards";
import { feedbackListSchema } from "@/platform/feedback/schemas";
import {
  getFunFeedbackSummary,
  listFeedback,
} from "@/platform/feedback/service";
import { consumeRateLimit } from "@/platform/rate-limit/limiter";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const current = await requireAdmin(request.headers);
    const limit = consumeRateLimit(
      `admin:feedback:list:${current.user.id}`,
      60,
      60_000,
    );
    if (!limit.allowed) {
      return apiRateLimited(limit.retryAfterSeconds);
    }

    const url = new URL(request.url);
    const query = feedbackListSchema.parse({
      limit: url.searchParams.get("limit") ?? undefined,
      cursor: url.searchParams.get("cursor") ?? undefined,
    });
    const [page, summary] = await Promise.all([
      listFeedback(query),
      getFunFeedbackSummary(),
    ]);
    return apiOk({ ...page, summary });
  } catch (error) {
    return apiError(error);
  }
}
