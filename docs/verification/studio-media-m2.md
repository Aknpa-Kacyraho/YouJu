# M2：统一媒体上传与媒体库

- 日期：2026-11-29
- 状态：**IMPLEMENTED & DEPLOYED（生产 `youju:0.1.20` healthy；Pending Production Acceptance）**
- 范围：媒体上传、索引、公开读取、媒体库、Games/Music 选择器、内容库备份纳入媒体

## 1. 设计

- 文件：`data/media/<uuid>.<jpg|png|webp>`，平铺、不可变 ID，不使用原始文件名。
- 索引：`data/studio/media.json`，`{ version:1, items:[...] }`，记录 id/ext/mime/size/width/height/sha256/createdAt。
- 上传：`POST /studio/api/media`，原始二进制请求，不使用 Server Action（避开 1MB body 限制）。
- 列表：`GET /studio/api/media`（管理员）。
- 删除：`DELETE /studio/api/media/:id`（管理员）。
- 公开读取：`GET /media/:id`，MIME 来自索引，`Cache-Control: public, max-age=31536000, immutable`、`nosniff`、`inline`。
- 旧 URL（`/hub/...`、`https://...`）继续有效；Games/Music 仍保存 URL 字符串，不迁移旧内容。

## 2. 安全

- 仅 JPEG、PNG、WebP；禁止 SVG/GIF。
- 服务端读取文件魔数并解析尺寸，不只信 `Content-Type`/扩展名。
- 5 MiB 上限；宽高 32–10000；总像素 ≤40MP。
- 文件名/路径由服务端 UUID 生成；公开路由严格 UUID 校验。
- 上传要求同源 Origin + `requireStudioAdmin` + 10 次/分钟限流；删除走 30 次/分钟。
- 删除前扫描 Games（cover/hero/screenshots）与 Music（cover），被引用时 409 并返回引用列表。
- 上传先写临时文件，验证后 rename；索引写失败会删除已写文件，避免“索引指向不存在文件”。
- 不转码、不裁剪、不剥 EXIF；原图 EXIF 可能含隐私信息，管理员上传前需自行处理。

## 3. UI

- `/studio/media`：上传、网格列表、尺寸/大小/时间、引用状态、删除。
- 新增 `MediaPicker`：文本输入 + 预览 + 媒体库弹窗；Games cover/hero 单选、screenshots 多选、Music cover 单选。
- 旧值外部 URL 仍可直接编辑/保留；选择器只写 `/media/<id>`。
- Studio 首页「媒体」卡片已启用。

## 4. 备份

- `data/studio/media.json` 进入 JSON 清单。
- `data/media/*` 二进制文件进入同一 tar.gz；manifest 记录每个文件的 SHA-256/字节数。
- 恢复时媒体默认回到 `data/media`（可用 `STUDIO_MEDIA_TARGET_DIR`/`--media-target` 覆盖）；目标非空需 `RESTORE_FORCE=true`，旧目录保留 `.pre-restore-<timestamp>`。
- 恢复校验：manifest、大小、SHA-256、media.json Zod；图片不做服务器端解码。
- 演练：CLI 备份包含 `media/<id>.webp`，恢复后 `games=4/posts=0/music=10/media=1`，媒体文件字节一致。

## 5. 验证

- 全量 verify：**64 文件 / 349 项通过**。
- 新增测试：
  - `tests/unit/media.test.ts`：PNG/JPEG/WebP 尺寸检测、非法/过小拒绝、引用扫描；
  - `studio-backup.test.ts`：媒体二进制随快照备份/恢复。
- 隔离 UI E2E（临时 DB + 临时 ADMIN + 正常 TOTP）：
  - 上传 200，索引 1 条，300×300/15KB；
  - MediaPicker 选中后 `cover=/media/<id>`；
  - 公开 `/music` 首图 `src=/media/<id>`，仍 10 行；
  - 被引用媒体 DELETE 409，含引用列表，UI 显示「使用中」；
  - 第二个未引用媒体上传 200、删除 200，列表回到 1；
  - 备份 `files` 含 `media/<id>.webp`；恢复 `media=1`。
- 截图：`t-110-media-library.png`、`t-110-media-picker.png`、`t-110-music-media.png`。

## 6. 限制

- 未做缩略图/多尺寸/转码/EXIF 剥离；媒体库直接加载原图。
- Picker 内不能上传，只能跳转 `/studio/media` 上传后重新打开。
- 媒体索引与文件不是跨文件事务；上传失败可能留下 `.tmp`/孤立文件，第一版不做自动清理。
- 不检查磁盘配额/剩余空间；单文件 5MB、最多 2000 条，VPS 磁盘仍需人工观察。
- `audit.log` 仍不在备份范围内。
- 生产管理员/代理未验证；本次 UI E2E 在隔离环境。

## 7. 部署

- `youju:0.1.20` 已上线 healthy；回滚 `0.1.19`。
- 无 migration；Caddy/DNS 不动；03:00/03:20 cron 不受影响。
- 生产 `/media/<invalid>` 404、`/studio/media` 307、`/studio/api/media` 401、play `/media` 404。
- 生产首次上传后，下一次 03:20 快照才会包含媒体文件。

## 8. 待生产验收

功能与隔离 E2E 已完成，但以下生产闭环未完成：

- 真实管理员会话进入 `/studio/media`，上传 JPEG/WebP；
- 经生产反向代理的原始二进制上传链路；
- Games 或 Music 选择并保存后公开页显示；
- 首次真实媒体备份的 manifest 文件记录、数量/大小/SHA-256；
- 使用 VPS 外 age identity 的独立恢复演练，以及恢复后公开 `/media/:id` 读取。

在这些完成前，状态保持 **Implemented & Deployed, Pending Production Acceptance**。

### 8.1 2026-11-30 尝试生产验收

- Agent 浏览器访问 `https://kacyraho.site/studio/media` 返回 `net::ERR_CONNECTION_CLOSED`；同一时间 VPS 本机 `curl` 生产页面正常，判断为当前机器到站点的网络路径问题，不是应用故障。
- 生产 Studio 没有可用的管理员会话，无法在不索要凭证的前提下执行真实上传。
- 因此“真实管理员上传 → 真实媒体备份 → 真实恢复”没有执行；未把隔离 E2E 当成生产验收。
- 已在 VPS 手动执行一次不含媒体的 Studio 备份，确认 `mediaSourceDir` 写入 manifest；媒体真实备份仍待首次上传。

### 7.1 生产备份确认（2026-11-30）

同步媒体备份代码后手动执行 `/opt/youju/studio-backup.sh`：

- `studio-20261130T003450997Z-ce073926.tar.gz.age`，2173 B，age 头/哈希正常；
- manifest 含 `mediaSourceDir=/app/data/media`、`appImage=youju:0.1.20`；
- 当前生产无 `data/media`，所以 `files` 仍只有 `games.json`；
- 首次上传后，下一次 03:20 快照会包含 `media.json` 与 `media/*`。
