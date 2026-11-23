import { apiError, apiOk } from "@/lib/api";
import { getCurrentSession } from "@/platform/auth/guards";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const current = await getCurrentSession(request.headers);
    if (!current) {
      return Response.json(
        {
          ok: false,
          error: { code: "UNAUTHENTICATED", message: "请先登录" },
        },
        { status: 401, headers: { "Cache-Control": "no-store" } },
      );
    }

    return apiOk({ user: current.user });
  } catch (error) {
    return apiError(error);
  }
}
