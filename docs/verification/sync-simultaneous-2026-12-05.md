# 同步 + 多人同时行动上线记录（2026-12-05）

- 状态：**PASS**
- 版本：`youju:0.1.30`（提交 `d33e184`，tag `youju-0.1.30`）
- 新游戏：3–4p《同步》sync
- 复用：0.1.29 的同时行动能力（隐藏提交、一次结算、投影只暴露已提交座位）

## 本地验证

- `lint`：0 error
- `typecheck`：通过
- 完整 `test`：通过（含 sync 规则 10 项、3 人同时行动集成 2 项）
- `build`：通过

规则覆盖：

- 3/4 人创建、6 个资源格、秘密目标
- 移动、收集、碰撞回原位、干扰取消收集、护盾挡干扰
- 5 轮结束排名
- 非法行动数量拒绝
- 投影不含他人秘密目标

## 生产

- 无新迁移（复用 `GameActionSubmission`）
- 直接切 `youju:0.1.30`，`healthy`
- PLAY=200、ROOT=200、HEALTH=404

## 生产 smoke

房间 `Z9CSME0T`，游戏 `cmxai9sa7000407p43h3cwo7i`：

```json
{
  "results": [
    { "status": 200, "pending": true, "seats": [0] },
    { "status": 200, "pending": true, "seats": [0, 1] },
    { "status": 200, "pending": false, "seats": [] }
  ],
  "revision": 1,
  "round": 2,
  "ownGoal": true,
  "othersGoal": [false, false]
}
```

- 3 人依次提交，前两人等待，第三人提交后统一结算
- 自己的秘密目标可见，其他玩家的目标不可见
- revision 1、round 2

## 回滚

```bash
cd /opt/youju
sed -i 's|^YOUJU_IMAGE=.*|YOUJU_IMAGE=youju:0.1.29|' .env
docker compose up -d app
```

## 未验证

- 真实玩家 3–4 人试玩
- 同步 UI 的生产截图验收（API 与 build 已验证）
- 行动组合的策略多样性（固定最优解风险）
