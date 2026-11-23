import { apiError, apiOk } from "@/lib/api";
import { AppError } from "@/lib/errors";
import { assertSameOrigin } from "@/lib/request";
import { requireAdmin } from "@/platform/auth/guards";
import { ROLE } from "@/platform/auth/constants";
import { userRoleSchema } from "@/platform/auth/schemas";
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
    const body = userRoleSchema.parse(await request.json());

    const target = await prisma.user.findUnique({
      where: { id },
      select: { id: true, role: true },
    });
    if (!target) {
      throw new AppError("NOT_FOUND", 404, "用户不存在");
    }

    if (
      target.role === ROLE.ADMIN &&
      body.role !== ROLE.ADMIN
    ) {
      const adminCount = await prisma.user.count({ where: { role: ROLE.ADMIN } });
      if (adminCount <= 1) {
        throw new AppError("CONFLICT", 409, "不能移除最后一个管理员");
      }
      if (id === current.user.id) {
        throw new AppError("CONFLICT", 409, "不能移除自己的管理员角色");
      }
    }

    await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id },
        data: { role: body.role },
      });

      await writeAdminAudit(
        {
          actorId: current.user.id,
          action: "USER_ROLE_CHANGED",
          targetType: "User",
          targetId: id,
          detail: { from: target.role, to: body.role },
        },
        tx,
      );
    });

    return apiOk({ userId: id, role: body.role });
  } catch (error) {
    return apiError(error);
  }
}
