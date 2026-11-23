import { apiError, apiOk } from "@/lib/api";
import { assertSameOrigin } from "@/lib/request";
import { requireAdmin } from "@/platform/auth/guards";
import { revokeAllSessionsSchema } from "@/platform/auth/schemas";
import { writeAdminAudit } from "@/platform/audit/log";
import { prisma } from "@/platform/db/client";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const current = await requireAdmin(request.headers);
    revokeAllSessionsSchema.parse(await request.json());

    const count = await prisma.$transaction(async (tx) => {
      const result = await tx.session.deleteMany();
      await writeAdminAudit(
        {
          actorId: current.user.id,
          action: "ALL_SESSIONS_REVOKED",
          targetType: "Session",
          detail: { revokedSessions: result.count },
        },
        tx,
      );
      return result.count;
    });

    return apiOk({ revokedSessions: count });
  } catch (error) {
    return apiError(error);
  }
}
