import { apiError, apiOk } from "@/lib/api";
import { assertSameOrigin } from "@/lib/request";
import { requireUser } from "@/platform/auth/guards";
import { prisma } from "@/platform/db/client";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const current = await requireUser(request.headers);
    const result = await prisma.session.deleteMany({
      where: { userId: current.user.id },
    });

    return apiOk({ revokedSessions: result.count });
  } catch (error) {
    return apiError(error);
  }
}
