# 《星渡公会》云存档设计

> 日期：2026-12-12
> 状态：v1.1 已上线；v1.2 账号云存档已实现（本地仓库，未部署生产）
> 2026-12-13 更新：登录账号后的服务器权威存档已进入 P0 实现（见 `starfall-authoritative-architecture.md`）。本文的「本地主存档 + 手动云存档」模型只保留为游客模式和迁移来源；同步码云存档下线。
> 结论：独立同步码（方案 B）继续保留；账号登录后另有账号云存档，复用同一 CloudSaveStore，用派生密钥区分，不推翻现有存储。身份方案见 `starfall-account-integration.md`。

## 1. 为什么不直接接游局账号

- 星渡是独立 Vite SPA + 独立 Node 服务，存档在 localStorage；游局是 Next.js + Better Auth + SQLite。
- 共享 `.kacyraho.site` Cookie 会扩大父域信任边界；一次性授权码方案需要游局数据库迁移、授权页、Session 和跨站绑定，属于单独认证任务。
- 云存档的核心风险是误覆盖、丢进度、跨设备冲突，不是身份本身。先用同步码验证云存档是否真的有人用，成本更低、回滚更简单。
- 同步码方案可以长期运行；未来账号绑定时，用稳定的 `account.id` 关联游局身份，不改变存档主键。

## 2. 架构

```text
星渡 SPA (localStorage 主存档)
  │  Bearer syncKey（只在创建/换码时显示一次）
  ▼
starfall-api (Node 原生 HTTP，单实例)
  │  认证 / 限流 / SaveState schema / CAS
  ▼
/opt/starfall/data/cloud-saves.json
  ├── cloud-saves.json.bak       上一版，写入前自动保留
  └── accounts[sha256(syncKey)] = id + 存档 + 最近 5 份历史 + pendingRotation
```

- 云存档只保存和恢复 JSON，不参与经济、抽卡、排行榜或游戏规则计算。
- 本地存档仍是主存档；云端不会自动覆盖本地。
- 单实例 Node 进程；写入是同步的读-改-写，Node 事件循环保证同一时刻只有一个修改在临界区。
- 写入顺序：写临时文件并 `fsync` → 当前文件改名为 `.bak` → 临时文件改名为正式文件 → 目录 `fsync`。普通写入在 POSIX 对 `EINVAL/ENOTSUP`（文件系统不支持）降级，Windows 额外忽略 `EPERM/EISDIR/EBADF`；其他 I/O 失败返回 503。**首次初始化标记消费必须严格目录同步**：POSIX 遇到 `EINVAL/ENOTSUP` 直接失败返回 503，不降级，确保“标记已删除”先于数据文件持久化。
- 主文件 JSON 损坏时，自动从 `.bak` 恢复，并把损坏文件改名为 `cloud-saves.json.corrupt-<时间戳>` 保留现场；主文件和备份都损坏时停止写入并返回 503，绝不以空数据覆盖。
- 首次初始化必须由维护者放置 `cloud-saves.allow-init` 空标记。主文件、`.bak` 和标记都不存在时返回 503；标记存在才允许一次空初始化。写入提交前必须先删除标记，并立即对数据目录做**严格** `fsync`，让“标记已删除”先于数据文件持久化；删除或严格目录同步失败（包括文件系统不支持目录 fsync）则中止并返回 503。若 unlink 成功但严格同步失败，标记可能已被删除，需要重新放置 `cloud-saves.allow-init` 后重试；系统不会因此自动建空库。这样即使首次初始化中途断电，也不会出现“数据已写入但标记复活”的空库路径。
- 删除账户不是删整个 `.bak`：先把不含该账户的新索引原子写到 `.bak`，再原子写正式文件；其他账户仍保留可恢复副本，被删账户不会从 `.bak` 复活。任一步失败返回 503，不报告删除成功。
- 服务端按 `SaveState` 结构校验，不只看“是不是合法 JSON”。

