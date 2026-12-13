# 《星渡公会》游局账号接入设计（提案 + 实施记录）

> 日期：2026-12-12
> 状态：**已实施（本地仓库，未部署生产）**。游局侧一次性授权码 + 星渡独立 Session；不共享 Cookie、Session 或业务数据库。
> 云存档 v1 仍保留独立同步码；登录后另有账号云存档（派生密钥复用同一 CloudSaveStore）。
> 背景：星渡当前使用 localStorage 存档 + 匿名 UUID 排行榜。玩家问「怎么登录、能不能用游局账号」。本提案比较五种方案，并给出首发后 1–2 周的最小落地路线。

## 1. 结论

**推荐方案 C：游局签发一次性授权码，星渡服务端兑换后建立自己的 Session。**

- 游局继续做唯一身份源（Better Auth 用户 ID / 昵称 / 注册或游客身份）。
- 星渡保留独立前端、独立 Node 服务、独立数据和独立部署。
- 两个站点共享「身份」，不共享 Cookie、Session 或业务数据库。
- 排行榜只信任星渡服务端从 Session 解析出的身份，不再信任客户端提交的 `userId` / `nickname`。
- 未来如果出现第三个独立站点或移动客户端，再升级为正式 OAuth/OIDC。

一句话：**账号统一，系统不合并。**

## 2. 五种方案对比

| 方案 | 工作量 | 安全边界 | 对现有游局影响 | 结论 |
|---|---:|---|---|---|
| A. 游局做 OAuth/OIDC Provider | 5–9 人日 | 清晰，标准 | 需要 OAuth Provider 插件、Client 管理、授权页、数据库迁移 | 长期标准，首发阶段偏重 |
| B. 共享 `.kacyraho.site` Cookie | 1–3 人日 | 扩大父域信任边界 | 修改 Cookie Domain，跨子域 CSRF/CORS 复杂 | 不推荐 |
| **C. 一次性授权码 + 独立 Session** | **2–4 人日** | **清晰** | **只增加接口和一张授权码表，不替换 Better Auth** | **首选** |
| D. 星渡部署到 `play.kacyraho.site/starfall` | 3–6 人日 | 同源边界合并 | 改 Next/Vite 路由、Caddy、缓存，故障隔离变差 | 不推荐 |
| E. 继续匿名，只做昵称 | 0.5–1 人日 | 低 | 无 | 仅过渡 |

### 为什么不选 B

- Cookie Domain 一旦扩到父域，任意子域的 XSS 都可能影响游局 Session。
- HttpOnly Cookie 前端读不到；星渡仍要拿 Cookie 去游局后端验证，等于多一层跨域请求，并没有省掉身份验证。
- 「共享 Cookie」不等于「共享认证」，最终还是要维护两套 Session 逻辑。

### 为什么不选 D

- 为了复用 Cookie 把两个独立产品塞进同一个源，牺牲了星渡的独立部署和故障隔离。
- Vite `base`、SPA fallback、Next 路由、Caddy 缓存都会互相影响。
- 游局是多人游戏平台，星渡是独立养成游戏；共享身份即可，不应共享业务系统。

### 为什么 A 暂时不做

- Better Auth 1.7.27 的 OAuth Provider 能力需要锁定兼容版本并完整测试，不能直接假设与当前版本一致。
- 授权页、Consent、Token 刷新、Client 管理、撤销、Discovery 文档都会扩大首发后的维护面。
- 只有两个站点时，C 的收益/成本比明显更好；将来可平滑升级。

## 3. 推荐流程

```text
星渡点击「使用游局账号登录」
  → 星渡 Node 生成 state + PKCE verifier/challenge，保存登录事务
  → 浏览器跳转游局授权页（携带 client_id / state / challenge）
  → 游局检查 Better Auth Session；未登录则正常登录
  → 用户确认授权
  → 游局生成一次性授权码（绑定 user_id / client_id / challenge / 过期时间）
  → 浏览器回到星渡固定回调地址（code + state）
  → 星渡 Node 用 code + verifier 调游局兑换接口
  → 游局原子消费授权码，返回 sub / name / account_type
  → 星渡建立自己的 HttpOnly Session，记录 youju_user_id ↔ starfall_player_id
  → 排行榜改用服务端 Session 身份
```

### 接口草案

游局：

