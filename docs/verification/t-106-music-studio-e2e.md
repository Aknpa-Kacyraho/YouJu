# T-106 Music Studio 真实登录态 E2E

- 日期：2026-11-29
- 状态：**ACCEPTED（隔离环境 `youju:0.1.18` standalone E2E 通过；生产管理员账号/反向代理待实际确认）**
- 触发：T-105 音乐 M1 上线后，需要证明管理员能安全地在线修改音乐库，而不只是验证 seed 和静态页面

## 1. 范围与边界

这次验收验证的是**代码与管理链路**，不是生产管理员本人：

- 生产 `/studio` 当前没有已登录会话，管理员密码/TOTP 只在所有者手里；没有向所有者索要，也没有在生产创建临时管理员。
- 使用同一套 migration 新建隔离 SQLite（`.tmp/t106/youju.db`），不复制生产用户/反馈数据。
- 使用 `0.1.18` 的 standalone 构建（`.next/standalone`），不是 dev server；`NODE_ENV=production`。
- `STUDIO_DATA_DIR=.tmp/t106/studio`，内容库与生产完全隔离。
- 临时管理员 `t106@example.test`，TOTP 通过 `/studio/security` 正常绑定，未直接写数据库。
- 生产 `data/studio`、生产数据库、生产容器均未修改。

因此，T-106 证明的是：Better Auth 密码 + TOTP、Studio 守卫、Server Actions、文件库、公开页刷新和删除保护都有效。生产管理员账号本身、生产反向代理/Cookie 域名仍应在上线后由所有者正常使用确认。

## 2. 环境

```text
next standalone 0.1.18 (production build, Windows 本地运行；生产镜像为 Linux)
SITE_ORIGIN=http://site.localhost:3000
DATABASE_URL=file:.tmp/t106/youju.db
STUDIO_DATA_DIR=.tmp/t106/studio
NODE_ENV=production
```

- 数据库：`prisma migrate deploy` 全量迁移后创建临时 ADMIN。
- Cookie：`__Secure-kacyraho-studio.session_token`，`Path=/studio`、`Secure`、`HttpOnly`、`SameSite=Lax`。
- 浏览器：Playwright Chromium 1440×900；移动检查 375×812。

## 3. 结果

### 3.1 认证

| 检查 | 结果 |
| --- | --- |
| 邮箱 + 密码登录 | 通过，进入 `/studio` |
| 首次访问 `/studio/security` | 显示绑定表单 |
| 生成 TOTP + 恢复码 | 通过，secret 只在页面内存中使用 |
| 提交 6 位 TOTP | 通过，显示「TOTP 已启用」 |
| 清 Cookie 后重新登录 | 密码后进入 TOTP 挑战，提交新码后进入 `/studio` |
| 二次登录后访问 `/studio/music` | 200，10 行 |
| Cookie 属性 | `Secure` / `HttpOnly` / `SameSite=Lax` / `Path=/studio` |

截图：

- `docs/verification/t-106-login-totp.png`
- `docs/verification/t-106-totp-enabled.png`
- `docs/verification/t-106-music-session.png`

### 3.2 内容 CRUD

| 步骤 | 结果 |
| --- | --- |
| 初始 `/studio/music` | 10 行，显示「还没有 music.json」 |
| 新增测试曲目 | 11 行；测试条目在最后 |
| 公开 `/music` | 11 行；测试条目 index 10 |
| 编辑曲名/艺术家/Apple Music 链接 | Studio 与公开页均显示新值，刷新后保持 |
| 上移 | POST 200；Studio index 10 → 9；公开页 index 9 |
| 排序持久化 | 重新加载后顺序保持；相邻为 Summer Pockets / Honey Jam |
| 标记推荐 | 顺序仍为 index 9；公开页出现 1 个「推荐」胶囊 |
| 未确认删除 | Server Action 返回 500；条目仍在，公开页仍 11 行 |
| 勾选确认删除 | Studio 10 行；公开页 10 行；无测试条目、无推荐胶囊 |

