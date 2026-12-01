# 生产 TLS/域名完整 UI 2p 预演

- 日期：2026-12-01
- 状态：**PASS（受控预演；公开 play 仍 404）**
- 目的：在不开放公众入口、不写生产数据库的前提下，验证真实 `https://play.kacyraho.site` 下的完整 UI 双人对局链路

## 方案

- VPS 上启动临时 app：`youju:0.1.25`，独立 volume/独立 SQLite（`youju-preflight-ui-data`），`APP_URL=https://play.kacyraho.site`
- Caddy 临时配置通过 `docker cp` 放到容器 `/tmp/Caddyfile.ui-preflight`，不替换 `/etc/caddy/Caddyfile`
- play 站点只对测试机公网 IP 放行，反代到 `preflight-app:3000`；其他来源继续 404
- 浏览器走真实 `https://play.kacyraho.site`，两个独立上下文

## 结果

- 两名游客登录成功
- 创建房间、第二名加入、`coop-station` 开局均 200
- 双方进入 `/games/<id>`，页面均显示“实时已连接”和完整棋盘/私有线索
- 房主显示“轮到你行动”，第二人显示“等待 UIAlpha”
- 游戏 SSE 请求存在：`/api/games/<id>/stream`
- 真实行动：房主点击“跳过” → `POST /actions` 200；房主变为“等待 TurnBeta”，第二人立即变为“轮到你行动”，SSE 同步生效
- 两个页面无 console error
- 预演期间测试机访问 play 200；VPS 源 IP 访问仍 404

## 回滚

- 执行 `caddy reload --config /etc/caddy/Caddyfile` 恢复原配置
- 删除临时 app 容器与独立 volume
- 删除 `/tmp/Caddyfile.ui-preflight` 与 `/opt/youju/Caddyfile.ui-preflight`
- 回滚后验证：
  - 测试机访问 `https://play.kacyraho.site/`：404
  - 根域：200
  - `www`：301
  - 生产 app：`youju:0.1.25` healthy

## 边界

- 使用临时数据库，**没有写入生产数据库**
- 没有公开开放 play；公众和 VPS 源 IP 在预演期间均为 404
- 生产 `Caddyfile` 未被替换，临时配置只在容器 `/tmp`
- 测试机公网 IP 只存在于临时配置，未写入仓库

## 仍未完成

- 公开开放窗口（需要维护窗口/逐项授权）
- 独立恢复（VPS 外 age identity）
- M2 生产媒体验收
