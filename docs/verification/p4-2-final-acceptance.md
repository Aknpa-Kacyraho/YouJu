# P4-2 最终回归与冻结验收

> 日期：2026-11-26
> 状态：**本机最终回归通过；P4-2 认证与权限范围冻结；报告级验收通过（2026-11-26）；未部署；play 仍 404；P4-1 冻结**
> 2026-11-26 A1–A5 撤销链路重新验收通过，见 `p4-2-final-reacceptance.md`；冻结状态延续，全量基线更新为 40 文件 / 228 项。
> 范围：P4-2.1–P4-2.7 的最终验证、风险汇总与冻结记录
> 不包含：生产部署、VPS、生产 migration、P4-1、P4-3、P4-4、commit/push

---

## 1. 最终回归结果

```text
npm run verify
35 个测试文件 / 179 项测试通过
lint / typecheck / build 通过
```

重点回归：

```text
7 个测试文件 / 31 项测试通过
- p4-2-2-1-sse-revocation
- p4-2-3-admin-totp
- p4-2-4-2-admin-rate-limit
- p4-2-6-room-level-rate-limit
- p4-2-2-permission-matrix
- persistent-submission
- persistent-view
```

覆盖 TOTP、管理员限流、SSE 撤销、游客/长期游戏权限与投影边界。

---

## 2. 路由权限矩阵复核

当前 API：**42 个 route 文件 / 46 个处理函数**。

| 范围 | 数量/结果 |
| --- | --- |
| `/api/admin/**` | 16 文件 / 18 处理函数；全部 `requireAdmin` + 限流 |
| 管理 mutation 同源校验 | 全部保留 |
| TOTP 辅助端点 | `enable`（adminIdentity）、`get-totp-uri` / `generate-backup-codes`（admin）、`verify-*`（Better Auth 2FA）；均有 `no-store` |
| 房间/游戏/长期游戏 | `requireUser` 或 `requireRegistered` + service 资源校验 |
| SSE | 成员/玩家校验 + 连接上限；权限撤销已修复 |
| 公开端点 | `guest`、`register`、`auth` catch-all、`health`、生产 404 的 `dev/sse` |

无 `requireUser`/`requireRegistered`/`requireAdmin` 的 mutation 仅剩：

- Better Auth catch-all；
- TOTP `enable` / `verify-*` / `get-totp-uri` / `generate-backup-codes`（均有各自门禁或 Better Auth 2FA Cookie）；
- `guest` / `register`（公开包装，固定产品语义）。

静态检查确认：

- 18 个管理处理函数全部 `requireAdmin`；
- 18 个管理限流调用与处理函数对应；
- 管理 mutation 同源校验保留；
- 房间 close/leave、logout-all 已补齐限流。

---

## 3. 关键回归项

| 项 | 结果 |
| --- | --- |
| 管理员 TOTP 绑定、旧 Session 撤销、恢复码一次性 | 通过 |
| TOTP 辅助端点管理员门禁、密码校验、`no-store` | 通过 |
| 管理端点 429/`Retry-After`、管理员隔离 | 通过 |
| SSE 离房/关房/封禁撤销、多房间隔离、重连鉴权 | 通过 |
| 游客可用房间/快速游戏；长期游戏拒绝游客 | 通过 |
| 非成员/非玩家/非房主越权拒绝 | 通过 |
| 投影不泄漏完整 state/他人秘密 | 通过 |
| 邀请邮箱掩码 | 通过 |
| 管理审计不再包含邮箱明文 | 通过 |
| `logout-all` / room close / leave 限流 | 通过（close/leave 有 HTTP 测试；logout-all 为防御性限制） |

---

## 4. Migration 与测试环境隔离

- migration 文件：9 个。
- `prisma migrate diff --from-migrations ... --to-schema ...`：**No difference detected**。
- `data/test.db`：9 个 migration 已应用，`Database schema is up to date`。
- `tests/global-setup.ts` 每次测试前删除并重建 `data/test.db`，仅使用测试库。
- `data/youju.db`：未修改；仍有两条 pending：
  - `20261124120000_p3_3_snapshot_attempt_identity`
  - `20261126120000_p4_2_3_admin_totp`
- 未对开发库或生产库执行 migration。
- 未发现 P4-2 期间遗留临时数据库/进程文件。

> 开发服务器若要使用开发库，需先运行 `npm run db:migrate`；本轮未执行。

---

## 5. 已接受风险与遗留事项

| 项 | 状态/归属 |
| --- | --- |
| Session token 数据库明文 | 接受风险；依赖 DB 权限、加密备份与撤销；P4-1 |
| 生产备份、独立恢复、加密/异地副本 | P4-1，冻结 |
| 生产管理员绑定 TOTP | P4-4 上线验收 |
| 生产 Cookie `Secure`、CSP、HTTPS 实测 | P4-4 |
| 结构化日志、告警、失败可见性、`LOG_LEVEL` 未读取 | P4-3 |
| 健康检查公开访问 | 留给 P4-4 决定 |
| 认证前 IP 粗限流 | 已排除，本轮不引入新层 |
| 邀请列表分页 | 已排除，规模增长后再处理 |
| `logout-all` 限流局限 | 成功调用删除当前 Session；限流主要覆盖多 Session/并发窗口，已记录 |
| 进程内限流/SSE 状态 | 单实例假设；P4-4 不得多实例部署 |
| `dev/sse` | 生产 404；P4-4 验证 `NODE_ENV` |

已解决的低风险项：

- 管理审计邮箱明文 → 已移除，保留 targetId；
- TOTP 辅助端点 → 管理员包装 + `no-store`，不重复写敏感审计；
- logout-all / room close / leave → 已补小限流。

---

## 6. 冻结决定

- **冻结 P4-2 认证与权限范围**：后续不再新增认证、权限、TOTP、限流功能；如需变更，先说明理由并重新验收。
- P4-2 本机开发阶段完成，待报告级验收。
- 下一阶段：P4-3 可观测性（本机）。
- P4-1 继续冻结；P4-4 最后处理生产 TOTP 绑定、Cookie、CSP、play 反代与 SSE。
- play 继续 404。

---

## 7. 边界

- 未连接 VPS、未部署、未执行生产 migration；
- 未接入 P4-1；未开放 play；
- 未 commit / push；
- 本轮只做验证与文档，未新增功能代码。
