# T-059 大厅快速开局（UI 安全实现）

> 日期：2026-11-27
> 状态：实现完成，等待浏览器验收
> 范围：`/rooms` 快速开局入口，仅调用现有 `POST /api/rooms`
> 边界：未改 API/状态机/权限/规则/SSE；未新增依赖；未部署/commit；play 仍 404

## 1. 产品判断

- 快速开局成立：当前 `demo-quick` 需要 4–6 人；创建默认 `maxPlayers=6`、名称“快速开局”的 LOBBY 房间，房主进入后显示邀请码，等待朋友加入。
- 不自动开始游戏（demo-quick 需要至少 4 人，自动开始会被服务端拒绝）；不自动复制邀请码（进入房间后由现有“复制邀请码”按钮完成）。
- 保留现有手动创建/加入表单，快速开局是额外的次要主操作。

## 2. 修改文件

- `src/components/rooms/RoomForms.tsx`
  - 新增 `QUICK_START_NAME = "快速开局"`、`QUICK_START_MAX_PLAYERS = 6`。
  - `pending` 增加 `"quick"`。
  - 新增 `quickStart()`：`fetchWrite("/api/rooms", { name: "快速开局", maxPlayers: 6 })`，成功 `router.push("/rooms/{code}")`；失败显示既有 `error` alert；超时/网络中断提示“快速开局结果未知，请刷新页面确认后再试”，不自动重试。
  - 在身份条与创建/加入双卡片之间加入快速开局 panel；按钮 `min-h-11` + 共享 `FOCUS_RING`，`flex-wrap`/`min-w-0` 适配 375。
- `docs/decisions/a-rematch-and-quick-start.md`：T-058 方案。
- `docs/verification/t-059-quick-start.md`（本文件）
- `docs/team/play/STATUS.md`、`MEMORY.md`

未改：API、platform、房间状态机、game rules、SSE、权限、schema、site/hub/root error/globals。

## 3. 行为

| 场景 | 行为 |
|---|---|
| 点击快速开局 | POST `/api/rooms`，body `{ name: "快速开局", maxPlayers: 6 }` |
| 创建成功 | 跳转 `/rooms/{code}`，房间 header 显示邀请码和现有复制按钮 |
| 创建失败（4xx/5xx） | 显示服务端通用错误，`role="alert"` |
| 网络超时/中断 | 显示“快速开局结果未知，请刷新页面确认后再试” |
| 离线 | 按钮 disabled；顶部离线提示 |
| 手动创建/加入 | 原表单、原逻辑不变 |
| 自动开始/自动复制 | 不做 |

- 快速开局按钮 disabled 当 `pending !== null || !isOnline`；连续点击不会重复创建。
- 房间名固定“快速开局”（2–30 字，满足现有校验）；重复房间名允许。
- maxPlayers=6 与 `demo-quick` 4–6 人一致；不是自动匹配，仍需邀请朋友。

## 4. 视觉 / 触控 / 焦点

- 快速开局 panel 使用 `border-brand/30 bg-brand/10`，与游局品牌金一致；没有新视觉体系。
- 按钮 `min-h-11`（44px）、`text-[15px]`、共享 `FOCUS_RING`；hover `bg-brand/15`。
- panel `flex flex-wrap` + 文本 `min-w-0`；375px 按钮换行不横向溢出。
- 错误复用现有 `role="alert"`，不新增重复 live region。

## 5. 验证

按任务要求只运行：

- `npm.cmd run lint`：**通过**
- `npm.cmd run typecheck`：**通过**

未运行 `verify`/测试/build；总设计师最终全量验证与浏览器创建→进入→邀请码验收。

静态检查：

- 代码无 API/platform/schema/game rules 改动；只调用现有 `POST /api/rooms`；
- 快速开局按钮 44px + 焦点；
- 无新增依赖；无 `outline-none`/`min-h-10`（play 范围）。

## 6. 未验证 / 风险

- 未实际浏览器点击快速开局；需要验证创建成功、房间码显示、4 人以上开局仍由现有条件控制。
- 固定“快速开局”名称可能产生多个同名房间，这是允许的；若产品希望自定义名，可后续加输入。
- 快速开局不解决“同房间再来一局”；rematch 方案见 `docs/decisions/a-rematch-and-quick-start.md`，平台部分未实施。
- 未改业务/API/规则/SSE/权限；未部署/commit；play 仍 404。

## 7. 总设计师验收（2026-11-27）

- 浏览器点击“快速开局”：成功进入 `/rooms/8TFNEVEH`，标题“快速开局”，1/6 人，邀请码与复制按钮正常。
- 失败注入 POST `/api/rooms` 500：单条 `role=alert`“快速开局失败测试”，停留在 `/rooms`，无重复创建。
- 375/1440 无横向溢出；按钮 44px；焦点共享品牌金。
- 截图：`t-059-quick-start-375.png`、`t-059-quick-start-1440.png`、`t-059-quick-start-failed-375.png`。
- 最终 `npm run verify` 51/273 通过。
