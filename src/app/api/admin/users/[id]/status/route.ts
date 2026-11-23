import { apiError, apiOk } from "@/lib/api";
import { AppError } from "@/lib/errors";
import { assertSameOrigin } from "@/lib/request";
import { requireAdmin } from "@/platform/auth/guards";
import { userStatusSchema } from "@/platform/auth/schemas";
import { writeAdminAudit } from "@/platform/audit/log";
import { prisma } from "@/platform/db/client";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    assertSameOrigin(request);
    const current = await requireAdmin(request.headers);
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

    return apiOk({ userId: id, status: body.status });
  } catch (error) {
    return apiError(error);
  }
}
