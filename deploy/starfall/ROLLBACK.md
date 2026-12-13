# 星渡 v1.0.0 回滚手册

> 先判断是否已经开放新系统写入。两种情况的风险完全不同。

## A. 尚未开放新写入

适用于：迁移失败、启动失败、验收未通过，玩家还未在新系统产生新数据。

1. `docker stop starfall-api`。
2. 保留新 `starfall.db` 和迁移日志用于排错，不删除。
3. 恢复旧文件：

```bash
cp -a /opt/starfall/archive/v-pre-v1.0.0/server/. /opt/starfall/server/
rm -rf /opt/starfall/dist
cp -a /opt/starfall/archive/v-pre-v1.0.0/dist /opt/starfall/dist
```

4. 恢复旧数据：使用备份目录中的 `cloud-saves.json`、`auth.json`、`leaderboard.json`；如旧系统使用 SQLite，恢复对应备份并检查 `integrity_check`。
5. `docker start starfall-api`；检查 health、登录、读档、写档。
6. 记录回滚时间、原因、备份路径、验证结果。

## B. 已开放新写入

不能直接用旧备份覆盖新数据库，否则会丢失新系统产生的进度。

1. 立即冻结新写入（停 `starfall-api`）。
2. 备份当前新 SQLite 和迁移日志，保留现场。
3. 确认哪些玩家在新系统产生了写入；不要自动合并。
4. 如必须回旧系统：
   - 使用迁移前冷备；
   - 明确告知玩家回滚窗口内进度会丢失；
   - 恢复后执行 health、登录、读档、写档验证；
   - 记录故障时间和最后一笔成功写入。
5. 没有经过验证的反向迁移/对账程序，不自动恢复旧数据。

## 触发条件

| 现象 | 动作 |
|---|---|
| `integrity_check` 失败 | 立即停写，回滚 |
| 写入成功但读取丢失 | 立即停写，回滚 |
| 登录普遍失败 | 停止开放流量 |
| 存档哈希无法解释变化 | 暂停迁移/写入 |
| 单个账号异常 | 隔离账号，先保全数据 |
| 少量 UI 问题 | 代码修复，不回滚数据 |

## 禁止

- 不删除旧数据、旧备份、旧配置。
- 不把新 SQLite 导出的 JSON 直接覆盖旧 JSON。
- 不在没有反向迁移方案时自动切回旧存储。
