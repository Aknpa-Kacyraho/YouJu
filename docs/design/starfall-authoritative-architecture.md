# 星渡公会：服务器权威存档架构

> 状态：冻结候选 v1（2026-12-13），待用户确认后标记「已冻结」
> 关联：`starfall-save-v3.md`、`starfall-sqlite-migration.md`、`starfall-game-core.md`、`starfall-p0-implementation-constraints.md`
> 外部讨论：`docs/reviews/starfall-authoritative-save/`
> 冲突时以 `starfall-p0-implementation-constraints.md` 为准。

## 1. 目标与非目标

### 1.1 目标

- 登录游局账号后，游戏进度以服务器为唯一权威，不再依赖 `localStorage` 主存档。
- 玩家完全控制浏览器（改 JS、改 localStorage、伪造 HTTP、重放请求、多设备并发）也不能凭空增加服务器认可的金币、契约、角色、保底、奖励或排行榜积分。
- 登录后的保存是自动的：每个有效操作成功即落库，不再有「上传」按钮。
- 未登录仍可玩，但只是游客本地档：不进排行榜、不保证跨设备。
- 旧存档迁移一次完成：系统自动选最新，清空探索积分重新计榜，旧数据立即删除。

### 1.2 非目标

- 不做 Redis、WebSocket、多实例、消息队列。
- 不做完整事件溯源；只保留操作幂等记录和关键经济审计。
- 不做每秒数据库 tick，不做每次点击一次事务。
- 不做单账号单设备在线，不踢下线。
- 不做全量资源动态鉴权代理（语音/动画先做 UI 锁）。
- 不做自动存档合并、last-write-wins、复杂经济反作弊模型。

## 2. 核心原则

1. **服务器权威 ≠ 每个 UI 变化都请求服务器。** 服务器只掌握能改变持久化权益的计算；动画、滚动、音量、页签留在客户端。
2. **客户端只提交意图，不提交完整 `SaveState`。** 服务器加载权威状态、执行规则、写回。
3. **时间、随机数、离线结算、奖励资格全部由服务器决定。**
4. **一次操作 = 一个 SQLite 事务。** 幂等记录和业务状态同事务提交。
5. **部署顺序先服务器后前端。** 服务器先兼容旧客户端，再切新前端，最后关闭旧云存档写接口。

## 3. 权威边界

### 3.1 必须服务器权威

| 系统 | 服务端职责 |
|---|---|
| 金币/契约/星光契约 | 收入、支出、余额、离线结算 |
| 抽卡 | 卡池开放、消耗、随机数、保底、角色入库 |
| 角色 | 拥有、升星、信物、上阵岗位 |
| 建筑/道具 | 购买、升级、价格、产出速率 |
| 远征 | 派遣合法性、结束时间、奖励、兑换 |
| 每日/周任务 | 进度、领取资格、奖励 |
| 好感/魔兽进化/图鉴 | 增长、消耗、条件、奖励 |
| 活动剧情 | 章节顺序、奖励领取 |
| 排行榜 | 积分来源、提交资格、排名 |

### 3.2 服务器计算、客户端展示

- 每秒金币增长：服务器按 `lastSettledAt` 惰性结算；客户端用 `gold + ratePerSecond × (now - settledAt)` 插值显示。
- 离线收益：服务器结算，返回 `OfflineReport`。
- 建筑产出预览、岗位加成预览、远征倒计时：客户端根据权威 state 计算展示。
- 抽卡/招募动画：客户端播放服务器返回的结果。

### 3.3 完全留在客户端

页签、弹窗、音量、动画进度、数字滚动、资源预加载、纯展示的图鉴浏览。

## 4. 身份与存档模式

### 4.1 身份

- 游局授权码 → 星渡 `/api/auth/youju/callback` → 星渡独立 Session（HttpOnly，30 天）。
- `userId`（游局稳定 ID）是权威存档主键。
- `playerId`（星渡账号档案 ID）是排行榜身份；登录后由服务端从 Session 取，客户端不能指定。
- 游客没有服务器身份，只有 `localStorage` 游客档；排行榜拒绝游客。

### 4.2 两种模式

| 模式 | 存储 | 排行榜 | 跨设备 |
|---|---|---|---|
| guest | `localStorage`（`starfall-guild.save.v2`） | 不允许 | 否 |
| account | SQLite `players.save_json` | 允许 | 是 |

- account 模式下，`localStorage` 只允许保存 UI 偏好（音量、页签、引导状态）和不含经济状态的展示缓存；不得保存可写主存档。
- 登出后回到 guest 模式，但**不会**把服务器存档下载到本地；下次登录继续用服务器档。

