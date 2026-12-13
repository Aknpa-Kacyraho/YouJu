import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    strictPort: true,
    fs: {
      // 允许读取 apps/starfall-game-core 的共享规则。
      allow: [".."],
    },
    proxy: {
      // 开发时账号登录、云存档和服务器权威存档走同源代理。
      "/api/auth": "http://127.0.0.1:8787",
      "/api/cloud": "http://127.0.0.1:8787",
      "/api/game": "http://127.0.0.1:8787",
    },
  },
});
