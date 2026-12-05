# 独立恢复演练（2026-12-05）

- 状态：**PASS**
- 目的：完成 play 公开开放前最后一个技术门禁——在 VPS 外使用生产 age identity 恢复最新 DB 与 Studio 备份
- 输入：
  - `D:\YouJu-Backups\2026-12-01\youju-20261130T191502565Z-5fe74681.db.gz.age`
  - `D:\YouJu-Backups\2026-12-01\studio-20261130T192003726Z-3b823ae1.tar.gz.age`
  - age identity：`D:\YouJu-Secrets\youju-production-identity.txt`
- 工具：Windows 侧 `db:restore` / `studio:restore` + WSL `age 1.2.1`（shim 只做 Windows→WSL 路径转换）

## 完整性

两个备份的 SHA-256 与 sidecar 一致：

```text
77b7da2daae651ee36678095d021392a893e43a696beeacc00d653266040f868  youju-...db.gz.age
32a0865ccc6c379aa701d48536d3c0e913ccdf493ec043e541751b9fb4bd8147  studio-...tar.gz.age
```

## DB 恢复结果

- 解密、解压、`PRAGMA integrity_check`、`PRAGMA foreign_key_check` 全部通过
- 22 张表，10 个 migration，与备份元数据一致
- 逐表计数与 `.meta.json` 完全一致：

```json
{"user":1,"account":1,"session":1,"Room":0,"Game":0,"GameDay":0,
 "Submission":0,"SubmissionRevision":0,"GameSnapshot":0,
 "AdminAuditLog":1,"migrations":10,"settlingDays":0}
```

- `db:restore:smoke` 在 `RESTORE_SMOKE_REQUIRE_DATA=false` 下通过；默认模式失败是因为生产库本来就没有对局数据，不是恢复损坏

## Studio 恢复结果

- 解密、解包、manifest 校验通过
- `games.json`：3967 bytes，SHA-256 `81efae02...ff2e1`，与 manifest 一致
- 内容校验：games 4、posts 4、music 10、media 0
- 与 2026-11-30 生产快照（只有 `games.json`，无媒体）一致

## 安全边界

- age identity 只作为文件路径传给 `age -d -i`，没有复制、打印或提交内容
- 恢复产物（含真实用户/session 数据）写在 `.tmp/restore-20261205/`，校验后立即删除
- 未连接、未修改 VPS；未触碰生产数据库

## 结论

独立恢复门禁**通过**。剩余 play 开放门禁只有维护窗口与公开切换本身。
