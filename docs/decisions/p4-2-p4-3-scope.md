# P4-2 / P4-3 范围决策（含实施状态）

> 日期：2026-11-26
> 状态：**范围与目标决策已冻结（2026-11-26）；P4-2.3 管理员 TOTP 已本机实现；P4-2 其余项/P4-3 未实施；play 继续统一 404**
> 依据：`docs/decisions/p4-lightweight-production-standard.md`、`docs/decisions/p4-risk-register.md`、`docs/decisions/p4-hub-phase-3-2-release-readiness.md`、`docs/verification/p4-hub-track-a-deployment-acceptance.md`
> 边界：本文只回答目标、范围、依赖、验收条件；不创建服务、不安装依赖、不修改配置、不连接 VPS、不 commit/push。

---

## 0. 目标决策（2026-11-26）

- **play 目标**：小范围朋友测试，不公开开放；优先控制用户数量、反馈范围和维护成本。
- **管理员 TOTP**：开放 play 前强制满足，包含恢复码；不是可选增强项。
- **P4-1**：等真正准备开放朋友测试时再单独授权；真实 VPS 生产备份 + 至少一次独立恢复完成前，不开放 play。
- **当前范围**：不因为规划提前连接 VPS、不接入 P4-1、不修改生产配置。
- **实施状态（2026-11-26）**：P4-2.1–2.6 已完成本机实现与报告级验收；P4-2.7 最终回归通过（35/179 + 重点 31 项），认证与权限范围冻结，报告级验收通过；P4-3.1 可观测性只读盘点完成，P4-3 实现未开始；play 仍未开放。

---

## 1. 结论

当前阶段继续稳定维护个人站，**不开放 play**。

play 的目标是小范围朋友测试，不是公开游戏平台；这决定了下述门槛只需覆盖真实朋友使用，而不是公开运营。

如果未来要开放 play，最低门槛不是“把 Caddy 的 play 404 改成反代”，而是同时满足：

1. P4-1：真实生产备份 + 至少一次独立恢复；
2. P4-2：管理员 TOTP、认证/授权、Cookie/限流/审计等公开面安全底线；
3. P4-3：可定位的结构化日志、健康检查、失败可见性；
4. P4-4：play 反代、SSE 和重启恢复验证。

其中 **P4-1 是开放 play 的硬门禁**；P4-2/P4-3 可以先开发和本机验证，但不能替代 P4-1。

---

## 2. P4-2：开放 play 前的最低安全范围

### 2.1 必须满足

| 领域 | 最低要求 |
| --- | --- |
| HTTPS | 证书有效；HTTP → HTTPS；HSTS；Caddy 安全头保留 |
| Cookie | 生产 Cookie `Secure` / `HttpOnly` / `SameSite=Lax`；host-only，不设置 `Domain=.kacyraho.site` |
| 认证 | Better Auth 保持单一体系；长期游戏/管理接口要求注册账号；游客仅用于快速游戏 |
| 注册 | 邀请码控制；事务内占用/回滚；不开放无邀请公开注册 |
| 管理员 | 强密码；管理入口不公开；**管理员 TOTP + 恢复码为开放 play 的硬性要求** |
| 授权 | `requireUser` / `requireRegistered` / `requireAdmin`；资源归属在 service 层校验；客户端字段不可信 |
| 审计 | 管理员高风险操作写 `AdminAuditLog`；登录/失败/封禁/撤销有记录 |
| 撤销 | 封禁立即撤销 Session；支持全量 Session 撤销 |
| 限流 | 登录/注册/游客/房间加入/动作/聊天/SSE 均有限流；SSE 每用户每局 ≤2 |
| Origin/CSRF | 依赖 Better Auth Origin 校验；平台 mutation 校验 Origin/APP_URL 同源 |
| 输入/输出 | Zod 校验；纯文本渲染；错误页不含堆栈/SQL/路径/内部错误 |
| Secret | `BETTER_AUTH_SECRET` 仅 VPS `.env` 600；不进日志/仓库/镜像；轮换 runbook + 至少一次演练 |
| Host 隔离 | 根域 `/api/*` 404、无 Cookie；play 仅保留游局路径；未知 Host 不进入应用 |
| CSP | 至少 Report-Only，确认无高危违规；是否强制 nonce/hash 由开放前单独确认 |

### 2.2 暂不要求

- 商业 WAF、企业 SSO、多管理员体系、复杂密钥管理平台。
- 对所有玩家强制 TOTP；最低要求是管理员 TOTP。
- 完整第三方渗透测试；可用现有回归测试 + 手工边界检查替代。
- 50 SSE 连接或企业级压力测试；5 连接短测即可。

### 2.3 P4-2 验收

- 生产 Cookie 属性实测；
- 管理员 TOTP/恢复码可用；
- 未登录/越权/被封禁用户访问被拒绝；
- 资源归属和角色提升被拒绝；
- 登录/房间/动作/聊天/SSE 限流生效；
- 根域 API/Cookie 隔离不回归；
- 日志/错误页无 Secret、堆栈、SQL、路径；
- Secret 轮换演练通过。

---

## 3. P4-3：不引入付费服务的最低日志与健康检查

### 3.1 必须满足

