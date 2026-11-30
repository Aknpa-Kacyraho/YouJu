import { ZodError } from "zod";
import { isAppError } from "./errors";
import { logger, safeError } from "./logger";

export interface ApiSuccess<T> {
  ok: true;
  data: T;
}

export interface ApiFailure {
  ok: false;
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}

export interface ApiErrorContext {
  requestId?: string | null;
  route?: string;
  method?: string;
  durationMs?: number;
}

export function apiOk<T>(data: T, init?: ResponseInit): Response {
  return Response.json(
    { ok: true, data } satisfies ApiSuccess<T>,
    {
      ...init,
      headers: {
        "Cache-Control": "no-store",
        ...init?.headers,
      },
    },
  );
}

export function apiRateLimited(
  retryAfterSeconds: number,
  message = "请求过于频繁，请稍后再试",
): Response {
  return Response.json(
    {
      ok: false,
      error: { code: "RATE_LIMITED", message },
    } satisfies ApiFailure,
    {
      status: 429,
      headers: {
        "Cache-Control": "no-store",
        "Retry-After": String(retryAfterSeconds),
      },
    },
  );
}

export function apiError(
  error: unknown,
  context: ApiErrorContext = {},
): Response {
  if (isAppError(error)) {
    return Response.json(
      {
        ok: false,
        error: {
          code: error.code,
          message: error.message,
          ...(error.details === undefined ? {} : { details: error.details }),
        },
      } satisfies ApiFailure,
      {
        status: error.status,
        headers: { "Cache-Control": "no-store" },
      },
    );
  }

  if (error instanceof ZodError) {
    return Response.json(
      {
        ok: false,
        error: {
          code: "VALIDATION_FAILED",
          message: "请求参数不合法",
        },
      } satisfies ApiFailure,
      {
        status: 400,
        headers: { "Cache-Control": "no-store" },
      },
    );
  }

  if (error instanceof SyntaxError) {
    return Response.json(
      {
        ok: false,
        error: {
          code: "VALIDATION_FAILED",
          message: "请求体不是合法 JSON",
        },
      } satisfies ApiFailure,
      {
        status: 400,
        headers: { "Cache-Control": "no-store" },
      },
    );
  }

  // 未预期错误不把内部细节返回客户端。
  logger.error("unhandled_api_error", {
    ...context,
    ...safeError(error),
    status: 500,
    errorCode: "INTERNAL",
  });
  return Response.json(
    {
      ok: false,
      error: { code: "INTERNAL", message: "服务器暂时无法处理该请求" },
    } satisfies ApiFailure,
    {
      status: 500,
      headers: { "Cache-Control": "no-store" },
    },
  );
}
