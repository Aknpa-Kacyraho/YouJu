# 个人站 Studio：内容管理方案（T-096 提案）

- 日期：2026-11-29
- 状态：**认证、游戏/文章/音乐编辑、媒体上传与媒体库已上线（`youju:0.1.20`）；`data/studio` + `data/media` 自动备份已上线**；草稿仍待做
- 目标：站点所有者可在网页里新增/修改/删除游戏与文章、上传图片，保存后立即生效；只有 ADMIN + TOTP 可操作
- 约束：不改 Caddy/DNS；不设跨子域 Cookie；单实例；SQLite；2GB VPS；不新增重依赖

## 1. 关键约束

`play.kacyraho.site` 因 ICP 未完成，**全路径 404**，包括 `/admin` 和 `/api/auth`。现有游局管理后台无法作为个人站管理入口。

根域 `kacyraho.site` 的 `/api/*` 被 host routing 直接 404；根域没有游局的登录 Cookie。因此管理入口不能复用现有 `/admin`，也不能把管理 API 放在 `/api`。

## 2. 选定方案：根域 `/studio` + Better Auth 第二实例

```text
kacyraho.site
├── /site/*                 公开页面
├── /media/:id              公开图片读取
├── /studio                 管理后台
├── /studio/login           管理员登录
└── /studio/api/*           管理 API + 认证 API
```

- 新增 `studioAuth`：与现有 `auth` 共享 SQLite、`BETTER_AUTH_SECRET`、用户/TOTP 数据，但 `baseURL` 为根域，使用独立的 cookie prefix 与 `path=/studio`，**不设 Cookie Domain**。
- 根域登录只对根域生效；play 域 Cookie 不发送到根域，反之亦然。
- 管理 API 统一 `requireStudioAdmin`：Studio session → 数据库重新读取 role/status → ADMIN → TOTP 已验证 → 限流 → 执行 → 审计。
- 不改现有 `auth.ts`，避免影响游局登录。

## 2.1 实施调整（2026-11-29）

第一版没有新增 Prisma 表，改为**文件型内容库**，以尽快满足「网页直接改、不用重新构建」：

- `data/studio/games.json`、`posts.json`、`music.json` 存在持久化 `data` 卷；Zod 校验 + 临时文件 atomic rename。
- 公开 `/games`、`/games/[slug]`、`/journal`、`/journal/[slug]`、`/music`、sitemap 改为动态读 JSON。
- Server Actions 强制 ADMIN + TOTP、30 次/分钟限流、JSONL 审计。
- 媒体上传已开放（M2，0.1.20）：`data/media/<uuid>.<ext>` + `data/studio/media.json`；旧 URL 仍可填。
- 文件型内容库已纳入每日自动备份（STUDIO-DATA-01）：`data/studio/*.json` + `.bak` 独立 tar.gz + age 快照，30 daily / 8 weekly；恢复需在独立环境用 age identity 解密。详见 `studio-data-backup.md`。

原因：单管理员、单实例、内容量小，没有多写者并发；文件方案避免迁移/关联表/媒体表的复杂度。若未来需要多用户、复杂查询或媒体库，再按下文迁到 Prisma。

## 3. 数据模型

```text
SiteGame      游戏：slug/title/originalTitle/platform/year/developer/review/status/publishedAt
SitePost      文章：slug/title/summary/body/category/status/publishedAt
SiteMusic     音乐：id/title/artist/album/type/cover/externalUrl/moment/sortOrder（当前为 music.json）
SiteMedia     媒体：id/filename/mimeType/size/width/height/sha256/status
GameMedia     游戏 ↔ 媒体关联：gameId/mediaId/sortOrder/role
PostMedia     文章 ↔ 媒体关联（可选）
StudioAuditLog 审计：actorId/action/entityType/entityId/success/details
```

- 截图用关联表，不用 JSON；评分用 JSON 字段 + Zod 校验（8 维固定 key）。
- 所有内容表带 `status`（DRAFT/PUBLISHED/ARCHIVED）与 `publishedAt`。
- 媒体文件不可变：更新图片生成新 ID，旧图片确认无引用后清理；公开读取用长缓存。

## 4. 媒体

- 上传：`/studio/api/media`，服务器生成随机文件名，不信任客户端路径/文件名。
- 校验：大小上限、图片签名（JPEG/PNG/WebP）、尺寸；默认拒绝 SVG。
- 存储：`/app/data/media/<id>.<ext>`，与 SQLite 同卷；元数据存 `data/studio/media.json`，纳入 STUDIO-DATA-01。
- 读取：根域 `/media/:id` Route Handler，按 `media.json` 返回固定 MIME + `nosniff` + `Cache-Control: public, max-age=31536000, immutable`。
- 草稿图片：不对公开路由开放；已发布内容的图片才公开。
- 备份：媒体与 SQLite 必须作为同一备份集合；现有 DB 备份脚本需要扩展媒体打包（或在文档中明确单独备份）。

## 5. 页面渲染

第一阶段：`force-dynamic`，公开页直接查 SQLite，确保新增/修改立即生效；不为缓存增加复杂度。

第二阶段（有性能压力时）：`revalidateTag` / `revalidatePath`，并注意 Next 16 的 `updateTag` 只能在 Server Actions 中使用。

SQLite：WAL、busy timeout、短事务；上传/图片处理不放进 DB 事务。

## 6. 实施顺序（按风险）

1. 备份与回滚：DB、媒体、当前镜像。
2. `studioAuth` + `/studio/api/auth`：先验证密码、TOTP、session、Cookie 域隔离；不改现有 auth。
3. `requireStudioAdmin` + 限流 + 审计：未登录/未 TOTP/非 ADMIN 全部拒绝。
4. 媒体：上传、读取、删除、重启后持久化。
5. 内容 CRUD：SiteGame / SitePost；媒体关联。
6. 公开页接入 DB：先用 4 个游戏 seed，再切换页面查询。
7. 缓存/图片优化/备份自动化。

## 7. 验收底线

- 根域 `/studio/login` 可访问；`/studio/api/auth/*` 正常。
- 根域与 play 域 Cookie 不共享；未完成 TOTP 不能访问管理 API。
- 非 ADMIN 不能写；所有写操作有审计。
- 上传限制大小并校验文件签名；草稿图片不能公开读取。
- 新增/修改内容无需重新构建即可在公开页看到。
- 容器重启后 DB 与媒体仍在；恢复备份流程实际可用。

## 8. 与当前内容页的关系

T-095 先以静态数据交付音乐与四个游戏，评分留空由所有者填写。T-096/T-098 实施后：

- `src/content/games.ts` 的 4 条数据作为文件库首次读取的 seed；保存后写入 `data/studio/games.json`。
- `/games`、`/games/[slug]`、`/journal`、`/journal/[slug]` 已改为动态读文件。
- 音乐已纳入 Studio（T-105）：`music.json` + `sortOrder` + 上移/下移；封面仍填 URL/站内路径，上传留到媒体阶段。
- 文章正文存 `posts.json`，`src/content/journal.ts` 保留分类定义。
