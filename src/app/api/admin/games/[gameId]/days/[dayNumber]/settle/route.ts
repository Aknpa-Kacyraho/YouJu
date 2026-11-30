import { apiError, apiOk, apiRateLimited } from "@/lib/api";
import { assertSameOrigin } from "@/lib/request";
import { withApiLogging } from "@/lib/with-api-logging";
import { requireAdmin } from "@/platform/auth/guards";
import { consumeRateLimit } from "@/platform/rate-limit/limiter";
import { settleDay } from "@/platform/persistent/settlement/settle";
import {
  adminDayNumberSchema,
  adminGameIdSchema,
  assertAdminGamePayloadSize,
  settleDaySchema,
} from "@/platform/persistent/schemas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function handlePost(
  request: Request,
  context: { params: Promise<{ gameId: string; dayNumber: string }> },
) {
  try {
    assertSameOrigin(request);
    assertAdminGamePayloadSize(request);
    const current = await requireAdmin(request.headers);
    const { gameId, dayNumber } = await context.params;
    adminGameIdSchema.parse(gameId);
    const parsedDay = adminDayNumberSchema.parse(dayNumber);

    const limit = consumeRateLimit(
      `admin:games:settle:${current.user.id}:${gameId}`,
      10,
      60_000,
    );
    if (!limit.allowed) {
      return apiRateLimited(limit.retryAfterSeconds);
    }

    const body = settleDaySchema.parse(await request.json());
    const settlement = await settleDay({
      gameId,
      dayNumber: parsedDay,
      adminId: current.user.id,
      settleAttemptId: body.settleAttemptId,
      previewHash: body.previewHash,
    });
    return apiOk({ settlement });
  } catch (error) {
    return apiError(error);
  }
}

export const POST = withApiLogging<{
  params: Promise<{ gameId: string; dayNumber: string }>;
}>("/api/admin/games/[gameId]/days/[dayNumber]/settle", handlePost);
