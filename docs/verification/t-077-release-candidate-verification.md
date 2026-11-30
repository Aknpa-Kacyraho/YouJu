# T-077 Release Candidate Verification

> 日期：2026-11-28
> 结论：**当前代码与生产镜像可作为 release candidate；本地全量验证与聚焦安全回归通过。生产仍关闭：play 404，ICP 审核中，管理员 TOTP 未绑定。**
> 边界：T-077 本身未修改 VPS、生产 DB、Caddy/DNS 或 Git；未 commit/push。

## 1. Full verify

```text
Test Files  57 passed (57)
Tests       313 passed (313)
Exit code   0
```

`npm.cmd run verify` 包含 lint → typecheck → test → build；Next standalone 构建成功。

## 2. 聚焦安全回归

命令覆盖 8 个文件，合计 **52 项通过**：

| 范围 | 文件 | 结果 |
|---|---|---|
| 反馈入口 | `tests/integration/feedback.test.ts` | 3/3 |
| 《共谋》多人安全 | `tests/integration/coop-station-security.test.ts` | 4/4 |
| 《共谋》规则/投影 | `tests/unit/coop-station.test.ts` | 9/9 |
| 《共谋》平台集成 | `tests/integration/coop-station-engine.test.ts` | 2/2 |
| Rematch 权限矩阵 | `tests/integration/rematch-permission-matrix.test.ts` | 11/11 |
| TOTP 注册/强制验证 | `tests/integration/p4-2-3-admin-totp.test.ts` | 9/9 |
| 通用游戏 API/幂等 | `tests/integration/game-api.test.ts` | 通过 |
| Rematch 生命周期 | `tests/integration/rematch.test.ts` | 通过 |

关键断言：

- `/admin/feedback`：未登录 401、普通玩家 403、未绑定 TOTP 管理员 403、已验证管理员 200；撤销 Session 后 401。
- 私有投影：对局中不含 solution、他人未公开线索；结束后才公开。
- Rematch：非房主/非成员/错误状态拒绝；新旧局访问边界；并发/重复只成功一次。
- 游戏动作重复提交：同 actor/actionId 幂等；跨 actor 冲突；并发只落一条。
- TOTP 重复绑定不替换现有 secret；旧验证器代码仍有效。

## 3. Migration 历史

- 当前 migration 总数：**10**
- 最新：`20261128043823_feedback_entry`
- 本轮 T-077：**没有新增 migration，没有修改既有 migration**
- fresh test DB 每次由 `prisma migrate deploy` 应用 10 条
- 生产 DB 只读查询：10 条，latest `feedback_entry`
- Production app：`youju:0.1.2`，healthy

## 4. Build

`npm.cmd run verify` 内 Next build 成功；standalone 输出已生成。生产镜像 `youju:0.1.2` 为当前运行镜像。

## 5. 回滚边界：镜像 ≠ 数据库

### 5.1 当前资产

| 资产 | 值 |
|---|---|
| 当前镜像 | `youju:0.1.2` |
| 上一镜像 | `youju:0.1.1`（仅个人站 hero 文案差异，schema 相同） |
| 迁移前旧镜像 | `youju:0.1.0` |
| 当前 DB migrations | 10 |
| 迁移前备份 | `youju-20261128T050158422Z-cee2a97f`（8 migrations） |
| 变更前备份 | `youju-20261128T051856755Z-5c005476`（8 migrations） |
| pre-migrate 备份 | `youju-20261128T051914877Z-c5cbdcc6`（8 migrations，sha256 `e5f783...f139e2`） |
| 迁移后备份 | `youju-20261128T052336342Z-6f33cdff`（10 migrations，sha256 `5a65d23...c4cb20bc`） |
| 离线副本 | `D:\YouJu-Backups`，两份 .age + sidecars，本地 sha256/meta 已核对 |
| 备份卷 | VPS `youju_backups/daily`；每日 03:15 cron |

> 迁移后备份 `052336` 的 users=0；管理员账号是在此之后创建的。因此若用该备份做完整 DB 回滚，管理员账号会消失，需要重新创建并绑定 TOTP。下一次生产变更前建议再取一份包含管理员的备份。

### 5.2 镜像回滚

- `0.1.2 → 0.1.1`：**安全**。两者使用同一 10-migration schema；只改个人站文案。更新 `.env` 的 `YOUJU_IMAGE`，`docker compose up -d app` 即可。
- `0.1.2 → 0.1.0` **在已迁移 DB 上不是安全的一键回滚**：
  - 0.1.0 不包含 `twoFactor`/`Feedback` 代码与 health 预期，看到 10 条 migration 可能健康检查不一致；
  - 不能假设旧镜像会自动忽略新 schema；
  - 若必须回旧镜像，必须同时恢复迁移前 DB（8 migrations），或使用一个理解 10 条 migration 的回滚镜像。
- **不要只改容器 tag 就宣称数据库已回滚**。

### 5.3 数据库回滚

1. 先停 app；保留旧/新镜像。
2. 选择迁移前备份（8 migrations）或确认需要的回滚点。
3. 用 tools 容器 `restore-db.mjs` 恢复到 `data` 卷的目标路径；先恢复到临时目标，`integrity_check`/`foreign_key_check` 通过后再切换。
4. 恢复后启动对应镜像；检查 `/api/health`、根域、play 仍 404。
5. 不执行自动 down migration；SQLite 迁移是前向的。
6. 回滚会丢失迁移后产生的数据（当前生产主要是管理员账号），必须由 owner 明确授权。

### 5.4 恢复步骤（需授权）

- 所有生产停止/恢复/DB 替换/镜像切换都必须单独授权。
- 备份文件、age identity 不进入仓库/聊天；identity 只在离线恢复环境使用。
- 失败时优先恢复迁移前备份 + 旧镜像，不尝试在损坏库上继续迁移。

## 6. Production / Git 边界

- T-077 验证期间未修改 VPS、生产 DB、Caddy/DNS、ICP 配置。
- 当前生产仍 `youju:0.1.2` healthy，play 404。
- 未 commit/push。
- 管理员 TOTP 仍未绑定；ICP 审核中；E 未开放。

## 7. 结论

Release candidate 技术上通过本地验证和安全回归，可交给管理员在 ICP 通过后完成 TOTP 绑定与最终 smoke。**在此之前不开放 play，不执行回滚或生产变更。**
