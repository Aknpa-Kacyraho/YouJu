# 游客短期身份与清理（2026-12-10）

## 产品规则

游客只用于临时凑局，不作为长期身份保存：

- 游客 Session 最长 **24 小时**，不是注册玩家的 30 天。
- 无引用的游客 User 在创建 **24 小时后**自动删除（每天清理一次）。
- 有房间、对局、聊天、反馈、审计等历史引用的游客保留最小 User 行，用于历史外键与显示；它们没有长期 Session，也不进入排行榜。
- 注册玩家不受影响，仍保持 30 天登录。

## 实现

- `src/platform/auth/guest-session.ts`
  - 游客登录后把 Session 的 `expiresAt` 压到 24 小时。
  - 同步把 `Set-Cookie` 的 `Max-Age` 改成 `86400`。
  - 复用已有游客 Session 时也压回 24 小时（`limitGuestSessionsForUser`）。
- `src/app/api/auth/guest/route.ts`
  - 在昵称更新之后缩短 Session；因为 `updateUser` 可能刷新 Session，顺序不能反。
- `src/platform/auth/guest-retention.ts`
  - 每天扫描匿名 User：
    - 创建超过 24 小时；
    - 没有未过期 Session；
    - 没有任何 Room/Game/Chat/Feedback/Audit 等引用。
  - 满足条件才删除；有历史引用的跳过，避免破坏历史对局。
- `src/instrumentation.ts` 启动每日游客清理。

## 验证

- `tests/integration/guest-reuse.test.ts`：
  - 新游客 Set-Cookie `Max-Age=86400`；
  - 数据库 Session 约 24 小时。
- `tests/integration/guest-retention.test.ts`：
  - 无引用旧游客删除；
  - 有活跃 Session 保留；
  - 有房间引用保留；
  - 新游客保留。
- `tests/integration/guest-name-update.test.ts`：更新昵称后仍返回缩短后的 Cookie。
- `npm.cmd run verify`：90 files / 521 tests passed。

## 注意

- 已有旧游客 Session 可能仍按旧过期时间存活到过期；新登录游客立即使用 24 小时规则。
- 有历史记录的游客不能被物理删除，否则会破坏历史对局外键；这是“保留最小引用”而不是“长期保留资料”。
- 游客清理每天执行一次，不是精确 24 小时整点删除；实际删除时间约为创建后 24–48 小时。
- 本轮未部署，需随下一个小版本上线。