| 领域 | 最低要求 |
| --- | --- |
| 结构化日志 | JSON；时间、级别、route、requestId、状态码、耗时、错误码；不记录密码、Session、Cookie、完整 state、动作 payload、聊天正文、邮箱明文、IP 原文 |
| 日志轮转 | Docker `json-file` 已有 `max-size: 10m`、`max-file: 3`；磁盘空间人工检查 |
| 健康检查 | `/api/health` 检查 DB 可用性；容器 healthcheck 使用内部端点；根域/play 公网 health 404 |
| 失败可见性 | 部署、迁移、备份、恢复失败有结构化日志；如已配置飞书 webhook，可发送事件；不强制新增付费服务 |
| 磁盘/容器 | 每周/每月人工执行 `docker compose ps`、`df -h /`、`docker system df`；不搭建 Prometheus/Grafana/Sentry |
| SSE | 5 连接短测；连接上限、心跳、断开清理；不做 50 连接 10 分钟压测 |
| 维护/回滚 | 使用 `docs/ops.md`、`deploy/README.md`、`docs/verification/p4-hub-operations-baseline.md`；不要求值班体系 |

### 3.2 暂不要求

- Prometheus、Grafana、Sentry、Uptime 平台或付费监控。
- 完整指标体系和自动告警平台。
- Healthchecks.io 等外部死信服务；如未来免费且愿意维护，再单独评估。
- 维护模式/只读模式可以先文档化，不设为开放 play 的硬门禁。

### 3.3 P4-3 验收

- 日志可定位一次请求/错误，且不含 Secret/敏感正文；
- 内部 `/api/health` 200，公网根域/play health 404；
- 人为制造一次迁移/备份失败，日志或已配置通知可见；
- 磁盘/容器/证书检查可人工执行；
- SSE 5 连接短测通过；
- 重启后日志/健康检查仍可用。

---

## 4. P4-1 依赖关系

### 4.1 P4-1 当前状态

- 本机真实 age 31/31；多 recipient/轮换/取回本机 7/7；
- 生产 identity 已生成并本地验证；
- **未配置 VPS recipient，未执行 VPS 生产备份，未做独立恢复，P4-1 未签署。**

### 4.2 开放 play 前 P4-1 必须完成

1. VPS 配置 recipient，完成至少一次真实生产备份（`.db.gz.age` + `.sha256` + `.meta.json`）。
2. 从备份恢复到独立环境/临时库，`restore-smoke` + 基本业务 smoke 通过。
3. 验证错误 identity、损坏备份、缺失 recipient 等失败注入。
4. 记录 recipient/identity 保管、恢复步骤和实际证据。
5. 不把本机测试结果等同于 VPS 生产验收。

### 4.3 依赖矩阵

| 工作 | 能否先于 P4-1 做 | 开放 play 前是否必须 |
| --- | --- | --- |
| P4-2 认证/授权/TOTP/限流/审计 | 可以开发和本机验证 | **是** |
| P4-2 HTTPS/Cookie/Host 隔离 | 个人站已验证，play 需复验 | **是** |
| P4-3 结构化日志/健康检查 | 可以 | **是** |
| P4-3 备份/迁移失败可见性 | 日志部分可以；真实备份失败注入依赖 P4-1 | **是** |
| P4-1 生产备份 + 独立恢复 | 本身就是独立门禁 | **是（硬门禁）** |
| P4-4 play 反代/SSE/重启 | 依赖 P4-2/P4-3 配置 | **是** |

**结论：P4-2/P4-3 可以先做，但 play 开放必须等 P4-1 真实备份与独立恢复通过。P4-1 不能由 P4-2/P4-3 的完成替代。**

---

## 5. 推荐顺序（未来如决定开放 play）

```text
P4-1 真实生产备份 + 独立恢复
  ↓
P4-2 认证/授权/TOTP/Cookie/限流/审计
  ↓
P4-3 日志/健康检查/失败可见性
  ↓
P4-4 play 反代 + SSE 5 连接 + 重启恢复
  ↓
小范围朋友测试 → 再决定是否公开
```

P4-2/P4-3 的实现可以并行，但上面的门禁顺序不能跳过。

---

## 6. 当前不做的事

- 不开放 play；不把 play 404 改成反代。
- 不接入 P4-1；不配置 `BACKUP_AGE_RECIPIENT` 或备份任务。
- 不安装 TOTP/CSP/日志新依赖。
- 不增加监控平台或付费服务。
- 不修改 Caddy/Compose/env/数据库。
- 不 commit/push。

---

## 7. 已决定与待执行

**已决定：**

1. **play 目标**：小范围朋友测试，不公开开放。
2. **管理员 TOTP**：开放 play 前强制满足，包含恢复码。
3. **P4-1**：等准备开放朋友测试时再单独授权；真实 VPS 备份 + 独立恢复完成前不开放 play。
4. 当前不因规划提前连接 VPS、不接入 P4-1、不修改生产配置。

**待执行（均需单独授权）：**

1. P4-2/P4-3 的本机开发与验证。
2. P4-1 真实生产备份与独立恢复。
3. P4-4 play 反代、SSE 和重启恢复。
4. 小范围朋友测试的开放时点。
