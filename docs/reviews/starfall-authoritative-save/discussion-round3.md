# 星渡公会：P1 完成后的下一步执行方案（Round 3）

## 0. 你的角色

你是独立架构/运维评审者。P0/P1 已在本地实现并通过测试，但**尚未 commit、尚未部署生产**。用户已给出“全部授权”，希望你先给出下一步执行顺序和风险控制，再由执行者按方案推进。

请只输出新增建议、反对意见和可执行步骤，不要复述已完成内容。

## 1. 当前状态（事实）

- 前端：`apps/starfall-guild`，Vite SPA，生产静态站 `/opt/starfall/dist`。
- 服务端：`apps/starfall-server`，Node 原生 HTTP，生产由 Caddy 反代 8787；复用 youju 镜像的 Node，server 目录 bind mount，数据 `/opt/starfall/data`。
- 共享规则：`apps/starfall-game-core`，esbuild 打包为 `apps/starfall-server/game-core.mjs`。
- 存储：SQLite `starfall.db`（`players`、`operations`、`migration_jobs`、`player_identities`、排行榜赛季表）。
- 存档：v3，`lastSettledAt`；前端 localStorage v3 + v2 自动迁移。
- 账号：游局一次性授权码 → 星渡独立 Session（30 天 HttpOnly）。
- 自动保存：account 模式每个动作落库；90 秒心跳 `session.enter`；页面恢复可见时结算。
- 迁移：账号云存档优先 → 游客本地档 → 新建；同步码不参与；导入后清空探索积分、删除旧云存档。
- 旧云存档写接口默认 410；`cleanup-legacy.mjs` 清空旧 cloud-saves。
- 测试：game-core 8、guild 58、server 全套（auth/cloud/game-store/game-api/HTTP/migration/cleanup/backup）通过；本地浏览器 v3 端到端通过。
- 未完成：历史快照/恢复、真实游局 OAuth、VPS 部署、SQLite 强制 kill 恢复、跨设备真实并发、资源门禁。
- 现有生产版本记录：youju 镜像 0.9.19；星渡独立，没有独立镜像 tag。

## 2. 用户授权

用户说“全部授权”。执行者可以推进 commit、部署、迁移、清理，但仍需先有方案；用户不希望反复确认已定事项。

## 3. 请重点决策

1. **先提交还是先部署？** 建议的 commit 拆分、tag/版本命名（星渡独立，无 youju 镜像版本）。
2. **是否先在隔离环境完整演练一次生产迁移？** 演练范围、验收标准、预计耗时。
3. **生产部署顺序**：预检 → 备份 → 停 starfall-api → migrate → 启动 → dist → cleanup → smoke；有没有遗漏或应该调整的步骤？
4. **SQLite 强制 kill 恢复**：在隔离环境做还是生产低峰做？怎么做才不影响真实玩家？
5. **历史快照/恢复**：应该部署前做，还是部署后 P2？如果做，最小 schema/API 是什么？
6. **旧数据删除时机**：账号云存档、同步码、旧排行榜 JSON，何时删除、保留多久冷备、如何验证不误删。
7. **回滚**：代码回滚 vs 数据回滚；SQLite → JSON 导出工具是否必须在部署前准备；生产回滚窗口。
8. **真实 OAuth/多设备验证**：部署后如何在不暴露密码/TOTP 的前提下验证游局登录、自动保存、换设备。
9. **资源门禁**：语音/动画资源直链是否值得现在做，还是记录为 P2。
10. **版本与 tag**：星渡独立部署是否需要自己的 tag/版本号；如果要，建议命名和对应关系。

## 4. 输出要求

请输出：

1. 结论：可以按当前状态进入部署 / 需要先补什么
2. 必须前置项（按风险排序）
3. 建议执行顺序（编号步骤，含每步验收）
4. 回滚方案与触发条件
5. 明确不做/推迟项
6. 一句话最终判断

不要泛泛谈“注意备份”，给具体步骤和验收条件。
