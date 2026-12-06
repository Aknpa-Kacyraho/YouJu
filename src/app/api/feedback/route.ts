import { apiError, apiOk, apiRateLimited } from "@/lib/api";
import { AppError } from "@/lib/errors";
import { assertSameOrigin } from "@/lib/request";
import { withApiLogging } from "@/lib/with-api-logging";
import { requireUser } from "@/platform/auth/guards";
import { createFeedback, findFeedbackReplay } from "@/platform/feedback/service";
import { feedbackCreateSchema } from "@/platform/feedback/schemas";
import {
  consumeRateLimit,
  getClientIp,
} from "@/platform/rate-limit/limiter";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function handlePost(request: Request) {
  try {
    assertSameOrigin(request);
    const length = request.headers.get("content-length");
    if (length !== null && Number(length) > 16_384) {
      throw new AppError("PAYLOAD_TOO_LARGE", 413, "反馈内容过大");
    }

    const current = await requireUser(request.headers);
    const body = feedbackCreateSchema.parse(await request.json());

    // 响应丢失后的重试应直接返回原记录，不消耗提交额度。
    const replay = await findFeedbackReplay(current.user.id, body);
    if (replay) {
      return apiOk({ feedback: replay });
    }

    const perUser = consumeRateLimit(
      body.type === "FUN"
        ? `feedback:fun:user:${current.user.id}`
        : `feedback:create:user:${current.user.id}`,
      body.type === "FUN" ? 20 : 3,
      60 * 60_000,
    );
    if (!perUser.allowed) {
      return apiRateLimited(perUser.retryAfterSeconds, "反馈提交过于频繁");
    }
    const perIp = consumeRateLimit(
      `feedback:create:ip:${getClientIp(request)}`,
      30,
      60 * 60_000,
    );
    if (!perIp.allowed) {
      return apiRateLimited(perIp.retryAfterSeconds, "反馈提交过于频繁");
    }

    const feedback = await createFeedback(current.user.id, body);
    return apiOk({ feedback });
  } catch (error) {
    return apiError(error);
  }
}

export const POST = withApiLogging("/api/feedback", handlePost);
