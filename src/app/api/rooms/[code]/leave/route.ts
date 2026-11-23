import { apiError, apiOk } from "@/lib/api";
import { assertSameOrigin } from "@/lib/request";
import { requireUser } from "@/platform/auth/guards";
import { leaveRoom } from "@/platform/rooms/service";
import { roomCodeSchema } from "@/platform/rooms/schemas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(
  request: Request,
  context: { params: Promise<{ code: string }> },
) {
  try {
    assertSameOrigin(request);
    const current = await requireUser(request.headers);
    const { code } = await context.params;
    roomCodeSchema.parse(code);
    const result = await leaveRoom(code, current.user.id);
    return apiOk(result);
  } catch (error) {
    return apiError(error);
  }
}
