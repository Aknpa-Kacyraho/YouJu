export const WRITE_TIMEOUT_MS = 15_000;

export class WriteTimeoutError extends Error {
  constructor() {
    super("WRITE_TIMEOUT");
    this.name = "WriteTimeoutError";
  }
}

/**
 * 只用于非幂等写操作：超时后中止请求，但服务端可能已经执行。
 * 调用方必须提示“结果未知，请刷新确认”，禁止自动重试。
 */
export async function fetchWrite(
  input: RequestInfo | URL,
  init: RequestInit = {},
  timeoutMs: number = WRITE_TIMEOUT_MS,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } catch (error) {
    if (controller.signal.aborted) throw new WriteTimeoutError();
    throw error;
  } finally {
    clearTimeout(timer);
  }
}