### 4.3 首次登录迁移

自动选择顺序（详见 `starfall-save-v3.md`）：

1. 账号已有 v3 权威档 → 直接使用，不导入。
2. 账号云存档存在 → 导入账号云存档。
3. 没有账号云存档 → 导入本地游客档。
4. 都没有 → 新建。

- 同步码云存档不参与自动迁移候选，只进冷备（补充约束第 2 节）。
- 账号云存档和游客本地档同时存在时，选账号云存档，不合并。
- 本地档的时间戳不参与和服务器时间的比较；本地档只在服务器没有任何存档时作为唯一来源。
- 导入成功后：`explorePoints=0`、`exploreWeek=null`、`weeklyGoal=null`，排行榜进入新赛季。
- 导入是一次性、原子性、幂等的；`account_imports` 记录来源和时间。
- 导入事务成功后立即删除旧数据（见第 10 节）。

## 5. API

所有接口同源、`Cache-Control: no-store`、JSON 统一 `{ ok, data }` / `{ ok, error }`。

### 5.1 读取

`GET /api/game/v1/state`

```json
{
  "ok": true,
  "data": {
    "state": { "version": 3, "...": "完整权威 SaveState" },
    "revision": 42,
    "settledAt": 1797040000000,
    "ratePerSecond": 12.5,
    "rulesVersion": "3.0.0",
    "serverNow": 1797040000000
  }
}
```

返回完整 state 是允许的：它只是玩家自己的进度，不包含秘密。客户端修改本地副本不会影响服务器。

`GET` 只读，不写库、不增加 revision。需要结算离线收益时调用 `POST /api/game/v1/session.enter`（补充约束第 10 节）。

### 5.2 动作

`POST /api/game/v1/action`

```json
{
  "operationId": "uuid",
  "type": "gacha.pull",
  "payload": { "bannerId": "limited-ur", "count": 10 },
  "expectedRevision": 42
}
```

响应：

```json
{
  "ok": true,
  "data": {
    "state": { "...": "..." },
    "revision": 43,
    "settledAt": 1797040001000,
    "ratePerSecond": 12.5,
    "result": { "kind": "gacha", "results": [] }
  }
}
```

规则：

- `operationId` 必填，UUID；`operations` 使用 `(user_id, operation_id)` 复合主键，不同账号可复用同一 UUID。
- 同一 `operationId` + 相同请求摘要重放返回原结果；摘要不同返回 `409 OPERATION_CONFLICT`。
- `expectedRevision` 可选：购买/升级等无前置确认的操作可以不带，服务器在最新状态上重新验证；抽卡、兑换、恢复等带前置确认的操作建议带。冲突返回 `409 STATE_CONFLICT` + 最新 state。
- 服务器先做 lazy settlement，再执行动作，最后同一事务写 state + revision + operation 结果。

### 5.3 动作清单

| type | payload | 说明 |
|---|---|---|
| `click.batch` | `{ count }` | 服务器按 `lastClickAt` 和冷却计算合法次数 |
| `item.buy` | `{ itemId }` | 购买/解锁建筑 |
| `item.upgrade` | `{ itemId }` | 升级 |
| `gacha.pull` | `{ bannerId, count: 1\|10 }` | 服务端随机与保底 |
| `character.equip` | `{ characterId }` | 上阵 |
| `character.starUp` | `{ characterId }` | 升星 |
| `daily.claim` | `{}` | 每日登录奖励 |
| `dailyTask.claim` | `{ taskId }` | 每日任务奖励 |
| `weekly.claim` | `{ tierId }` | 周目标 |
| `monster.milestone` | `{ threshold }` | 图鉴里程碑 |
| `monster.evolve` | `{ characterId }` | 魔兽进化 |
| `affection.claim` | `{ characterId, threshold }` | 好感奖励 |
| `story.complete` | `{ storyId, chapterId }` | 活动剧情 |
| `story.claim` | `{ storyId }` | 剧情奖励 |
| `expedition.start` | `{ locationId, characterId, monsterIds }` | 开始远征 |
| `expedition.claim` | `{}` | 领取远征奖励，服务器写探索积分 |
| `expedition.exchange` | `{ kind }` | 勋章兑换 |
| `shop.exchange` | `{ itemId }` | 远征商店 |
| `onboarding.claim` | `{}` | 新手奖励 |
| `profile.rename` | `{ name }` | 昵称 |

未知 type 返回 `422 UNKNOWN_ACTION`；payload 用白名单 schema 校验。

### 5.4 迁移

`POST /api/game/v1/import`