## 3. 数据模型

```json
{
  "schemaVersion": 1,
  "accounts": {
    "sha256(syncKey)": {
      "id": "稳定 account UUID，与认证码解耦",
      "createdAt": 1797040000000,
      "updatedAt": 1797040000000,
      "revision": 3,
      "checksum": "sha256(save)",
      "saveSize": 2048,
      "save": {},
      "history": [
        { "revision": 2, "checksum": "...", "savedAt": 1797030000000, "saveSize": 2048, "save": {} }
      ],
      "pendingRotation": {
        "hash": "sha256(新同步码)",
        "createdAt": 1797040000000,
        "expiresAt": 1797040600000
      }
    }
  }
}
```

- 同步码：32 字节 `crypto.randomBytes` Base64URL（43 字符，256 bit 熵）。
- 服务端只存 SHA-256 hash；明文只在创建/换码时返回一次。
- `id` 在账户创建时生成，换码不变；未来 `identity_links(subject, account_id)` 只引用它，不引用同步码。
- `revision` 每次成功上传/恢复 +1；上传必须带 `expectedRevision`，不接受版本倒退。
- `history` 保留最近 5 份旧版本；恢复历史也会生成新 revision。
- `pendingRotation` 是两阶段换码的临时状态，10 分钟后过期；过期或关闭页面都不会让旧码失效。

## 4. API

| 方法 | 路径 | 功能 |
|---|---|---|
| POST | `/api/cloud/v1/register` | 创建同步码，返回明文一次 |
| GET | `/api/cloud/v1/save` | 读取云存档 + revision |
| PUT | `/api/cloud/v1/save` | 带 `expectedRevision` 上传 |
| DELETE | `/api/cloud/v1/save` | 删除云存档和全部历史 |
| GET | `/api/cloud/v1/history` | 当前版本 + 历史元数据 |
| POST | `/api/cloud/v1/restore` | 恢复历史版本，生成新 revision |
| POST | `/api/cloud/v1/rotate/prepare` | 生成新同步码；旧码继续有效 |
| POST | `/api/cloud/v1/rotate/confirm` | 确认启用新码；旧码失效 |
| POST | `/api/cloud/v1/rotate` | 旧前端兼容的立即换码接口 |

认证：`Authorization: Bearer <syncKey>`，严格匹配 43 位 Base64URL。

冲突返回 `409`：

```json
{ "ok": false, "error": { "code": "REVISION_CONFLICT", "message": "云存档版本冲突", "currentRevision": 5 } }
```

- 不做自动合并、不按时间戳覆盖、不做 last-write-wins。
- 冲突时前端让玩家选择「下载云端（先备份本地）」或「用本地覆盖云端」。
- 覆盖云端必须使用最新 revision 再提交。
- 上传响应丢失时，客户端重新 GET；若最新 `checksum` 与刚上传的本地存档一致，视为上传成功，不强迫玩家解决假冲突。
- 换码确认是幂等的：确认成功但响应丢失，客户端用旧码重试会返回 `already: true`。

### 4.1 两阶段换码

1. `prepare`：服务端生成新码，只存 pending hash，旧码继续有效，返回新码明文（只显示一次）。
2. 前端要求复制/下载并勾选确认。
3. `confirm`：服务端把账户从旧 hash 原子迁移到新 hash，旧码立即失效。
4. 关闭面板、网络失败或 pending 过期：旧码仍然有效，可重新发起换码。

## 5. 限制与安全

