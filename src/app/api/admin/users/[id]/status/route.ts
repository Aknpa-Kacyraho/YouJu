import { apiError, apiOk, apiRateLimited } from "@/lib/api";
import { AppError } from "@/lib/errors";
import { assertSameOrigin } from "@/lib/request";
import { withApiLogging } from "@/lib/with-api-logging";
import { requireAdmin } from "@/platform/auth/guards";
import { userStatusSchema } from "@/platform/auth/schemas";
import { writeAdminAudit } from "@/platform/audit/log";
import { prisma } from "@/platform/db/client";
import { roomHub } from "@/platform/realtime/room-hub";
import { gameHub } from "@/platform/realtime/game-hub";
import { consumeRateLimit } from "@/platform/rate-limit/limiter";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function handlePost(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    assertSameOrigin(request);
    const current = await requireAdmin(request.headers);
    const limit = consumeRateLimit(
      `admin:users:status:${current.user.id}`,
      10,
      60_000,
    );
    if (!limit.allowed) {
      return apiRateLimited(limit.retryAfterSeconds);
    }

    const { id } = await context.params;
    const body = userStatusSchema.parse(await request.json());

    if (id === current.user.id && body.status !== "ACTIVE") {
      throw new AppError("CONFLICT", 409, "不能封禁自己的账号");
    }

    const target = await prisma.user.findUnique({
      where: { id },
      select: { id: true, status: true },
    });
    if (!target) {
      throw new AppError("NOT_FOUND", 404, "用户不存在");
    }

    await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id },
        data: { status: body.status },
      });

      if (body.status !== "ACTIVE") {
        await tx.session.deleteMany({ where: { userId: id } });
      }

      await writeAdminAudit(
        {
          actorId: current.user.id,
          action: "USER_STATUS_CHANGED",
          targetType: "User",
          targetId: id,
          detail: { from: target.status, to: body.status },
        },
        tx,
      );
    });

    if (body.status !== "ACTIVE") {
      // Session 删除后，同步撤销该用户已建立的全部 SSE 连接。
      roomHub.disconnectUserEverywhere(id);
      gameHub.disconnectUserEverywhere(id);
    }

    return apiOk({ userId: id, status: body.status });
  } catch (error) {
    return apiError(error);
  }
}

export const POST = withApiLogging<{
  params: Promise<{ id: string }>;
}>("/api/admin/users/[id]/status", handlePost);