- 仅账号 Session。
- 服务端自动按第 4.3 节选择来源；客户端可传 `{ "source": "auto" }`，不接受客户端直接传存档正文。
- 一次性：`account_imports.user_id` 主键，重复调用返回原结果。
- 成功后返回权威 state；客户端清除本地主存档。

### 5.5 历史与恢复（P1）

`GET /api/game/v1/history`、`POST /api/game/v1/restore`：服务器历史快照，最多 5 份；恢复生成新 revision。P0 可先不做，保留接口占位。

### 5.6 排行榜

- `GET /api/leaderboard` 保留。
- `POST /api/leaderboard/submit` 下线，客户端不能再提交积分。
- 探索积分只在 `expedition.claim` 时由服务器累加；远征领取与排行榜更新在同一事务。
- 排行榜按 `season_id` 分赛季；上线时旧榜归档，进入 `S1` 新赛季，所有玩家从零开始，但保留 `player_identities` 历史身份（补充约束第 6 节）。

## 6. 时间、随机、结算

- 统一 UTC；日界 `00:00 UTC`，周界周一 `00:00 UTC`。
- 服务器注入 `now`，规则包不得调用 `Date.now()`。
- Lazy settlement：每次读取/动作前，按 `now - lastSettledAt` 计算金币；上限、效率、离线上限由规则包执行。
- 时间异常：`now < lastSettledAt` 不产生负收益，只把 `lastSettledAt` 修正为 `now`；未来时间戳（> now + 60s）按 now 处理并记录告警。
- 随机数：服务器用 `crypto.randomInt` 注入；规则包用 `random()` 接口；测试用 seeded PRNG。
- 抽卡审计保留：卡池、消耗、结果、抽卡前后保底、`rulesVersion`、`operationId`（只存服务端，不返回给客户端）。

## 7. 幂等、并发、多设备

- `operations(user_id, operation_id, action_type, request_hash, result_json, created_at, PRIMARY KEY(user_id, operation_id))`。
- 同一 `operationId` 永远返回第一次的结果；不可重复动作长期保留，普通动作保留 30 天（补充约束第 3 节）。
- 多设备允许并存：两个设备各自读最新 state、提交意图；服务器串行事务处理。
- 无前置确认的操作（购买、升级、领取）在最新状态上重新验证；有前置确认的操作（抽卡、兑换、恢复）带 `expectedRevision`，冲突返回最新 state。
- 客户端收到 409 时刷新 state，提示「进度已更新」，不盲目重试。
- 可选 P1：`BroadcastChannel` 通知同浏览器其他标签页刷新；不是安全机制。

## 8. 限流

| 维度 | 限制 |
|---|---|
| IP 全局 | 120 次/分钟 |
| 登录 start/callback | 20 次/分钟/IP |
| 导入 | 5 次/小时/用户 |
| 抽卡 | 30 次/分钟/用户（十连算 1 次操作） |
| 点击批次 | 10 次/分钟/用户 |
| 普通动作 | 60 次/分钟/用户 |
| 排行榜读取 | 60 次/小时/IP |
| 云存档旧接口 | 只读，30 次/小时 |

超限返回 `429 RATE_LIMITED`，带 `Retry-After`。

## 9. 错误码

| HTTP | code | 含义 |
|---|---|---|
| 400 | `INVALID_ACTION` | 参数不合法 |
| 401 | `UNAUTHORIZED` | 未登录/Session 过期 |
| 403 | `FORBIDDEN` | 来源无效 |
| 404 | `NOT_FOUND` | 资源不存在 |
| 409 | `STATE_CONFLICT` | revision 冲突 |
| 409 | `ALREADY_CLAIMED` | 已领取 |
| 422 | `UNKNOWN_ACTION` | 未知操作 |
| 422 | `ACTION_REJECTED` | 规则拒绝（余额不足等） |
| 429 | `RATE_LIMITED` | 限流 |
| 503 | `STORAGE_UNAVAILABLE` | 存储不可用 |

错误不返回堆栈、SQL、路径；日志用 `requestId`，不记录存档正文和 Session。

## 10. 迁移与删除

上线迁移顺序：

1. 停 `starfall-api`。
2. 备份 `cloud-saves.json`、`auth.json`、`leaderboard.json`，验证可读。
3. 运行 `migrate-to-sqlite.mjs`：创建 schema，按 `auth.json` 的账号遍历，用 `deriveCloudKey` 找到账号云存档，导入 `players`；同步码账户不导入，写入冷备。
4. 对账：账号数、revision、checksum、关键字段哈希。
5. 启动新版；前端切换到服务器权威。
6. 首次登录触发 `import`：自动选来源、清零探索积分、写 `account_imports`。
7. 迁移事务成功后，立即删除：
   - 前端 `localStorage` 主存档和 3 份备份；
   - `cloud-saves.json` 中该账号的记录和全部历史；
   - 旧同步码云存档全表（同步码功能下线）。
