# T-074 验收：2p《共谋》多人核心安全

> 日期：2026-11-28
> 结论：**2p《共谋》的权限隔离、并发/重复提交、Session 撤销、结束后拒绝、人数校验通过专项矩阵；未发现越权或状态破坏。**
> 边界：单实例、本地测试库；未部署、未连 VPS、未执行生产 migration、未 commit。play 仍 404。
> 验证时点：专项完成时全量 **56 文件 / 308 项**；加入反馈入口后最终 **57 文件 / 311 项**。

## 1. 测试

新增 `tests/integration/coop-station-security.test.ts`：**4/4 通过**；全量 `npm.cmd run verify`：**56 文件 / 308 项通过，退出码 0**。

测试走真实 HTTP Route Handler + 真实 Better Auth Session + 真实 SQLite 测试库，不是直接调用纯函数。

## 2. 覆盖矩阵

### 2.1 权限隔离

- 房主/队友 `GET /api/games/:id` 均 200；非对局玩家 403。
- 房主与队友的私有线索互不出现在对方 API 响应中；响应 JSON 不含 `zoneModule` / `zoneCell`，不含完整 `state`。
- 请求体伪造 `actorId`：`gameActionSchema` 忽略未知字段，落库 `GameAction.actorId` 是 Session 用户，不是伪造值。
- 非当前座位行动 422；公开他人线索 422（`CLUE_NOT_YOURS`）。
- 1 人房 / 3 人房启动 2p `coop-station` 均 422，不产生 Game。

### 2.2 重复提交与并发

- 同一 actor、同一 `actionId`、同一 `type` 重复提交：第二次 200 `idempotent: true`，revision 不变。
- 另一 actor 复用同一 `actionId`：409 `CONFLICT`。
- 同一当前玩家并发提交两个不同 `actionId` 的 `pass`：
  - 恰好 1 个 200，另 1 个 409/422；
  - `GameAction` 只落 1 条；
  - Game revision 只 +1。
- 平台既有 `revision` 条件更新 + `actionId` 唯一约束生效，没有双写/跳回合。

### 2.3 Session 撤销

- `revokeUserSessions({ userId: host })` 后：
  - `GET /api/games/:id` → 401；
  - `POST /api/games/:id/actions` → 401；
  - `GET /api/games/:id/stream` → 401；
  - 未撤销的队友仍可 200 读取。
- 平台既有 P4-2 A3/A5 已覆盖“连接建立后撤销会断流”的 SSE 链路（`p4-2-a3-sse-revalidation.test.ts`、`p4-2-a5-signout.test.ts`、`session-revocation.test.ts`）；本测试补的是《共谋》对局入口在撤销后的拒绝。

### 2.4 结束态

- Game 标记 `FINISHED` 后，新 action 返回 409 `GAME_FINISHED`，不会改写状态。
- 正常结束路径（压力失败/房间 FINISHED/rematch）另见 `tests/integration/coop-station-engine.test.ts` 与 `t-072-073-coop-web-acceptance.md`。

## 3. 未覆盖 / 残余风险

1. **未做真实网络乱序/延迟注入**：并发用本地 Promise.all + SQLite 事务验证；真实公网重试/双标签页仍需上线后观测。
2. **未做多实例**：平台是单实例，SSE Hub/限流器/调度器为进程内状态；本测试不证明多实例安全。
3. **未重跑完整 P4-2 矩阵**：本次只补《共谋》专项；P4-2 认证/权限/SSE 撤销仍按既有冻结验收，不因本测试重开整个阶段。
4. **限流**：沿用平台通用 action/view/SSE 限流与既有测试；本次未单独复测 429 的退避文案。
5. **真实浏览器多标签页/移动端**：T-073 已做双 context 流程；本测试不替代真实设备。

## 4. 结论

对 2p《共谋》而言，越权读、越权写、伪造身份、重复提交、并发写、撤销后访问、结束后写入均被平台层拒绝或幂等处理；可以进入“上线后真实玩家反馈”前的剩余门禁（P4-1、生产迁移、反馈入口），但 play 仍不开放。
