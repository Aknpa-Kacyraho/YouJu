# 游局 UI P1-D 首页文案清理验收

> 日期：2026-11-27
> 结论：**D 通过，T-019 转 DONE；C/E 未做。**
> 边界：仅首页文案/入口；未改 API、Health、路由权限、生产配置、认证/Session、视觉体系；未部署、未 commit；play 仍 404。

## 1. 最终文案

- Hero：快速游戏实时开局，长期游戏仍在开发中；不需要下载客户端，只需要房间码。
- 快速游戏：`可体验`；4–6 人实时开局；当前可在房间内体验示例牌局。
- 长期游戏：`开发中`；4–20 人异步对局；开发中，暂未开放。
- Footer：`游局 · 浏览器多人游戏` + “进入房间”。

## 2. 移除项

- 头部 `P1 · 房间测试`
- 两张卡的 `计划中`、`P2/P3 上线`
- 技术状态区（SQLite/Prisma、SSE 冒烟、服务器权威）
- 页脚 `/api/health`、`/api/dev/sse`
- 页脚“第一阶段技术基座”
- 无用 import：`ArrowUpRight`、`Database`、`Radio`、`ShieldCheck`

## 3. 链接

- Header：`/rooms`
- Footer：`/rooms`
- 无 API/dev 链接、无外部死链、无未实现路由链接。
- 实测点击 `/rooms`：未登录时正常跳转 `/enter`，不是死链。

## 4. 测试

`npm run verify`：**通过**，退出码 0（51 文件 / 273 项 + build + standalone）。

## 5. 浏览器验收

| 视口 | 结果 |
|---|---|
| 1440px | 无横向溢出；无 P1/P2/P3、计划中、API/dev、第一阶段、SQLite、SSE 冒烟残留 |
| 375px | 无横向溢出；卡片单列、footer 正常换行 |

截图：

- `docs/verification/play-ui-d-1440.png`
- `docs/verification/play-ui-d-375.png`

## 6. 已知边界

- `BROWSER MULTIPLAYER` 是既有氛围标签，不是阶段文案，保留。
- Header/Footer 的 40px 触控高度属于 C（44px 扫尾），未在 D 改。
- 未做视觉重设计、排版 token、字号/字重调整。
- 未改 API/Health/路由/权限/生产。

## 7. 结论

D 通过。C（a11y/触控）与 E（排版）继续待批准。
