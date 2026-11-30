# T-098 Studio 内容编辑（游戏/文章）

- 日期：2026-11-29
- 状态：**DEPLOYED（2026-11-29 11:35Z，生产 `youju:0.1.10` healthy）**
- 目标：管理员在根域 Studio 直接新增/修改/删除游戏与文章，保存后公开页立即生效，不需要重新构建镜像
- 范围：只做个人站内容；不改游局、不改 Caddy/DNS、不动数据库 schema

## 1. 实现选择

采用**文件型内容库**，而不是新增 Prisma 表：

- 单管理员、单实例、内容量小（4 个游戏、少量文章），不存在多写者并发。
- JSON 存在持久化 `data` 卷：`/app/data/studio/games.json`、`posts.json`。
- 原子写入：临时文件 + `rename`；Zod 校验结构。
- 避免新增迁移、媒体表、关联表与后台 CRUD 的巨大工程量；后续需要多用户/复杂查询再迁移到 DB。
- 公开页读取同一份 JSON；`force-dynamic` 保证保存后立即生效。

## 2. 文件

- `src/lib/site-content.ts`
  - `readGames/getGame/writeGames`
  - `readPosts/getPost/writePosts`
  - 首次读取 `games.json` 不存在时回退到 `src/content/games.ts` 的 4 个 seed
  - `appendStudioAudit` 写 `data/studio/audit.log`（JSONL）
- `src/lib/studio-rate-limit.ts`
  - 进程内写操作限流：30 次/分钟/管理员；个人站单实例，够用
- `src/app/studio/actions.ts`
  - Server Actions：`saveGameAction`、`deleteGameAction`、`savePostAction`、`deletePostAction`
  - 每个操作先 `requireStudioAdmin`（ADMIN + TOTP 已验证），再限流、写文件、写审计、`revalidatePath`
- `src/app/studio/games/**`、`src/app/studio/posts/**`
  - 列表 + 新建/编辑表单 + 删除确认
  - 游戏表单含标题/原名/平台/年份/开发商/封面/背景/截图/点评/8 维评分/外链/来源说明
  - 文章表单含 slug/标题/日期/分类/摘要/正文（空行分段）
- `src/app/studio/guard.ts`
  - 页面级守卫：未登录 → `/studio/login`；非 ADMIN → 404；未绑定 TOTP → `/studio/security`
- 公开页改为读文件：
  - `/games`、`/games/[slug]`
  - `/journal`、`/journal/[slug]`
  - `/sitemap.xml` 动态包含游戏/文章
- `youju:0.1.8` 已提供 `/studio/security`，用于在 play 域 404 时绑定 TOTP。

## 3. 安全

- 所有 Server Actions 都在服务端重新验证 Studio session + DB role/status + TOTP verified row；不信任表单。
- Next Server Actions 自带同源检查；写操作额外限流。
- 审计只追加到 `data/studio/audit.log`，不含密码/TOTP/Session。
- 删除需勾选确认；服务端再次校验 `confirm=yes`。
- 文件路径由服务端固定（`data/studio/games.json` 等），没有用户可控路径。
- 图片字段目前只接受站内路径或 URL；暂未开放上传，避免引入 MIME/尺寸/路径穿越风险。
- Studio 页面 `robots: noindex`，根域 `/studio` 与 `/media` 由 host routing 放行；play 域 307/404，不暴露。

## 4. 已知限制

- **无图片上传**：封面/截图/背景目前填 URL 或站内路径；下一阶段加媒体上传与 `/media/:id`。
- **无草稿/发布流**：保存即公开。
- **无内容历史版本**：JSON 覆盖写；审计只记录动作与 slug。
- **无 DB 备份联动**：`data/studio` 与 SQLite 同卷，但现有 `backup` 服务只打包 DB；需要下一阶段补媒体/JSON 备份。
- **首页 Journal 列表仍读静态空数组**：新文章会出现在 `/journal`，但首页列表需要下一阶段改成动态或定时刷新。
- 公开页改为 `force-dynamic`，单实例文件读取开销很小，但失去静态预渲染缓存；内容规模变大后再评估缓存。

## 5. 验证

- `npm.cmd run typecheck` / `npm.cmd run lint`：通过。
- `npm.cmd run verify`：**61 文件 / 334 项通过**，build 通过。
- 本地 `/games`、`/games/raging-loop`、`/journal`、`/sitemap.xml` 均 200；`/studio` 未登录 307。
- 生产管理员 `kacyraho@163.com`：`twoFactorEnabled=1`，已验证 TOTP 行 1 条（Studio 登录 + 绑定完成）。
- 线上 `youju:0.1.10` healthy：
  - `/games` 200，`/journal` 200，`/sitemap.xml` 200（动态）；
  - `/studio/games` 未登录 307 → `/studio/login`；
  - play 域 `/studio/games` 404；
  - Caddy/DNS 未动。
- Studio 实际编辑（保存游戏/文章后公开页刷新）由所有者在登录会话中验收。

## 6. 部署与回滚

- 镜像：`youju:0.1.10`；回滚 `youju:0.1.9`。
- 未跑 migration；Studio JSON 存在 `data` 卷，镜像回滚不会删除。
- 若 JSON 写坏，可删除 `data/studio/games.json` 回退到静态 seed（4 个游戏），文章回退为空。
- 现有 `backup` 服务只打包 SQLite；`data/studio` 尚未纳入自动备份，下一阶段补。（2026-11-29 STUDIO-DATA-01 已补，见 `studio-data-01.md`。）
- 当前未 commit/push。
