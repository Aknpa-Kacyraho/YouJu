# 运维与安全手册（P1 版）

> 正式公网部署在 P4；本文件先固定必须遵守的安全操作。实际部署步骤在 P4 完善。

## 1. Session 安全策略（方案 A）

- Better Auth 1.7.27，Session 7 天，24 小时刷新。
- 接受 Better Auth 默认：`session.token` 在数据库中为明文；Cookie 为 `token.signature`。
- 补偿措施：
  - 数据库文件仅运行用户可读写；
  - 备份必须加密，且与数据库分离存放；
  - `BETTER_AUTH_SECRET` 独立于数据库，不提交 Git、不输出日志；
  - 会话可撤销；
  - 泄露时轮换 secret + 全部 Session 失效。

## 2. 数据库文件权限

Linux（生产）：

```bash
chmod 700 data backups
chmod 600 data/youju.db data/youju.db-wal data/youju.db-shm
```

Windows（开发/自托管）：

```powershell
icacls data /inheritance:r /grant:r "$env:USERNAME:(OI)(CI)(F)"
icacls backups /inheritance:r /grant:r "$env:USERNAME:(OI)(CI)(F)"
```

- 不要把 `data/` 或 `backups/` 放在 Web 可访问目录。
- 运行应用的账号与备份账号尽量分离。

## 3. Secret 管理

- `BETTER_AUTH_SECRET` 至少 32 字节随机值；只放在服务器环境变量或密钥管理。
- 不写入 `.env.example`、代码、日志、截图、Issue。
- 本地生成：`openssl rand -base64 32`（或 `node -e "..."`，不要打印到日志）。
- 轮换步骤：
  1. 生成新 secret；
  2. 更新环境变量；
  3. 重启应用（旧 Cookie 失效）；
  4. 执行 `npm run admin:revoke-sessions`，清空全部数据库 Session；
  5. 记录轮换时间、原因、影响范围；
  6. 通知用户重新登录。

## 4. Session 撤销

| 场景 | 操作 |
| --- | --- |
| 当前设备登出 | Better Auth `POST /api/auth/sign-out` |
| 当前用户全部设备 | `POST /api/auth/logout-all` |
| 管理员撤销指定用户 | `POST /api/admin/users/:id/sessions/revoke` |
| 全部用户（应急） | `POST /api/admin/security/revoke-all-sessions` + 确认 `{ "confirm": true }` |
| CLI 全量撤销 | `npm run admin:revoke-sessions` |

- 管理员操作写 `AdminAuditLog`。
- 封禁用户时同时删除其全部 Session。

## 5. 备份与恢复

P1 只固定原则，P4 实施脚本：

- 备份必须加密（如 `age`/`gpg`），密钥与备份分离。
- 备份位置与数据库服务器分离（对象存储/另一台机器）。
- 每日在线备份（SQLite `.backup`），保留至少 14 天。
- 备份失败必须告警。
- 每季度做一次恢复演练；恢复后检查 `/api/health`、登录、历史数据。
- 恢复后如发现 Session 异常，执行全量 Session 撤销。

## 6. 部署前检查（P4）

- HTTPS 生效，Cookie `Secure` 实际出现。
- 管理员 TOTP 已启用。
- 数据库/备份权限符合本文件。
- Secret 未进入日志/仓库。
- 默认管理员密码未使用；管理员由 CLI 创建。
- 全量 Session 撤销流程演练通过。
