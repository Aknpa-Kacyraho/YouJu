/**
 * 《共谋》2 人本地原型静态服务器。
 * 零依赖，只服务本目录；默认 http://127.0.0.1:3130
 *
 * 启动：node tools/coop-prototype/server.mjs
 * 端口：PORT=3131 node tools/coop-prototype/server.mjs
 */

import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { createServer } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HOST = "127.0.0.1";
const PORT = Number(process.env.PORT ?? 3130);
const ROOT = path.resolve(fileURLToPath(new URL(".", import.meta.url)));

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".txt": "text/plain; charset=utf-8",
  ".map": "application/json; charset=utf-8",
};

function send(res, status, body, headers = {}) {
  res.writeHead(status, {
    "Cache-Control": "no-store",
    "Content-Type": "text/plain; charset=utf-8",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    ...headers,
  });
  res.end(body);
}

function resolveRequestPath(requestUrl) {
  const url = new URL(requestUrl ?? "/", `http://${HOST}:${PORT}`);
  let pathname;
  try {
    pathname = decodeURIComponent(url.pathname);
  } catch {
    return { error: 400 };
  }
  if (pathname.includes("\0")) return { error: 400 };
  if (pathname === "/" || pathname === "") pathname = "/index.html";
  const filePath = path.resolve(ROOT, `.${pathname}`);
  if (filePath !== ROOT && !filePath.startsWith(`${ROOT}${path.sep}`)) {
    return { error: 403 };
  }
  return { filePath, pathname };
}

const server = createServer(async (req, res) => {
  if (req.method !== "GET" && req.method !== "HEAD") {
    send(res, 405, "Method Not Allowed\n", { Allow: "GET, HEAD" });
    return;
  }

  const resolved = resolveRequestPath(req.url);
  if (resolved.error === 400) {
    send(res, 400, "Bad Request\n");
    return;
  }
  if (resolved.error === 403) {
    send(res, 403, "Forbidden\n");
    return;
  }

  const { filePath } = resolved;
  let fileStat;
  try {
    fileStat = await stat(filePath);
  } catch {
    send(res, 404, "Not Found\n");
    return;
  }
  if (!fileStat.isFile()) {
    send(res, 404, "Not Found\n");
    return;
  }

  const extension = path.extname(filePath).toLowerCase();
  const contentType =
    MIME_TYPES[extension] ?? "application/octet-stream";
  res.writeHead(200, {
    "Cache-Control": "no-store",
    "Content-Type": contentType,
    "Content-Length": fileStat.size,
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "Content-Security-Policy":
      "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
  });
  if (req.method === "HEAD") {
    res.end();
    return;
  }
  const stream = createReadStream(filePath);
  stream.on("error", () => {
    if (!res.headersSent) {
      send(res, 500, "Internal Server Error\n");
    } else {
      res.destroy();
    }
  });
  stream.pipe(res);
});

server.on("error", (error) => {
  if (error.code === "EADDRINUSE") {
    console.error(
      `端口 ${PORT} 已被占用。用 PORT=3131 node tools/coop-prototype/server.mjs 换端口。`,
    );
  } else {
    console.error("服务器启动失败：", error.message);
  }
  process.exitCode = 1;
});

server.listen(PORT, HOST, () => {
  console.log(`《共谋》2p 原型已启动：http://${HOST}:${PORT}/?seed=playtest-01`);
  console.log(`静态目录：${ROOT}`);
  console.log("按 Ctrl+C 停止。");
});

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    server.close(() => process.exit(0));
  });
}
