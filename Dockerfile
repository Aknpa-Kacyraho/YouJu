# syntax=docker/dockerfile:1.7

# 生产镜像不在 VPS 上构建：2GB 内存下 next build 有 OOM 风险。
# 本地构建 linux/amd64 镜像后传输到 VPS。
ARG NODE_VERSION=26.7.0-bookworm

# ---------------------------------------------------------------------------
# deps：安装依赖并生成 Prisma Client
# 使用完整 bookworm 镜像，确保 better-sqlite3 在没有预编译包时也能本地编译。
# ---------------------------------------------------------------------------
FROM node:${NODE_VERSION} AS deps
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

COPY package.json package-lock.json prisma7.config.ts ./
COPY prisma ./prisma

# postinstall 会执行 prisma generate；生成到 src/generated/prisma。
# 这里只给一个构建期占位 URL，不会被写入运行时镜像。
ENV DATABASE_URL=file:/tmp/youju-build.db
RUN npm ci

# ---------------------------------------------------------------------------
# builder：构建 Next.js standalone 输出
# ---------------------------------------------------------------------------
FROM deps AS builder
WORKDIR /app

# .dockerignore 已排除 .env、data、backups、密钥和本地生成物。
COPY . .

# next build 期间可能加载路由模块；提供仅用于构建的占位值。
# 这些值不会进入 runner 阶段，也不会成为生产 Secret。
RUN APP_URL=http://localhost:3000 \
    BETTER_AUTH_SECRET=build-only-placeholder-not-a-production-secret \
    DATABASE_URL=file:/tmp/youju-build.db \
    npm run build

# ---------------------------------------------------------------------------
# runner：最小运行时；非 root 用户；只包含 standalone 所需文件
# ---------------------------------------------------------------------------
FROM node:${NODE_VERSION}-slim AS runner
WORKDIR /app

ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0 \
    HOME=/home/node

# standalone 的 server.js 会 chdir 到自身目录，因此这里把内容直接放在 /app。
COPY --from=builder --chown=node:node /app/.next/standalone ./
COPY --from=builder --chown=node:node /app/.next/static ./.next/static
COPY --from=builder --chown=node:node /app/public ./public

# 数据目录由命名卷初始化；确保运行用户可以写入。
RUN mkdir -p /app/data \
    && chown node:node /app/data \
    && rm -f /app/.env

# node 官方镜像的 node 用户 UID/GID 固定为 1000；用数字便于卷权限排查。
USER 1000:1000
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]

CMD ["node", "server.js"]

# ---------------------------------------------------------------------------
# tools：迁移、备份、恢复、校验；不用于对外服务
# 包含 Prisma CLI、better-sqlite3、age 和脚本。
# ---------------------------------------------------------------------------
FROM node:${NODE_VERSION}-slim AS tools
WORKDIR /app

ENV NEXT_TELEMETRY_DISABLED=1

# age 使用 Debian 仓库版本；锁定小版本会随基础镜像更新而失效。
# hadolint ignore=DL3008
RUN apt-get update \
    && apt-get install -y --no-install-recommends age ca-certificates gzip openssl \
    && rm -rf /var/lib/apt/lists/*

COPY package.json package-lock.json prisma7.config.ts ./
COPY prisma ./prisma

# 注意：这里不能提前设置 NODE_ENV=production，否则会跳过 prisma/tsx 等 devDependencies。
ENV DATABASE_URL=file:/app/data/youju.db
RUN npm ci

# 备份/恢复脚本通过 tsx 直接导入 src/lib 的 Zod schema；tools 不是对外服务。
COPY --chown=node:node tsconfig.json ./
COPY --chown=node:node src ./src
COPY --chown=node:node scripts ./scripts
RUN mkdir -p /app/data /app/backups \
    && chown -R node:node /app/data /app/backups

ENV NODE_ENV=production \
    HOME=/home/node
USER 1000:1000

CMD ["node", "--version"]
