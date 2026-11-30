# P4-2 撤销链路重新验收（A1–A5）

> 日期：2026-11-26
> 结论：**P4-2 认证/权限/SSE 撤销链路重新验收通过，正式冻结。**
> 范围：A1 Hub `sessionId`、A2 统一撤销 service + 4 入口、A3 建连续验、A4 60s 心跳、A5 HTTP sign-out；以及原 P4-2 认证/权限/TOTP/限流回归。
> 边界：仅本机；未部署、未连 VPS、未执行生产 migration、未 commit/push；play 仍 404；P4-1 仍冻结。

## 1. 最终回归结果

```text
A5 定向：1 文件 / 7 项通过
P4-2 重点：7 文件 / 31 项通过
全量 verify：40 文件 / 228 项通过
lint / typecheck / build / standalone：通过（退出码 0）
```

独立复跑命令与结果均留存在本次验收过程中；测试前使用 `docs/team/locks/test.lock`，结束后已删除。

## 2. A1–A5 完整撤销链路

| 入口 | 行为 | 断连时机 | 证据 |
|---|---|---|---|
| `logout-all` | 统一 service 按被删 SessionIDs | 事务提交后即时 | A1+A2 验收 |
| admin 单用户撤销 | service + 同事务审计 | 即时，仅目标用户 | A1+A2 |
| admin 全量撤销 | service 按全部被删 IDs | 即时 | A1+A2 |
| TOTP 旧 Session 撤销 | service 保留新 Session | 即时，新 Session 保持 | A1+A2 |
| HTTP sign-out | Better Auth 成功后 `revokeSessionById` | 成功后即时，仅当前 Session | A5 |
| 封禁 | 删除全部 Session + `disconnectUserEverywhere` | 即时全断 | 原 P4-2 + A1/A4 |
| CLI `reset-2fa` / `revoke-all-sessions` / `create-admin` | 独立进程删 Session | 60s 心跳兜底 | A4 |
| 自然过期 | 无主动删除 | 60s 心跳兜底 | A4 |

## 3. 静态检查：Session 删除入口

`src/**` 与 `scripts/**` 中 `session.deleteMany` / `session.delete`：

- `src/platform/auth/session-revocation.ts`：统一 service（4 个函数）。
- `src/platform/auth/totp.ts`：`resetAdminTotp` CLI 路径；**例外**，A4 心跳兜底。
- `src/app/api/admin/users/[id]/status/route.ts`：封禁；**例外**，全删 + `disconnectUserEverywhere`。
- `scripts/create-admin.ts`、`scripts/revoke-all-sessions.ts`：CLI；**例外**，A4 心跳兜底。
- Better Auth 内部 sign-out 删除：框架内部，A5 在其成功后精确断连。

结论：HTTP Session 管理入口均已复用统一 service；没有新的散落删除路径。

## 4. 关键保障复核

- **精确断连 / 多设备隔离**：A1/A2/A4/A5 测试均验证同用户其他 Session 不受影响。
- **封禁全断**：原 `p4-2-2-1` 5/5 保持通过。
- **A3 建连续验**：subscribe → 二次校验 → ready；失败不发 ready；listener 计数归零。
- **A4 心跳**：ready 后 60s 启动；只查 Session；连续 3 次 DB 失败关闭；timer/listener 清理。
- **A5 sign-out**：Better Auth 成功后精确断连；失败不断连；重复/无效/已断开幂等；响应与 Set-Cookie 保持。
- **cleanup 兼容**：close 幂等；心跳 timer、ping timer、listener、abort 监听统一清理。

## 5. 剩余风险 / 未验证

- **CLI 撤销与自然过期不是即时断连**：依赖 A4 60 秒心跳；500 连接同相位时受 10 并发排队，不能承诺严格 60 秒上界。
- **500 条真实 SSE 长压测未做**：当前是 500 次查询模拟 + timer/内存估算。
- **真实浏览器 / Caddy / VPS / 重启未验证**：属于 P4-4；本轮不能替代。
- `getCurrentSession` 在 sign-out 前失败时无法精确断连；sign-out 仍成功，A4 兜底。
- `revokeSessionById` 事务失败未单独注入真实故障；代码捕获并有 A4 兜底。
- 生产 Cookie/CSP/HTTPS/真实反代行为仍属 P4-4。

## 6. 冻结声明

P4-2 认证/权限/TOTP/限流以及本次 A1–A5 SSE 撤销链路**重新冻结**。

后续修改以下范围必须先说明理由并重新验收：

- Session 撤销 service、Hub `sessionId` / 断连方法；
- SSE 建连续验、心跳、sign-out 包装；
- 认证/权限/TOTP/限流；
- `p4-2` 相关测试与验收基线。

## 7. 相关文档

- 提案：`docs/decisions/p4-2-session-revocation-proposal.md`
- 审查：`docs/verification/p4-2-proposal-review.md`
- A1+A2：`docs/verification/p4-2-a1-a2-acceptance.md`
- A3：`docs/verification/p4-2-a3-acceptance.md`
- A4：`docs/verification/p4-2-a4-acceptance.md`
- A5：`docs/verification/p4-2-a5-implementation.md`
- 原 P4-2：`docs/verification/p4-2-final-acceptance.md`
