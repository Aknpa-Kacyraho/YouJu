# T-075/T-076 上线门禁清单（2026-11-28）

> 用途：把“可以上线”拆成可逐项授权、可验收的硬门禁。
> 当前结论：**A/B/C/D 已完成；E BLOCKED（生产管理员 TOTP 未绑定 + ICP 备案审核中，`play` 子域被 DNSPod 拦截）；`play.kacyraho.site` 仍 404。**
> 授权方式：**A→B→C→D→E 顺序授权、自动执行、最后统一报告**；E 仅在 D 通过后开放，D 失败则停止并报告。
> 边界：未 commit/push；未开放 play；未删除数据/备份卷。

## 1. 门禁总表

| 门禁 | 状态 | 证据 / 缺口 |
|---|---|---|
| 2p《共谋》规则/生成/投影 | `PASS` | `t-072-073-coop-web-acceptance.md`；9 单测 + 2 集成 + 120 seeds |
| 2p 真实双人 Web 流程 | `PASS` | 独立双 context；私有线索 0 泄漏；SSE；UI 标记/跳过；375 无溢出 |
| 多人核心安全 | `PASS` | `t-074-coop-multiplayer-security.md`；4/4；权限/并发/重复/撤销/结束态 |
| 本地生产迁移兼容 | `PASS` | `t-075-local-migration-compatibility.md`；旧库副本升级 + 基线恢复 |
| A 只读审计（T-076） | `PASS` | 2026-11-28 VPS 资源/Docker/容器/卷/端口/公开端点已审计；未写服务器；`t-076-production-cutover-20261128.md` |
| P4-1 真实 VPS 备份 | `PASS` | 真实 age 备份 `050158`，sha256/age 头/meta 校验通过 |
| P4-1 真实离线副本 | `PASS` | `D:\YouJu-Backups\...050158...`；本地 sha256/meta/age 头一致 |
| P4-1 独立环境恢复 | `PASS` | WSL2 隔离 Docker + 生产 identity 只读挂载；20 表/8 migrations；smoke ok |
| P4-1 recipient/identity 流程 | `PASS` | `age-keygen -y` 与 VPS recipient 一致；私钥未离开 `D:\YouJu-Secrets` |
| 备份自动化 | `PASS` | `/etc/cron.d/youju-backup` 每日 03:15 + logrotate；staging 残留已修复 |
| 生产 migration 执行 | `PASS` | 停 app → 备份 → `p4_2_3_admin_totp` + `feedback_entry` → 10 migrations；生产 `youju:0.1.2` healthy |
| 反馈入口 | `PASS` | `t-075-feedback-entry.md`；玩家表单 + 管理员列表；3/3；375/桌面 |
| 生产管理员账号 | `PASS` | `kacyraho@163.com` / `Kacyraho`，ADMIN/ACTIVE/account=1/Session=0；密码未入聊天/仓库 |
| 生产管理员 TOTP | `BLOCKED` | TOTP 未绑定；需持有人本人在 `/admin/security` 完成；应用侧绑定/恢复码已本地演练通过（`t-078-admin-totp-browser-drill.md`） |
| 域名备案/接入 | `BLOCKED` | ICP 个人备案已提交、审核中；`play` HTTP 302 DNSPod webblock、HTTPS reset；根域当前可打开但不代表合规。备案完成前 play 不得开放，不得用隧道/镜像绕过 |
| 上线前核心流程/回滚终检 | `BLOCKED` | 管理员 TOTP、域名外部访问、Caddy play 切换、公开 smoke 未完成 |
| play 开放 | `BLOCKED` | `play.kacyraho.site` 仍 404；TOTP 与域名阻塞 |

**T-075 本地门禁**：规则、双人 Web 流程、安全、迁移兼容、反馈入口均 `PASS`，本地部分 DONE。
**T-076 生产门禁**：A/B/C/D `PASS`；E `BLOCKED`（生产管理员 TOTP、Caddy play 切换、公开 smoke）。

## 2. P4-1 执行门禁（T-076，A–D 已执行）

已按以下顺序执行真实备份/恢复；E 仍需管理员 TOTP。

1. VPS 上加载/运行 `youju-tools` 真实 age；宿主机不安装 apt age。
2. 使用生产/生产等效 SQLite 库，执行一致性备份 → gzip → age 加密 → 校验。
3. 备份文件离开 VPS，落到真实离线副本（用户电脑/离线盘），不是同机目录。
4. 在独立机器/隔离环境用离线私钥解密恢复；执行 `integrity_check`、`foreign_key_check`、业务 smoke。
5. 记录实际备份大小、耗时、恢复耗时、RTO/RPO；失败注入（缺 recipient、损坏备份、错误私钥）至少各一次。
6. 生产管理员 TOTP 绑定与登录验证（P4-2 门禁，不重开整个 P4-2）。
7. 结果写入 `docs/verification/`，P4-1 才可签署。

执行参考：`docs/verification/p4-1-real-age-execution-checklist.md`、`docs/ops.md` 第 5 节。

## 3. 反馈入口（已实现）

已按“站内反馈表 + 管理列表”最小版落地：

- `/feedback`：类型（Bug / 玩法建议 / 其他）+ 正文 10–1000 字；游客可用；自动带 Session 用户、真实参与过的对局、房间/路径上下文。
- 新 `Feedback` 表（additive migration）；`BUG` / `IDEA` / `OTHER`；限流 3 次/小时/用户、30 次/小时/IP。
- `/admin/feedback`：ADMIN + ACTIVE + TOTP 验证后可读；时间倒序、cursor 分页；只读。
- 第一版明确不做：回复、状态流转、标记已读、统计图表、复杂筛选、导出。
- 证据：`t-075-feedback-entry.md`；3/3 集成测试；375/桌面截图。

上线后根据真实反馈量再决定是否需要状态、回复和统计；不提前扩大管理模块。

## 4. T-076 上线顺序与状态

1. A 只读审计、B 备份/离线副本、C 独立恢复、D 生产迁移/新镜像：**已完成**。
2. E：管理员账号已创建；应用侧 TOTP 绑定/恢复码已本地演练通过（T-078）；**生产 TOTP 绑定 + ICP 备案审核/接入**：**BLOCKED**。ICP 个人备案已提交、审核中；当前 play 被 DNSPod webblock 拦截。备案完成前不得开放 play，也不得用隧道/镜像绕过给玩家使用。
3. TOTP 与域名恢复后：Caddy play 从 `respond 404` 改为 `reverse_proxy app:3000`，validate + reload。
4. 公开 smoke：play 首页/enter、反馈、游客建房、2p 开局、SSE、私有投影、根域 200、play health 404。
5. 回滚资产保持：旧镜像 `youju:0.1.0`、迁移前备份、未改 Caddy play。
6. 3P/4P 继续等真实 2P 反馈。

## 5. T-076 明确不做

- 不为了试玩再搭 Tailscale/远程原型/staging。
- 不在 VPS 上 `npm ci`/`next build`。
- 不在未备份时执行生产 migration。
- 不把“本地迁移兼容”当成“生产迁移已验收”。
- 不因 2p 切片完成就开放 play 或 commit/push。
