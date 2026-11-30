# P4-3 P1 阶段二：Games actions/submissions 请求完成日志

> 日期：2026-11-26
> 状态：**仅 actions POST + submissions POST；其他 games 只读/SSE 未做；P2 未做；P1 冻结待总设计师宣布**
> 范围：`POST /api/games/[gameId]/actions`、`POST /api/games/[gameId]/submissions`
> 依据：`docs/verification/p4-3-p1-stage2-rooms-acceptance.md`、`src/lib/with-api-logging.ts`

---

## 1. 覆盖 / 跳过矩阵

| Route / handler | 是否加 | 理由 |
|---|---|---|
| `POST /api/games/[gameId]/actions` | **加** | QUICK 动作写入、幂等/revision、游戏结束；高排障价值 |
| `POST /api/games/[gameId]/submissions` | **加** | 长期游戏提交、revision/幂等、状态窗口；高排障价值 |
| `GET /api/games` | 不加 | 只读列表 |
| `GET /api/games/[gameId]` | 不加 | 只读投影 |
| `GET /api/games/[gameId]/history` | 不加 | 只读公开历史 |
| `GET /api/games/[gameId]/submissions` | 不加 | 只读自己的提交历史 |
| `GET /api/games/[gameId]/stream` | **不加** | SSE 长连接；现有 `sse_*` 日志负责生命周期，HTTP 完成摘要不适用 |

覆盖 **2 个 mutation handler**；5 个 GET/SSE 跳过。

---

## 2. 修改文件

| 文件 | 改动 |
|---|---|
| `src/app/api/games/[gameId]/actions/route.ts` | 包装 POST |
| `src/app/api/games/[gameId]/submissions/route.ts` | 只包装 POST；GET 保持未包装 |
| `tests/integration/p4-3-p1-stage2-games.test.ts`（新增） | actions/submissions 成功/失败/敏感字段 |
| `STATUS.md` / `MEMORY.md` | 进度与长期事实 |

未改：游戏逻辑、revision 校验、权限、限流、响应、SSE、Caddy、schema/migration、依赖、UI。

---

## 3. 测试与覆盖

`tests/integration/p4-3-p1-stage2-games.test.ts`（2 项）+ 复用 `tests/unit/with-api-logging.test.ts`（4 项）→ **6/6 通过**。

| 场景 | 证据 |
|---|---|
| actions 成功 | QUICK `add` 200；`http_request` info，requestId 一致 |
| actions 非法动作 | `not-a-real-action` 422；只记摘要 |
| actions 非玩家 | outsider 403；只记摘要 |
| actions 对局结束 | 结束后 action 409；只记摘要 |
| submissions 成功 | 长期游戏首次提交 200；只记摘要 |
| submissions 非参与者 | outsider 404；只记摘要 |
| submissions 状态不允许 | Day 改为 LOCKED 后提交 409；只记摘要 |
| 异常 | wrapper 单测：throw → `http_request` 500 + `unhandled_api_error` 各 1 次；AppError → 4xx 无 detail |
| requestId | 两个 route 的摘要均与请求 `x-request-id` 一致 |
| 敏感字段 | action secret/actionId/type、submission payload/requestId/value 不出现在摘要；wrapper 单测覆盖 email/password/token/Cookie |
| 响应/权限/游戏状态 | 动作/提交状态码断言；全量既有 game/persistent 测试通过 |

日志样例（actions 成功）：

```json
{"at":"2026-11-26T12:00:00.000Z","level":"info","event":"http_request","requestId":"req-games-batch-1","route":"/api/games/[gameId]/actions","method":"POST","status":200,"durationMs":2.8}
```

业务失败（warn）：

```json
{"at":"2026-11-26T12:00:01.000Z","level":"warn","event":"http_request","requestId":"req-games-batch-1","route":"/api/games/[gameId]/submissions","method":"POST","status":409,"durationMs":1.1}
```

---

## 4. 验证

```text
npm.cmd run verify
lint 通过
typecheck 通过
50 个测试文件 / 260 项通过
build / standalone 通过
```

测试前创建 `docs/team/locks/test.lock`，完成后已删除。

---

## 5. 未覆盖 / 边界

- 仅 actions/submissions POST；games 只读与 SSE 未包装。
- P2（告警/logrotate/飞书/Caddy 访问日志/ALS）未做。
- 未做真实浏览器/Caddy/VPS；未改 Caddy。
- 未 commit/push、未部署、未执行 production migration、未新增依赖、未读 `.env`/密钥。
- 未改响应/权限/游戏逻辑；全量测试通过。
- **P4-3 P1 冻结由总设计师最终验收后宣布；本轮不自行宣布。**

---

## 6. 结论

Games 最后批次仅覆盖 actions/submissions POST：成功、非法动作、非玩家、对局结束、非参与者、状态不允许均有摘要证据；敏感动作/提交内容不落日志。完成后暂停，等待总设计师最终验收与 P1 冻结。