- `GET /integrations/starfall`：检查登录、展示授权页。
- `POST /api/integrations/starfall/approve`：确认后签发授权码。
- `POST /api/integrations/starfall/exchange`：星渡服务端兑换，返回 `sub`、`name`、`account_type`。

星渡：

- `GET /api/auth/youju/start`：创建登录事务并跳转游局。
- `GET /api/auth/youju/callback`：接收 code，服务端兑换并建立 Session。
- `GET /api/auth/me`：当前登录状态。
- `POST /api/auth/logout`：清除星渡 Session。

### 授权码安全要求

- 至少 256 bit 随机熵；只存 SHA-256 哈希，不存明文。
- 60 秒过期；只能消费一次；原子消费防并发重复兑换。
- 绑定固定 `client_id`、固定回调地址、PKCE challenge、state。
- 兑换接口只接受 HTTPS POST。
- 不把邮箱、TOTP、Better Auth Session Token 传给星渡。
- 昵称不是主键；`youju_user_id` 才是稳定身份。

## 4. 数据模型

游局新增一张轻量表：

```text
integration_authorization_codes
- code_hash
- client_id
- user_id
- code_challenge
- expires_at
- consumed_at
- created_at
```

星渡新增：

```text
external_accounts
- provider          # youju
- provider_user_id  # 游局 user_id
- player_id         # 星渡内部玩家 ID
- linked_at
# unique(provider, provider_user_id)

sessions
- session_hash
- player_id
- expires_at
- created_at
```

约束：

- 一个星渡玩家只能绑定一个游局账号。
- 一个游局账号只能绑定一个星渡玩家。
- 解绑要重新验证身份；解绑不删除历史排行榜。
- 旧匿名 UUID 允许在首次登录时绑定一次，之后不允许反复转移。

## 5. 排行榜如何改

| 身份 | 显示 | 正式榜资格 |
|---|---|---|
| 游局注册账号 | 游局昵称 + 已认证标识 | 正常参与 |
| 游局游客账号 | 游客 + 昵称 | 可游玩、可本地存档；是否进正式榜由产品决定 |
| 未登录匿名 | 本地玩家 | 只进本地/练习，不进正式榜 |

建议正式榜只接受已注册的游局账号，避免「换个游客身份继续刷」。但账号登录不是反作弊：成绩仍要由星渡 Node 服务端校验、限流、异常检测，不能信任客户端提交的分数。

## 6. 旧玩家迁移

这是最容易翻车的地方。

1. 登录前先保留当前 localStorage 存档快照。
2. 登录成功后检查当前匿名 UUID 是否已绑定。
3. 未绑定则允许把旧玩家身份绑定到游局账号。
4. 已绑定其他游局账号的 UUID 不允许再次转移。
5. 旧排行榜记录迁移要写审计，避免通过反复绑定转移成绩。
6. 两个账号都有进度时，必须让玩家明确选择，不能静默覆盖。

## 7. 首发后 1–2 周最小落地

| 时间 | 工作 |
|---|---|
| 第 1–2 天 | 游局授权码表、授权页、approve/exchange、PKCE/state/过期/原子消费 |
| 第 3–4 天 | 星渡登录入口、回调、external_accounts、独立 Session、退出 |
| 第 5 天 | 排行榜改用服务端身份；注册/游客/匿名分层 |
| 第 6–7 天 | 登录/退出/过期/重复兑换/多设备/旧存档绑定测试 |

> 实际开发约 2–4 人日，7 天是含测试和部署的日历安排。

## 8. 最容易踩的坑

1. 把昵称当用户 ID。
2. 把授权码做成长期 JWT 放 URL 里。
3. 只验签名，不验 `iss` / `aud` / `exp` / `sub`。
4. 游客也能无条件进正式榜。
5. 登录时直接初始化云端存档，覆盖本地进度。
6. 忘记处理解绑、重复绑定和换绑。
7. 把登录当反作弊。
8. 两边都维护昵称，最终数据冲突。

## 9. 实施边界

- 不改游局 Better Auth 配置、密码、TOTP、Session 表结构。
- 新增一张游局授权码表 `integration_authorization_codes` 和对应 migration；只存 SHA-256 哈希。
- 不改 Caddy/DNS 结构；星渡仍由现有 `/api/*` 反代到 8787。
- 不把星渡塞进 `play.kacyraho.site` 子路径。
- 不共享父域 Cookie；星渡 Session 只属于自己的子域。
- 不在没有确认的情况下动生产认证或部署。

