# 落槌 + 猫鼠搜查修复上线记录（2026-12-05）

- 状态：**PASS**
- 版本：`youju:0.1.32`（提交 `8c67948`，tag `youju-0.1.32`）
- 新游戏：3–6p《落槌》auction
- 修复：猫的搜查结果（热/冷）现在进入投影并显示在 UI

## 本地验证

- `lint`：0 error
- `typecheck`：通过
- 完整 `test`：通过（含拍卖规则 10 项、3 人拍卖集成 2 项、猫鼠搜查投影 1 项）
- `build`：通过

拍卖规则覆盖：

- 3–6 人、100 现金、私有合约、每轮私有情报
- 唯一最高价得标并支付；平局/全 0 流拍
- 超现金出价拒绝
- 5 轮结束净资产排名
- 投影不含拍品实际价值与他人合约

## 生产

- 无新迁移
- 切 `youju:0.1.32`，`healthy`；PLAY=200、ROOT=200、HEALTH=404

## 生产 smoke

房间 `3W3TYE95`，游戏 `cmxajqle4000407pcgllm2su1`：

```json
{
  "results": [
    { "status": 200, "pending": true, "seats": [0] },
    { "status": 200, "pending": true, "seats": [0, 1] },
    { "status": 200, "pending": false, "seats": [] }
  ],
  "revision": 1,
  "round": 2,
  "lotActual": null,
  "lastWinner": 1,
  "lastPrice": 20,
  "ownInfo": true
}
```

- 3 人依次出价，前两人等待，第三人提交后统一揭晓
- 拍品实际价值在拍卖前不进入投影
- 得标者与成交价公开

## 回滚

```bash
cd /opt/youju
sed -i 's|^YOUJU_IMAGE=.*|YOUJU_IMAGE=youju:0.1.31|' .env
docker compose up -d app
```

## 未验证

- 真实玩家 3–6 人试玩
- 拍卖 UI 的生产截图验收
- 移动端 375px 的落槌/同步/猫鼠 UI 检查