排序后的公开页截图：

- `docs/verification/t-106-reorder-list.png`
- `docs/verification/t-106-public-sorted.png`
- `docs/verification/t-106-public-moment.png`

删除拒绝截图：

- `docs/verification/t-106-delete-rejected.png`

删除保护的关键证据不是错误页，而是：

1. 请求确实到达 Server Action，返回 500（不是网络失败）；
2. `music.json` 仍包含测试条目；
3. 公开 `/music` 仍返回 11 行；
4. 随后勾选确认删除成功，才降为 10 行。

### 3.3 审计与文件

隔离库最终 `music.json`：

- 10 条 seed，`sortOrder` 10–100；
- 无测试条目；
- `.bak` 保留删除前的 11 条状态（含测试条目），随后随临时目录一起销毁。

审计 JSONL 记录到：

```text
music.save   music-9084c3ec
music.save   music-9084c3ec
music.save   music-9084c3ec
music.delete music-9084c3ec
music.save   music-78567c56
music.move   music-78567c56
music.save   music-78567c56
music.delete music-78567c56
```

未确认删除在写文件前抛错，因此没有成功审计记录；失败写操作目前也不写审计，属于后续可补的观测点。

### 3.4 移动端

- 375px Studio 列表：无横向溢出（`scrollWidth - innerWidth = -15`，即文档宽 360 < 视口 375，滚动条占位），可完成编辑。
- 375px 公开 `/music`：同样无横向溢出。
- 截图：`t-106-mobile-studio.png`、`t-106-mobile-public.png`。

### 3.5 控制台

删除拒绝时（0.1.18 验收时）出现：

- 一次预期内的 500（Server Action 拒绝）；
- 根错误页的 `ERROR 页面暂时无法显示`；
- React minified error #441 与 `app_error` 日志。

数据未变化，安全边界有效；但错误页对管理员不够友好。**0.1.19 已由 STUDIO-MUSIC-02 修复**：删除 Action 返回结构化状态，编辑页内联显示「请先勾选删除确认」，不再走 500/根错误边界。上述旧现象保留为 T-106 证据，不再代表当前生产行为。

## 4. 一个测试脚本问题（不是产品 bug）

第一次排序验证时，点击「上移」后 `waitForURL("/studio/music")` 因为 URL 本来就是该路径而立即返回，随后跳转公开页，取消了仍在提交的 Server Action；审计中没有 `music.move`。第二次改为等待 POST 响应 + reload 后，排序 index 10 → 9，符合预期。

同一轮还遇到一次 Windows 本地 `EPERM`：原子 rename 被临时文件锁影响，发生在被取消的第一次排序请求中；后续写入正常。生产是 Linux，`rename` 覆盖为原子操作，不走这个 Windows 文件锁路径。若以后要在 Windows 上频繁开发，可给 `writeJsonFile` 的 rename 加 `EPERM/EBUSY` 重试；本次未改代码。

## 5. 生产确认

T-106 结束后：

- 生产 `/music` 200，10 行，0 推荐胶囊，0 iframe/audio；
- 生产 `data/studio/music.json` 仍不存在；
- 生产 `audit.log` 仍为 4 行（测试前基线）；
- 生产容器 `youju:0.1.18` healthy；
- 生产 HTML 无 `T-106` 字符串。

临时数据库、临时管理员、TOTP secret、会话 Cookie、`.tmp/t106/studio` 已删除；截图保留在 `docs/verification/`。

## 6. 后续

1. **STUDIO-DATA-01**：已完成，见 `docs/verification/studio-data-01.md`。
2. **STUDIO-MUSIC-02**：已完成（0.1.19）；结构化错误 + 内联提示 + 拒绝审计。其他未预期写失败仍按 500 处理。
3. 可选：Windows 下 `rename` 重试，降低本地开发偶发 `EPERM`。
