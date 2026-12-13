import { z } from "zod";

import { apiError, apiOk, apiRateLimited } from "@/lib/api";
import { AppError } from "@/lib/errors";
import { assertSameOrigin } from "@/lib/request";
import { withApiLogging } from "@/lib/with-api-logging";
import { requireUser } from "@/platform/auth/guards";
import {
  createAuthorizationCode,
  isAllowedRedirectUri,
  isOpaqueState,
  isPkceChallenge,
} from "@/platform/integrations/starfall";
import {
  consumeRateLimit,
  getClientIp,
} from "@/platform/rate-limit/limiter";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const approveSchema = z.object({
  state: z.string().min(16).max(128),
  codeChallenge: z.string().min(43).max(128),
  redirectUri: z.string().url(),
});

async function handlePost(request: Request) {
  try {
    assertSameOrigin(request);
    const length = request.headers.get("content-length");
    if (length !== null && Number(length) > 8_192) {
      throw new AppError("PAYLOAD_TOO_LARGE", 413, "请求内容过大");
    }
    const current = await requireUser(request.headers);
    const body = approveSchema.parse(await request.json());

    if (!isPkceChallenge(body.codeChallenge) || !isOpaqueState(body.state)) {
      throw new AppError("INVALID_AUTHORIZATION_REQUEST", 400, "授权参数无效");
    }
    if (!isAllowedRedirectUri(body.redirectUri)) {
      throw new AppError("INVALID_REDIRECT_URI", 400, "回调地址无效");
    }

    const perUser = consumeRateLimit(
      `integration:starfall:approve:user:${current.user.id}`,
      5,
      60_000,
    );
    if (!perUser.allowed) {
      return apiRateLimited(perUser.retryAfterSeconds, "授权操作过于频繁");
    }
    const perIp = consumeRateLimit(
      `integration:starfall:approve:ip:${getClientIp(request)}`,
      10,
      60_000,
    );
    if (!perIp.allowed) {
      return apiRateLimited(perIp.retryAfterSeconds, "授权操作过于频繁");
    }

    const { code } = await createAuthorizationCode({
      userId: current.user.id,
      codeChallenge: body.codeChallenge,
      redirectUri: body.redirectUri,
    });

    const redirectUrl = new URL(body.redirectUri);
    redirectUrl.searchParams.set("code", code);
    redirectUrl.searchParams.set("state", body.state);

    return apiOk({ redirectUrl: redirectUrl.toString() });
  } catch (error) {
    return apiError(error);
  }
}

export const POST = withApiLogging(
  "/api/integrations/starfall/approve",
  handlePost,
);
