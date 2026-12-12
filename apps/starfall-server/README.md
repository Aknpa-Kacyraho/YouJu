# 星渡公会排行榜服务

独立轻量服务，只负责「多人探索积分 / 排行榜 / 全服周目标」，不接游局数据库，不处理账号密码。

## 运行

```powershell
cd apps/starfall-server
node server.mjs
# http://127.0.0.1:8787
```

环境变量：

- `PORT`：端口，默认 8787。
- `STARFALL_DATA_DIR`：数据目录，默认 `./data`。

## API

```text
GET  /api/health
GET  /api/leaderboard?week=YYYY-MM-DD&playerId=...
POST /api/leaderboard/submit
     { "playerId": "...", "name": "团长#1234", "week": "YYYY-MM-DD", "score": 90 }
```

## 限制

- 单次提交 1-150 分；每日最多 6 次、720 分。
- IP 每分钟 30 次。
- 昵称 2-16 字，过滤 HTML/控制字符。
- 排行榜只做展示，不发金币/抽卡货币。
- 匿名 UUID，不收集邮箱和 IP 明文。

## 部署

Caddy 反代示例（需单独授权）：

```text
starfall-api.kacyraho.site {
  reverse_proxy 127.0.0.1:8787
}
```

前端设置 `VITE_STARFALL_API=https://starfall-api.kacyraho.site` 后构建。
