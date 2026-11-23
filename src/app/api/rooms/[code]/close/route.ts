import { apiError, apiOk } from "@/lib/api";
import { assertSameOrigin } from "@/lib/request";
import { requireUser } from "@/platform/auth/guards";
import { closeRoom } from "@/platform/rooms/service";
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
    const room = await closeRoom(code, current.user.id);
    return apiOk({ room });
  } catch (error) {
    return apiError(error);
  }
}
