import { apiError } from "./api";
import { logger } from "./logger";
import { requestIdFromHeaders } from "./request-id";

export type ApiRouteHandler<Context = unknown> = (
  request: Request,
  context?: Context,
) => Promise<Response> | Response;

type RequiredApiRouteHandler<Context> = (
  request: Request,
  context: Context,
) => Promise<Response> | Response;

/**
 * 只记录请求完成摘要；不读取/缓冲/重建 Response，不记录 body 或错误详情。
 * 未捕获异常交给 apiError 记录一次详情，wrapper 只记 http_request 摘要。
 */
export function withApiLogging<Context = unknown>(
  route: string,
  handler: RequiredApiRouteHandler<Context>,
): ApiRouteHandler<Context> {
  return async (request, context) => {
    const requestId = requestIdFromHeaders(request.headers);
    const startedAt = performance.now();
    const durationMs = () =>
      Math.round((performance.now() - startedAt) * 10) / 10;

    const logRequest = (status: number) => {
      const level: "info" | "warn" | "error" =
        status >= 500 ? "error" : status >= 400 ? "warn" : "info";
      logger[level]("http_request", {
        requestId,
        route,
        method: request.method,
        status,
        durationMs: durationMs(),
      });
    };

    try {
      const response = await handler(request, context as Context);
      logRequest(response.status);
      return response;
    } catch (error) {
      const response = apiError(error, {
        requestId,
        route,
        method: request.method,
        durationMs: durationMs(),
      });
      logRequest(response.status);
      return response;
    }
  };
}
