import { z } from "zod";

import { apiError, apiOk, apiRateLimited } from "@/lib/api";
import { AppError } from "@/lib/errors";
import { withApiLogging } from "@/lib/with-api-logging";
import {
  exchangeAuthorizationCode,
  isAllowedRedirectUri,
  STARFALL_CLIENT_ID,
} from "@/platform/integrations/starfall";
import {
  consumeRateLimit,
  getClientIp,
} from "@/platform/rate-limit/limiter";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const exchangeSchema = z.object({
  grant_type: z.literal("authorization_code"),
  client_id: z.literal(STARFALL_CLIENT_ID),
  client_secret: z.string().min(16).max(256),
  code: z.string().min(20).max(256),
  redirect_uri: z.string().url(),
  code_verifier: z.string().min(43).max(256),
});

async function handlePost(request: Request) {
  try {
    const length = request.headers.get("content-length");
    if (length !== null && Number(length) > 8_192) {
      throw new AppError("PAYLOAD_TOO_LARGE", 413, "请求内容过大");
    }
    const perIp = consumeRateLimit(
      `integration:starfall:exchange:ip:${getClientIp(request)}`,
      20,
      60_000,
    );
    if (!perIp.allowed) {
      return apiRateLimited(perIp.retryAfterSeconds, "兑换请求过于频繁");
    }

    const body = exchangeSchema.parse(await request.json());
    if (!isAllowedRedirectUri(body.redirect_uri)) {
      throw new AppError("INVALID_GRANT", 401, "授权码无效或已过期");
    }

    const result = await exchangeAuthorizationCode({
      code: body.code,
      codeVerifier: body.code_verifier,
      redirectUri: body.redirect_uri,
      clientSecret: body.client_secret,
    });
    if (!result) {
      throw new AppError("INVALID_GRANT", 401, "授权码无效或已过期");
    }

    return apiOk({
      user_id: result.userId,
      display_name: result.name,
      provider: "youju",
    });
  } catch (error) {
    return apiError(error);
  }
}

export const POST = withApiLogging(
  "/api/integrations/starfall/exchange",
  handlePost,
);
