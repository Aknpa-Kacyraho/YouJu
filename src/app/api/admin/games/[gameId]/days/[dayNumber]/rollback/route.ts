import { apiError, apiOk, apiRateLimited } from "@/lib/api";
import { assertSameOrigin } from "@/lib/request";
import { withApiLogging } from "@/lib/with-api-logging";
import { requireAdmin } from "@/platform/auth/guards";
import { consumeRateLimit } from "@/platform/rate-limit/limiter";
import { rollbackDay } from "@/platform/persistent/settlement/rollback";
import {
  adminDayNumberSchema,
  adminGameIdSchema,
  assertAdminGamePayloadSize,
  rollbackDaySchema,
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
      `admin:games:rollback:${current.user.id}:${gameId}`,
      5,
      60_000,
    );
    if (!limit.allowed) {
      return apiRateLimited(limit.retryAfterSeconds);
    }

    const body = rollbackDaySchema.parse(await request.json());
    const rollback = await rollbackDay({
      gameId,
      dayNumber: parsedDay,
      adminId: current.user.id,
      reason: body.reason,
    });
    return apiOk({ rollback });
  } catch (error) {
    return apiError(error);
  }
}

export const POST = withApiLogging<{
  params: Promise<{ gameId: string; dayNumber: string }>;
}>("/api/admin/games/[gameId]/days/[dayNumber]/rollback", handlePost);