- 单个存档最大 256 KiB；请求体上限约 272 KiB。
- `SaveState` 结构校验：`version`、金币/契约/时间戳、道具、角色、卡池、统计、可选远征/卡池保底/每日任务等；对象数量、数组长度、字符串长度和数值范围都有上限。
- 限制 JSON 深度 40，禁止 `__proto__` / `prototype` / `constructor` 危险键。
- 创建同步码：单 IP 10 次/小时；单账户上传 10 次/小时、读取 60 次/小时、历史 30 次/小时、恢复 20 次/小时、换码 5 次/小时、删除 3 次/小时。
- 账户总数上限 5000；达到上限返回 503 `STORAGE_FULL`，不会静默丢弃旧账户。
- 错误同步码统一 401，不泄漏账号是否存在。
- 日志不记录同步码、Authorization、存档正文。
- 云存档文件只存在于数据目录，不进入静态站点；备份目录不在公开路径。
- 不做端到端加密：存档不是密码库；如未来需要，另做客户端 AES-GCM。
- CORS 仍为宽松 `*`，但认证是显式 Bearer token，不依赖 Cookie；后续可收紧到 `https://starfall.kacyraho.site`。
- IP 限流只信任 Caddy 写入的 `X-Forwarded-For` 最后一跳；忽略客户端自带的 `CF-Connecting-IP` / `X-Real-IP`。生产 Node 容器端口未发布，只有 Caddy 能访问；改变拓扑时必须重新评估。
- 单文件存储会在每次请求时读写整个 `cloud-saves.json`。触发迁移 SQLite 的工程阈值：文件超过 50 MiB、读取+解析 p95 > 100ms、写入 p95 > 200ms，或账户数达到 500–1000。迁移时直接迁 SQLite，不经过“每账户文件”中间层。
- 备份目前与生产文件在同一台 VPS；按项目既有约束不做异地/离线副本。VPS 整盘故障会同时丢失主文件和每日备份，这是已知限制。

### 5.1 与 `stateVersion` 的关系

- 云存档正文就是完整 `SaveState`，服务端校验支持的游戏版本（当前 `version = 2`）。
- 未来提升 `stateVersion` 时，必须同时更新服务端支持版本和客户端迁移；**云端下载必须和本地导入、备份恢复走同一条迁移路径**。
- 每次改存档结构，都要用旧版本云存档做一次下载回归，确保新客户端能读、能升级、能继续保存。
- 服务端保留的历史版本可能包含旧 `stateVersion`；恢复历史后由客户端统一迁移，不要求服务端升级数据。

## 6. 前端 UX

存档弹窗 →「云存档 · 跨设备同步」：
- 首次：创建新云存档 / 使用已有同步码。
- 创建：先显示同步码，要求复制/下载并勾选「我已保存」，才上传当前存档；未上传就关闭会删除空账户。
- 连接：输入 43 位同步码，可选「在此设备记住」；已连接可查看/复制/下载当前同步码。
- 已连接：本地/云端摘要、v 号、最后同步/操作时间；手动上传/下载。
- 下载：先校验云端 `SaveState` 结构和 SHA-256 checksum → 二次确认（本地/云端摘要、版本、时间）→ 写本地备份并回读验证 → 写入本地存档并回读 → 更新界面；任一步失败都中止，当前本地进度不变。
- 冲突：并排显示本地/云端摘要，明确两个选择；读取最新云端失败时禁用覆盖并提供重试。
- 历史：最近 5 版，恢复也生成新 revision；恢复后需手动下载才应用到本地。恢复成功但重新读取最新状态失败时，界面标记“待刷新”，禁用上传/下载并要求重新读取。
- 换码：两阶段；确认前旧码一直有效；新码只显示一次。
- 删除：输入「删除云存档」确认，立即删除在线云端及在线历史，并原子重写不含该账户的 `.bak`；本地存档不受影响。服务端每日备份最多保留 30 天，不会被立即清除，删除提示中已明确告知。删除返回 401 只表示凭证失效，不会显示“已删除”，而是清除本机失效凭证并提示用最新同步码检查。
- 忘记此设备：只清除本机记住的同步码，云端存档保留。
- 请求超时：读取 12s、上传 25s、恢复 20s、换码/注册 15s；超时后恢复按钮状态并给出重试提示。
- 键盘/移动端：焦点陷阱、Esc 关闭、关闭前保护未保存的新码、≥44px 控件。

