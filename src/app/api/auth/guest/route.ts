import { auth } from "@/platform/auth/auth";
import { guestSchema } from "@/platform/auth/schemas";
import { apiError } from "@/lib/api";
import { consumeRateLimit, getClientIp } from "@/platform/rate-limit/limiter";
import { assertSameOrigin } from "@/lib/request";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const body = guestSchema.parse(await request.json());
    const ip = getClientIp(request);

    const limit = consumeRateLimit(`guest:ip:${ip}`, 5, 60 * 60_000);
    if (!limit.allowed) {
      return Response.json(
        {
          ok: false,
          error: {
            code: "RATE_LIMITED",
            message: "游客创建过于频繁，请稍后再试",
          },
        },
        {
          status: 429,
          headers: {
            "Cache-Control": "no-store",
            "Retry-After": String(limit.retryAfterSeconds),
          },
        },
      );
    }

    const signInResponse = await auth.api.signInAnonymous({
      headers: request.headers,
      asResponse: true,
    });

    if (!signInResponse.ok) {
      return signInResponse;
    }

    const payload = (await signInResponse
      .clone()
      .json()
      .catch(() => null)) as {
      user?: Record<string, unknown> & { id?: string; name?: string };
    } | null;

    const setCookies =
      typeof signInResponse.headers.getSetCookie === "function"
        ? signInResponse.headers.getSetCookie()
        : [];

    const cookieHeader = setCookies
      .map((cookie) => cookie.split(";")[0])
      .filter(Boolean)
      .join("; ");

    if (cookieHeader) {
      await auth.api
        .updateUser({
          body: { name: body.name },
          headers: new Headers({ cookie: cookieHeader }),
        })
        .catch((error) => {
          // 昵称更新失败不丢弃已创建的游客 Session；客户端可重试 update-user。
          console.error("guest_name_update_failed", error);
        });
    }

    const headers = new Headers({
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    });
    for (const cookie of setCookies) {
      headers.append("Set-Cookie", cookie);
    }

    return new Response(
      JSON.stringify({
        ok: true,
        data: {
          user: payload?.user
            ? { ...payload.user, name: body.name }
            : { name: body.name, isAnonymous: true },
        },
      }),
      { status: 200, headers },
    );
  } catch (error) {
    return apiError(error);
  }
}