8. 被删数据先写入 `migration-archive-<timestamp>.json`，保留 30 天，只用于事故恢复；到期删除。

注意：账号云存档的 key 是 `deriveCloudKey(CLOUD_SECRET, userId)` 的 SHA-256，`cloud-saves.json` 里只有 hash，没有 userId。迁移脚本必须遍历 `auth.json` 的 `accounts` 反算，不能靠猜。

## 11. 部署与回滚

- 部署顺序：服务器兼容版 → 新前端 → 关闭旧云存档写接口。
- 代码回滚 ≠ 数据回滚：SQLite 上线并产生新数据后，不能直接切回旧 JSON。
- 回滚前必须用 `sqlite-to-json.mjs` 导出，且经过演练；否则只回滚应用代码，保留 SQLite 数据层。
- 生产镜像/部署版本与 `rulesVersion` 绑定；前端/服务端规则版本不一致时，服务器以自己为准，客户端提示刷新。

## 12. 验收标准

1. 玩家改 localStorage、改 JS、重放请求、并发请求，都不能凭空增加金币/契约/角色/保底/奖励/积分。
2. 同一 `operationId` 重复提交只执行一次。
3. 两个设备同时操作不丢进度；冲突返回最新 state。
4. 断网时 account 模式不能写；恢复后从服务器重新读取，不覆盖。
5. 游客本地档不能进入排行榜；登录导入后积分从零开始。
6. 迁移后旧本地档、同步码云存档、账号云存档历史全部删除；冷备可恢复。
7. 备份/恢复演练通过；SQLite 完整性检查通过。
8. 375px、键盘、`prefers-reduced-motion` 的 UI 回归通过。

## 13. 未拥有角色内容锁与十连定价

### 13.1 语音/动画

- 未拥有角色详情页不渲染语音按钮、招募动画按钮；显示「招募后解锁」。
- 不在未拥有状态下生成 `<audio>` / `<video>` URL，不预加载资源。
- 拥有后正常显示入口；语音仍只对配置了 `voice` 的角色生效。
- 静态资源本身仍可直接访问；这是产品访问控制，不是安全访问控制，写入已知限制。

### 13.2 十连

- `GACHA.tenCost = 100`，单抽 `10`，取消十连折扣。
- 保留十连至少 1 名 SR、新手首次十连必出 SSR。
- 余额不足 100 时整单失败，不产生部分抽卡；重复 `operationId` 不重复抽。
- UI 文案同步改为 100，不再暗示十连更便宜。

## 14. P0/P1 实现记录（2026-12-13）

- 已实现：`apps/starfall-game-core` 共享规则、`applyAction`、SQLite 存储层、`/api/game/v1/*`、前端 account 模式自动保存、迁移/预检/备份脚本。
- 存档已升到 v3：`version = 3`、`lastTickAt` → `lastSettledAt`、新增 `rulesVersion` / `importedFrom` / `importedAt` / `leaderboardResetAt`；v2 localStorage 与服务端导入都会迁移到 v3。
- 每日/周重置统一 UTC；动作间隔 ≤180 秒按在线效率结算，超过按离线效率。
- 在线心跳：account 模式每 90 秒调用 `session.enter` 结算；`session.enter` 不写 operations，避免表膨胀；页面恢复可见时立即结算。
- 点击批次上限 10，按服务器 `lastClickAt` 和冷却计算合法次数。
- 同步码 UI 已下线；旧 `/api/cloud/v1/*` 写接口默认 410，仅本地旧接口测试用 `STARFALL_LEGACY_CLOUD_WRITE=1` 开启。
- 旧客户端没有调用 `/api/game`，因此不做 426；旧前端云存档写入已由 410 阻止。
- 角色剧情浏览 `viewedStories` 在 account 模式仍是本地 UI 状态，未写服务器；不影响奖励。
- 历史快照/恢复（P1 表 `player_snapshots`）尚未实现。
- 详细验证与未验证项见 `docs/verification/starfall-authoritative-p0-2026-12-13.md`。

## 15. 已知限制

- 静态语音/动画资源仍可直接访问；UI 锁只控制正常入口。
- 账号共享无法防；只能靠 Session 和限流。
- 本地游客档可被修改；它不参与排行榜，导入时标记来源并清零积分。
- 单实例 SQLite；未来多实例需要重新设计。
