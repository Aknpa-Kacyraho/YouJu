import { AppError } from "./errors";

export function getTrustedOrigins(): string[] {
  const configured = (process.env["TRUSTED_ORIGINS"] ?? "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);

  const origins: string[] = [];
  for (const value of [process.env["APP_URL"], ...configured]) {
    if (!value) continue;
    try {
      const origin = new URL(value).origin;
      if (!origins.includes(origin)) origins.push(origin);
    } catch {
      // 非法配置忽略；APP_URL 缺失会在服务启动/请求时明确失败。
    }
  }
  return origins;
}

/**
 * 平台自定义 mutation 的同源校验。
 * Better Auth 自身会校验 Origin；这里覆盖包装端点与管理端点。
 */
export function assertSameOrigin(request: Request): void {
  const allowedOrigins = getTrustedOrigins();
  if (allowedOrigins.length === 0) {
    throw new AppError("INTERNAL", 500, "APP_URL 未配置");
  }

  const origin = request.headers.get("origin");
  if (!origin) {
    throw new AppError("FORBIDDEN", 403, "请求来源不合法");
  }

  let originUrl: URL;
  try {
    originUrl = new URL(origin);
  } catch {
    throw new AppError("FORBIDDEN", 403, "请求来源不合法");
  }

  if (!allowedOrigins.includes(originUrl.origin)) {
    throw new AppError("FORBIDDEN", 403, "请求来源不合法");
  }
}
