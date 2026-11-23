export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * P0 开发用 SSE 冒烟测试：每秒发送一个事件，5 次后关闭。
 * 生产环境禁用；正式实时通道在 P2 实现。
 */
export async function GET(request: Request) {
  if (process.env.NODE_ENV === "production") {
    return new Response("Not found", { status: 404 });
  }

  const encoder = new TextEncoder();
  let timer: ReturnType<typeof setInterval> | undefined;
  let closed = false;

  const cleanup = () => {
    if (timer) {
      clearInterval(timer);
      timer = undefined;
    }
  };

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const send = (text: string) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(text));
        } catch {
          closed = true;
          cleanup();
        }
      };

      send("retry: 3000\n\n");

      let count = 0;
      timer = setInterval(() => {
        count += 1;
        send(
          `event: tick\ndata: ${JSON.stringify({
            count,
            at: new Date().toISOString(),
          })}\n\n`,
        );

        if (count >= 5) {
          cleanup();
          closed = true;
          try {
            controller.close();
          } catch {
            // 客户端可能已提前断开。
          }
        }
      }, 1000);

      request.signal.addEventListener("abort", () => {
        closed = true;
        cleanup();
        try {
          controller.close();
        } catch {
          // 已关闭。
        }
      });
    },
    cancel() {
      closed = true;
      cleanup();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-store, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
