# Play 开放门禁与反代草案

- 日期：2026-12-01
- 状态：**NOT READY**；`play.kacyraho.site` 仍为 404，生产 Caddy 未改
- 依据：`docs/verification/play-open-preflight.md`、`backup-artifact-audit.md`

## 1. 当前阻塞

| 门禁 | 状态 | 说明 |
|---|---|---|
| ICP 备案 | 通过 | `蜀ICP备2026076032号` |
| 公安联网备案 | 审核中 | 30 日内完成；不影响根域，但 play 开放需谨慎 |
| 备份产物完整性 | 通过 | 最新 DB/Studio 备份 SHA-256 与元数据一致；已补 VPS 外副本，但仍在同一台电脑 |
| 独立恢复 | **未完成** | age identity 不在 VPS；本次未解密 |
| 真实反代 SSE/登录/2p | **生产 TLS/域名受控 UI 2p 通过；公开开放未执行** | `play-ui-preflight-production.md`：临时 app + 独立 DB + IP 白名单，双浏览器完成登录/建房/加入/开局，双方显示实时棋盘；已回滚，公众 404 |
| 生产管理员 TOTP | 已绑定 | 仍需最终登录确认 |
| M2 媒体 | 未验收 | 最新 Studio 备份只有 `games.json`，媒体数 0 |

## 2. Caddy 反代草案

当前生产：

```caddy
{$YOUJU_PLAY_DOMAIN} {
	import security_headers
	header {
		Cache-Control "no-store"
		X-Robots-Tag "noindex"
	}
	respond 404
}
```

草案（未应用）：

```caddy
{$YOUJU_PLAY_DOMAIN} {
	import security_headers

	@health path /api/health
	respond @health 404

	reverse_proxy app:3000 {
		header_up X-Real-IP {remote_host}
	}
}
```

说明：

- 保留 `security_headers`，公网 `/api/health` 继续 404。
- SSE 沿用根域的反代行为：不设置 `flush_interval -1`，保留客户端断开时取消上游请求。
- 开放初期可保留 `X-Robots-Tag "noindex"`，避免未公开时被索引；不要全局强制 `Cache-Control: no-store`，否则静态资源也无法缓存。
- 草案已用 `caddy validate` 校验：**Valid configuration**；未在生产应用。

## 3. 开放前必须执行

1. **独立恢复**：在 VPS 外使用 age identity 恢复最新 DB 与 Studio 备份；校验表数、migration、内容 SHA。
2. **维护窗口**：备份当前 `.env`/Caddyfile；应用反代草案；`docker compose up -d caddy` 或 reload；确认根域不受影响。
3. **真实反代 smoke**：
   - `play/` 200，根域/`www` 不受影响
   - 游客进入、邮箱登录、Cookie host-only
   - 建房、2p《共谋》完整一局、SSE 断线重连
   - `/api/health` 公网 404
   - 限流、管理员 TOTP、投影泄漏回归
4. **回滚**：恢复 Caddyfile 备份，`docker compose up -d caddy`；play 回到 404。
5. **M2**：真实管理员上传后，再做首次含媒体备份与恢复。

## 4. 范围决定（2026-12-01）

- 真正异地/离线副本不做；现有同机副本仅作为 VPS 外副本。
- 专用联系邮箱不做；公开联系继续用 GitHub。
- 这两项不再作为 play 开放门禁或后续待办。

## 5. 结论

生产 TLS/域名下的受控 UI 2p 已通过（临时 DB、IP 白名单、已回滚）；但**独立恢复与公开开放窗口没有完成前，不开放 play**。下一步应安排维护窗口，而不是继续加功能。
