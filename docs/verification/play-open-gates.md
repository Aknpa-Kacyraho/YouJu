# Play 开放门禁与反代草案

- 日期：2026-12-05（原始门禁 2026-12-01）
- 状态：**OPEN（2026-12-05）**；`play.kacyraho.site` 已反代 `app:3000`，公开 200
- 依据：`docs/verification/play-open-preflight.md`、`backup-artifact-audit.md`、`independent-restore-2026-12-05.md`、`play-open-2026-12-05.md`

## 1. 当前门禁

| 门禁 | 状态 | 说明 |
|---|---|---|
| ICP 备案 | 通过 | `蜀ICP备2026076032号-1` |
| 公安联网备案 | 通过（2026-12-05） | `川公网安备51130202000678号`；页脚已补充 |
| 备份产物完整性 | 通过 | 最新 DB/Studio 备份 SHA-256 与元数据一致；已补 VPS 外副本，但仍在同一台电脑 |
| 独立恢复 | **通过（2026-12-05）** | `independent-restore-2026-12-05.md`：VPS 外用生产 identity 恢复 DB 与 Studio，计数/SHA 与备份元数据一致；恢复产物已删除 |
| 真实反代 SSE/登录/2p | **开放后完整局 smoke 通过（2026-12-05）** | `play-open-2026-12-05.md`：双浏览器 12 次行动、终局同步、Cookie host-only、无 console error |
| 生产管理员 TOTP | 已绑定 | 仍需最终登录确认 |
| M2 媒体 | 未验收 | 最新 Studio 备份只有 `games.json`，媒体数 0 |

## 2. 生产 Caddy 配置（已应用）

开放前（2026-12-05 备份于 `/opt/youju/Caddyfile.bak-20261205`）：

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

当前生产配置：

```caddy
{$YOUJU_PLAY_DOMAIN} {
	import security_headers

	@health path /api/health
	respond @health 404

	header {
		X-Robots-Tag "noindex"
	}

	reverse_proxy app:3000 {
		header_up X-Real-IP {remote_host}
	}
}
```

说明：

- 保留 `security_headers`，公网 `/api/health` 继续 404。
- SSE 沿用根域的反代行为：不设置 `flush_interval -1`，保留客户端断开时取消上游请求。
- 暂留 `X-Robots-Tag "noindex"`；需要被搜索引擎收录时再移除。
- 不全局强制 `Cache-Control: no-store`，静态资源可正常缓存。
- 单文件 bind mount 在 `caddy reload` 后可能仍指向旧 inode；本次用 `docker compose up -d --force-recreate caddy` 使容器重新挂载。

## 3. 开放执行记录

1. ~~独立恢复~~：**已完成（2026-12-05）**，见 `independent-restore-2026-12-05.md`。
2. ~~维护窗口~~：**已完成（2026-12-05）**；备份 Caddyfile，应用反代配置，重建 Caddy 容器。
3. ~~真实反代 smoke~~：**已完成**；`play/` 200、根域/`www` 不受影响、双游客完整局、终局同步、Cookie host-only、`/api/health` 公网 404、无 console error；SSE 断线重连与刷新投影通过。详见 `play-open-2026-12-05.md`。
4. **回滚**：`cp Caddyfile.bak-20261205 Caddyfile` + `docker compose up -d --force-recreate caddy`；镜像回滚把 `YOUJU_IMAGE` 改回 `youju:0.1.25`。
5. **M2**：真实管理员上传后，再做首次含媒体备份与恢复。

## 4. 范围决定（2026-12-01）

- 真正异地/离线副本不做；现有同机副本仅作为 VPS 外副本。
- 专用联系邮箱不做；公开联系继续用 GitHub。
- 这两项不再作为 play 开放门禁或后续待办。

## 5. 结论

`play.kacyraho.site` 已于 **2026-12-05 公开开放**，生产镜像 `youju:0.1.26`，回滚镜像 `0.1.25`。剩余非阻塞项：邮箱登录与管理员 TOTP 最终确认、SSE 断线重连专项、完整胜利路径、M2 生产媒体验收。
