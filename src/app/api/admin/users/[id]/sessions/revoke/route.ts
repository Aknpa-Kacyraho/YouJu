import { apiError, apiOk } from "@/lib/api";
import { AppError } from "@/lib/errors";
import { assertSameOrigin } from "@/lib/request";
import { requireAdmin } from "@/platform/auth/guards";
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

    const target = await prisma.user.findUnique({
      where: { id },
      select: { id: true },
    });
    if (!target) {
      throw new AppError("NOT_FOUND", 404, "用户不存在");
    }

    const result = await prisma.$transaction(async (tx) => {
      const deleted = await tx.session.deleteMany({ where: { userId: id } });
      await writeAdminAudit(
        {
          actorId: current.user.id,
          action: "USER_SESSIONS_REVOKED",
          targetType: "User",
          targetId: id,
          detail: { revokedSessions: deleted.count },
        },
        tx,
      );
      return deleted.count;
    });

    return apiOk({ userId: id, revokedSessions: result });
  } catch (error) {
    return apiError(error);
  }
}
