# T-105 音乐纳入 Studio（STUDIO-MUSIC-01 / M1）

- 日期：2026-11-29
- 状态：**ACCEPTED（生产 `youju:0.1.18` healthy；T-106 隔离 E2E 通过；生产管理员账号/代理待实际确认）**
- 触发：用户希望音乐也能在后台编辑；先与 GPT 讨论

## 1. GPT 结论与取舍

- 音乐应复用现有文件型内容体系，而不是新做一套 CMS。
- 第一版只做 M1：`music.json` + 元数据/链接/封面 URL + 排序；**图片上传独立到 M2**。
- 数据模型：`id`、`title`、`artist`、`album`、`type`、`cover`、`externalUrl`、`moment`、`sortOrder`。
- `moment` 保留为推荐标记，不再承担排序；排序只看 `sortOrder`。
- 删除历史字段 `neteaseId`（已不参与播放）。
- `/music` 改 `force-dynamic`，与 games/journal 一致，保存后立即生效。
- 排序用上移/下移，不让用户手填数字。
- 公开页与 Studio 错误策略分离：公开页坏 JSON 回退 seed，Studio 显示损坏并阻止覆盖。

## 2. 实现

### 数据

- `src/content/music.ts`：10 首 seed 增加 `id` / `sortOrder`，删除 `neteaseId`；`moment` 保留 false。
- `data/studio/music.json`（运行时创建）：
  ```json
  { "version": 1, "entries": [ ... ] }
  ```
- `src/lib/site-content.ts`：
  - `musicSchema` / `musicStoreSchema`，Zod 校验 id/title/artist/album/type/cover/externalUrl/moment/sortOrder。
  - cover 只允许 `/hub/music/`、`/media/` 或 `https://`；externalUrl 只允许 `https://music.apple.com/`。
  - `readMusicStore()` 返回 `ok | missing | invalid`；missing/invalid 回退静态 seed。
  - `readMusic()` 按 `sortOrder` 排序。
  - `writeMusic()` 先写 `.bak`，再临时文件 + atomic rename。
  - 空 entries 为合法状态，不会回退 seed（删除全部音乐后页面为空）。

### Studio

- `/studio/music` 列表：封面、曲名、艺人/专辑、推荐标记、上移/下移、编辑。
- `/studio/music/[id]` 编辑：曲名/艺术家/专辑/类型/封面/Apple Music 链接/推荐；封面预览。
- `/studio/music/new` 新增；ID 由服务端生成。
- 删除在编辑页进行，需勾选确认；删除后重新分配 `sortOrder`。
- 上移/下移交换位置后重新分配 `sortOrder`。
- 全部 Server Actions：`requireStudioAdmin` + 30/min 限流 + JSONL 审计。
- `music.json` 损坏时列表显示错误；保存/删除/排序拒绝执行，避免覆盖可恢复数据。

### 公开页

- `/music` 改为 `force-dynamic`，从 `readMusic()` 读取；不再静态 import seed。
- 列表 key 使用 `entry.id`，标题可改、可重名。
- `moment` 不再置顶，只在曲目类型旁显示低调的「推荐」胶囊，与 Studio 的标记语义一致。
- 保存后无需重新构建镜像。

## 3. 验证

- 本地 store 脚本：
  - 文件不存在 → `missing`，10 首 seed；
  - 写入修改 → `ok`，标题更新，文件 `version=1`；
  - 写坏 JSON → `invalid`，公开读取仍返回 10 首，不抛 500。
- `/music`：10 行、10 个 Apple Music 外链、0 iframe、0 audio、无横向溢出、无控制台错误。
- 推荐标记：临时写入 `moment: true` 后，首行出现 1 个「推荐」胶囊；验证后删除临时 `music.json`。
- 全量 `npm.cmd run verify`：61 文件 / 334 项通过。
- 生产 0.1.18：`/`、`/music`、`/projects`、`/about`、`/games`、`/journal` 均 200；`/music` 10 行、40 处 Apple 链接（HTML+RSC 各一份）、0 iframe/audio；`/studio/music` 未登录 307 到登录页；play 404；容器日志无 error/warn。
- 截图：`docs/verification/t-105-music-studio-seed.png`、`t-105-music-moment.png`（推荐标记）。
- T-106 登录态 E2E：见 `t-106-music-studio-e2e.md`；生产内容未参与测试。

## 4. 已知限制 / M2

- 封面仍是 URL；上传、`/media/:id`、MIME/大小校验、媒体备份未做。
- 没有拖拽排序；上移/下移够用。
- 没有内容历史版本；有 `music.json.bak` 作为最近一次写入前备份。
- Studio 列表无删除按钮；删除走编辑页确认，避免误点。
- `data/studio` 尚未纳入现有 DB 自动备份。
- T-106 已在隔离 standalone 0.1.18 完成真实登录态 E2E（临时 ADMIN + TOTP；新增/编辑/排序/推荐/删除拒绝/删除成功），见 `t-106-music-studio-e2e.md`。生产管理员账号本身未在生产内容上跑测试。

## 5. 部署

- 镜像：`youju:0.1.18`；回滚 `youju:0.1.17`（再往前 `0.1.16`）。
- 无 migration；Caddy/DNS 未动。

## 6. 验收结论

- 管理链路已在隔离环境完成真实登录态 E2E：密码 + TOTP 二次登录、新增/编辑/排序/推荐/删除拒绝/删除成功；详见 `t-106-music-studio-e2e.md`。
- 生产 `/music` 仍为 10 首，`music.json` 不存在，审计 4 行；隔离测试未污染生产。
- 生产管理员账号本身、生产反向代理/Cookie 域名尚未验证；需要所有者以后正常登录时轻量确认。
- 删除拒绝 UX 已由 `STUDIO-MUSIC-02` / `youju:0.1.19` 修复：未确认删除返回内联提示，不再 500。
