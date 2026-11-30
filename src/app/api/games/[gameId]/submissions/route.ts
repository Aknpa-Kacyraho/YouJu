import { apiError, apiOk, apiRateLimited } from "@/lib/api";
import { assertSameOrigin } from "@/lib/request";
import { withApiLogging } from "@/lib/with-api-logging";
import { requireRegistered } from "@/platform/auth/guards";
import { consumeRateLimit } from "@/platform/rate-limit/limiter";
import { assertPayloadSize } from "@/platform/engine/schemas";
import {
  getOwnSubmissionHistory,
  submitPersistent,
} from "@/platform/persistent/submission-service";
import {
  adminGameIdSchema,
  submitPersistentSchema,
  submissionHistoryQuerySchema,
} from "@/platform/persistent/schemas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function handlePost(
  request: Request,
  context: { params: Promise<{ gameId: string }> },
) {
  try {
    assertSameOrigin(request);
    assertPayloadSize(request);
    const current = await requireRegistered(request.headers);
    const { gameId } = await context.params;
    adminGameIdSchema.parse(gameId);

    const limit = consumeRateLimit(
      `persistent:submission:${current.user.id}:${gameId}`,
      10,
      10_000,
    );
    if (!limit.allowed) {
      return apiRateLimited(limit.retryAfterSeconds, "提交过于频繁");
    }

    const body = submitPersistentSchema.parse(await request.json());
    const submission = await submitPersistent({
      gameId,
      userId: current.user.id,
      dayNumber: body.dayNumber,
      requestId: body.requestId,
      expectedRevision: body.expectedRevision,
      payload: body.payload,
    });

    return apiOk({ submission });
  } catch (error) {
    return apiError(error);
  }
}

export const POST = withApiLogging<{
  params: Promise<{ gameId: string }>;
}>("/api/games/[gameId]/submissions", handlePost);

export async function GET(
  request: Request,
  context: { params: Promise<{ gameId: string }> },
) {
  try {
    const current = await requireRegistered(request.headers);
    const { gameId } = await context.params;
    adminGameIdSchema.parse(gameId);

    const limit = consumeRateLimit(
      `persistent:submission:history:${current.user.id}:${gameId}`,
      60,
      60_000,
    );
    if (!limit.allowed) {
      return apiRateLimited(limit.retryAfterSeconds);
    }

    const url = new URL(request.url);
    const query = submissionHistoryQuerySchema.parse({
      dayNumber: url.searchParams.get("dayNumber") ?? undefined,
      cursor: url.searchParams.get("cursor") ?? undefined,
      limit: url.searchParams.get("limit") ?? undefined,
    });
    const history = await getOwnSubmissionHistory({
      gameId,
      userId: current.user.id,
      dayNumber: query.dayNumber,
      cursor: query.cursor,
      limit: query.limit,
    });
    return apiOk({ history });
  } catch (error) {
    return apiError(error);
  }
}
