/**
 * 解析真实客户端地址。
 *
 * 生产环境只有 Caddy 能访问 Node 进程（容器端口未发布），Caddy 会把真实客户端
 * 地址写入 X-Forwarded-For。取最后一跳，并忽略客户端自带的
 * CF-Connecting-IP / X-Real-IP，避免伪造头绕过 IP 限流。
 */
export function getClientIp(req) {
  const forwarded = req.headers["x-forwarded-for"];
  if (typeof forwarded === "string") {
    const parts = forwarded
      .split(",")
      .map((part) => part.trim())
      .filter(Boolean);
    if (parts.length > 0) return parts[parts.length - 1];
  }
  return req.socket.remoteAddress ?? "unknown";
}