## 10. 实施记录（2026-12-12）

### 游局侧

| 文件 | 作用 |
|---|---|
| `prisma/schema.prisma` + `20261212141543_starfall_account_integration` | 授权码表：`codeHash`、`clientId`、`userId`、`redirectUri`、`codeChallenge`、`expiresAt`、`consumedAt` |
| `src/platform/integrations/starfall.ts` | 生成/兑换授权码、PKCE S256 校验、60 秒 TTL、原子消费、client_secret 常量时间比较 |
| `GET /integrations/starfall` | 授权确认页；未登录跳 `/enter?next=...` |
| `POST /api/integrations/starfall/approve` | 同源校验、限流（用户 5/分、IP 10/分）、签发授权码并返回回调 URL |
| `POST /api/integrations/starfall/exchange` | 星渡服务端兑换；校验 client_secret、redirect_uri、PKCE、过期与一次性 |
| `src/app/enter/page.tsx` / `EnterForm` | 支持安全的 `next` 回跳，登录后回到授权页 |

环境变量：`STARFALL_CLIENT_SECRET`、`STARFALL_REDIRECT_URI`（默认 `https://starfall.kacyraho.site/api/auth/youju/callback`）。

### 星渡侧

| 文件 | 作用 |
|---|---|
| `apps/starfall-server/auth.mjs` | 账号映射、Session、OAuth state/PKCE、HMAC Cookie、派生账号云密钥 |
| `apps/starfall-server/server.mjs` | `/api/auth/youju/start`、`/api/auth/youju/callback`、`/api/auth/me`、`/api/auth/logout`；排行榜优先使用 Session 身份；账号云存档复用 `/api/cloud/v1/*` |
| `data/auth.json` + `.bak` | 账号与 Session 存储；Session 只存 SHA-256 哈希；30 天 TTL |
| `src/game/account.ts` | 前端登录状态、登录跳转、退出 |
| `src/components/AccountPanel.tsx` | 存档弹窗内的账号与账号云存档入口 |

环境变量：

- `STARFALL_CLIENT_SECRET`：与游局一致，缺失时账号登录返回 503。
- `STARFALL_AUTH_SECRET`：至少 32 字符；缺失时自动生成并持久化到 `data/auth.secret`。
- `STARFALL_CLOUD_SECRET`：账号云存档派生密钥，至少 32 字符；缺失时自动生成到 `data/cloud.secret`。更换会使旧账号云存档无法再通过账号访问（同步码云存档不受影响）。
- `STARFALL_PUBLIC_ORIGIN`：星渡对外源，生产 `https://starfall.kacyraho.site`。
- `STARFALL_APP_ORIGIN`：登录完成后的前端回跳源；开发 `http://localhost:5173`。
- `STARFALL_REDIRECT_URI`：必须与游局白名单完全一致。
- `YOUJU_BASE_URL`：游局源，生产 `https://play.kacyraho.site`。
- `STARFALL_ALLOWED_ORIGINS`：Cookie 认证写操作的允许来源，逗号分隔。

### 存档与身份

- 登录**不自动覆盖**本地存档；账号云存档需要玩家手动上传/下载。
- 账号云存档密钥由 `HMAC(secret, "starfall-cloud:" + youju_user_id)` 派生，服务端只存哈希；玩家看不到、也不需要同步码。
- 排行榜提交带 Session 时，服务端强制使用账号 `playerId`，忽略客户端提交的 `playerId`。
- 未登录玩家继续使用原匿名 UUID 和同步码云存档，行为不变。

### 测试

- `tests/integration/starfall-integration.test.ts`：游局授权码、PKCE、一次性、过期、错误 secret/verifier/redirect。
- `apps/starfall-server/auth.test.mjs`：Session、账号映射、OAuth state、Cookie、派生密钥、损坏回退。
- `apps/starfall-server/auth.api.test.mjs`：完整登录回调、`me`、账号云存档、CSRF 来源、排行榜身份、退出、重复登录。

## 11. 建议的下一步

先只做「身份链路」：游局授权码 + 星渡 Session + 排行榜身份替换。云存档、好友、公会都等这层稳定后再做。

如果确认采用方案 C，建议单独开一个任务，按「游局授权服务 → 星渡登录接入 → 排行榜迁移 → 测试」四步走，每步都可以独立回滚。
