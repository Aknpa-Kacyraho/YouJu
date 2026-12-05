# 猫鼠 + 同时行动上线记录（2026-12-05）

- 状态：**PASS**
- 版本：`youju:0.1.29`（提交 `cb9ba47`，tag `youju-0.1.29`）
- 新能力：同时行动（hidden submissions + one-shot resolve）
- 新游戏：2p《猫鼠》cat-mouse

## 本地验证

- `lint`：0 error
- `typecheck`：通过
- `test`：365 项通过（含新规则 13 项、同时行动集成 3 项）
- `build`：通过

关键集成断言：

- 鼠先提交后 `pending=true`、`submittedSeats=[0]`、revision 仍为 0
- 猫视图 `mouseCell=null`、`exit=null`，看不到鼠位置与出口
- 猫提交后只结算一次，revision=1、round=2
- 相同 actionId 幂等；同一座位重复提交 409

## 生产迁移

- 先停 app，避免 SQLite 写锁阻塞
- `migrate-deploy-safe` 自动备份：`youju-20261205T141244109Z-3297d44e.db.gz.age`（26247 bytes）
- 11 个迁移，新迁移 `20261205134553_simultaneous_actions` 应用成功
- 迁移完成后切到 `youju:0.1.29`，`healthy`

## 生产 smoke

房间 `H06GVBXE`，游戏 `cmxahsrmy000307mdbl3fru9j`：

```json
{
  "firstStatus": 200,
  "firstPending": true,
  "catSeesMouseCell": null,
  "catSeesExit": null,
  "secondStatus": 200,
  "secondPending": false,
  "revision": 1,
  "round": 2
}
```

- 鼠提交后猫看不到位置/出口
- 猫提交后结算一次，revision 1、round 2
- PLAY=200、ROOT=200、HEALTH=404

## 回滚

```bash
cd /opt/youju
sed -i 's|^YOUJU_IMAGE=.*|YOUJU_IMAGE=youju:0.1.28|' .env
docker compose up -d app
```

数据库迁移只新增 `GameActionSubmission` 表，0.1.28 不使用该表；回滚应用不需要回滚数据库。

## 未验证

- 真实玩家双人对局（需要邀请朋友）
- 猫鼠 UI 的生产截图验收（API 与 build 已验证）
- 搜查 A/B 平衡、假痕迹次数
