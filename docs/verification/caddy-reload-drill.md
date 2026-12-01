# Caddy 同配置 reload 与 TLS 检查

- 日期：2026-12-01
- 状态：**PASS（生产同配置 reload；play 仍 404）**
- 生产：`youju:0.1.25` healthy

## 操作

- 备份当前配置：`/opt/youju/Caddyfile.pre-reload-20261201`
- `docker exec youju-caddy-1 caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile`
- `docker exec youju-caddy-1 caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile`

## 结果

- validate：`Valid configuration`
- reload：成功，无错误
- `https://kacyraho.site/`：200
- `https://play.kacyraho.site/`：404（未改变）
- `https://www.kacyraho.site/`：301 → 根域

## TLS

- `play.kacyraho.site`：CN=play.kacyraho.site，Let's Encrypt YE2，2026-11-26 → 2027-02-24
- `kacyraho.site`：CN=kacyraho.site，Let's Encrypt YE1，2026-11-26 → 2027-02-24

## 边界

这次只验证“同配置 reload”机制和证书状态，没有应用 play 反代，也没有改变公开行为。真正的“变更配置 → reload → 回滚”仍需维护窗口。