## 7. 部署与备份

- 生产：`apps/starfall-server` 挂载在 `/opt/starfall/server`，更新 `server.mjs` + `cloud-save.mjs` + `client-ip.mjs` 后 `docker restart starfall-api`，不需要重建镜像。
- 数据：`/opt/starfall/data/cloud-saves.json`；上一版自动保留为 `cloud-saves.json.bak`。
- 首次初始化或从空目录恢复时，必须先创建 `/opt/starfall/data/cloud-saves.allow-init`（空文件），否则 API 返回 503 `STORAGE_UNAVAILABLE`。服务端在提交第一次写入前删除该标记；删除失败会中止写入并返回 503，不会带着残留标记继续；这是刻意设计的防误删/防未挂载保护。
- 备份：`/opt/starfall/backup-leaderboard.sh` 同时复制 `leaderboard.json`、`cloud-saves.json`、`cloud-saves.json.bak`、`auth.json`、`auth.json.bak`；cron 03:30；排行榜保留 14 天，云存档和账号保留 30 天。恢复 JSON 后若目录没有标记，需要重新创建标记。`auth.secret` / `cloud.secret` 属于敏感密钥，单独按密码管理流程备份，不放进普通 JSON 备份。
- 回滚：
  - 服务端：恢复 `server.mjs.bak-202612121213`（云存档上线前的排行榜版本）并 `docker restart starfall-api`；`cloud-save.mjs` 可保留，旧路由不会调用它。
  - 前端：用上一个提交 `89b3e62` 重新 `npm.cmd run build` 并上传 `dist`；现有 `dist.bak-*` 是更早的静态备份，不保证对应上一版。
  - 数据：云存档文件可整体恢复；恢复后若主文件和 `.bak` 都不存在，先创建 `cloud-saves.allow-init` 空标记，否则 v1.1 会返回 503。删除 `cloud-saves.json` 会让所有同步码失效，只在确认无用户数据时执行。
  - `cloud-saves.json` 与排行榜文件相互独立，回滚服务端不会影响排行榜。

## 8. 测试

- `node cloud-save.test.mjs`：register/get/put/conflict/history/restore；两阶段换码与幂等确认；删除后 `.bak` 不含被删账户且保留其他账户；未初始化目录拒绝自动建库；账户上限；非法/超大存档；真实存档 schema；主文件损坏从 `.bak` 恢复；主文件和备份都损坏时停止写入；同步码不落盘；IP 头解析。
- `node cloud-save.api.test.mjs`：真实 HTTP 接口；无效存档 400、冲突 409、超大 413、非法 JSON 400、认证 401、账户不存在 404；两个相同 revision 并发上传只成功一个；历史恢复；两阶段换码后旧码失效；旧前端立即换码兼容；删除幂等。
- 星渡前端 `cloud-save.test.ts`：存档兼容性、SHA-256 checksum、同步码格式、备份写入失败时 fail closed。
- 线上手工 QA：创建 → 上传 → 连接恢复 → 构造冲突 → 下载（本地 `cloud` 备份）→ 模拟 `localStorage` 写入失败确认中止 → 两阶段换码中途关闭旧码仍有效 → 确认换码旧码失效 → 删除云端 → 空账户关闭清理。
- 未验证：真实 iPhone/Safari；VPS 磁盘损坏/异地恢复；高并发压测。

## 9. 后续

- 可把同步码绑定到游局账号：新增 `youjuUserId -> account.id` 映射；登录后自动连接，未登录仍可用同步码。
- 不做自动云同步，直到版本冲突和真实使用数据稳定。
- 不做多人共享存档、端到端加密、复杂双向合并。
- 账户数/文件大小达到阈值后迁 SQLite；API 和 `account.id` 保持不变。
