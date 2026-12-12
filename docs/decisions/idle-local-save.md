# 《星渡公会》本地存档规范 v0.1

> 日期：2026-12-11
> 状态：**已实施（本地存档）；替代原 PersistentSave 方案**
> 关联：`docs/decisions/idle-game-2026-12-11.md`、`apps/starfall-guild/src/game/save.ts`
> 原 `docs/decisions/idle-persistent-save.md`（游局 Prisma/API 方案）已作废。

## 1. 边界

- 独立小游戏不依赖游局数据库、认证、API、房间生命周期。
- 存档保存在玩家浏览器 `localStorage`，key：`starfall-guild.save.v1`。
- 支持导出/导入存档码，换设备或清缓存前可备份。
- 已知取舍：客户端时间可被修改；单机游戏不设竞争性排行榜，不追求服务端级防作弊。
- 清缓存/换浏览器会丢档，必须通过导出码恢复；UI 明确提示。

## 2. 存档结构

```ts
interface SaveState {
  version: 1;
  gold: number;
  items: Record<string, number>; // itemId -> level，未拥有则不存在
  lastTickAt: number;            // 毫秒时间戳
  lastClickAt: number;           // 手动整理冷却
  createdAt: number;
  stats: {
    totalEarned: number;
    totalClicks: number;
    offlineClaims: number;
    playSeconds: number;
  };
}
```

- 只存 ID、等级、数字和布尔值；不存函数、Date、Map、Set、BigInt。
- 内容表（物品名称/价格/加成）在代码中，存档只存 `itemId -> level`；新增物品不需要迁移存档。
- `version` 用于结构迁移；当前为 1。

## 3. 读取与校验

1. 读取 `localStorage`。
2. `JSON.parse`。
3. 校验 `version`、`gold`、`items`、`stats`、时间字段。
4. 校验失败或不存在：创建新存档。
5. 读取成功后执行一次离线结算，并把结算后的存档立即写回。

`src/game/save.ts` 的 `isSaveState` 是唯一校验入口；新增字段时必须同步校验。

## 4. 保存时机

- 每 5 秒自动保存一次。
- 购买、强化、手动整理、导入、重置后立即保存。
- 页面 `visibilitychange` 变为 hidden 时保存。
- 不做每秒写 localStorage（写入频繁且无必要）。

## 5. 离线结算

```text
elapsed = max(0, now - lastTickAt)
effective = min(elapsed, offlineCapSeconds)
gain = ratePerSecond × (effective / 1000) × 0.5
```

- 离线效率 50%；基础上限 8 小时；怀表 +2h；沙漏 +4h；最大 14h。
- 结算与 `lastTickAt = now` 在同一次状态更新中完成。
- 只有 `effectiveSeconds >= 60` 且 `gain > 0.5` 才显示“欢迎回来”弹窗，避免刷新页面误弹。
- 时间回拨（now < lastTickAt）：按 0 收益处理，`lastTickAt` 更新为 now。
- 在线 tick 按 100% 收益，每秒更新一次 UI；离线结算按 50%。

## 6. 导出/导入存档码

- 导出：`SG1.` + Base64(JSON)。
- 导入：校验前缀、Base64、JSON、`isSaveState`；失败提示“存档码无效或已损坏”。
- 导入会覆盖当前存档；UI 需要明确确认。
- 导出码可能较长，使用 textarea 显示，提供复制按钮。
- 不在导出码中包含任何账号、Cookie、设备信息。

## 7. 重置

- 二次确认后 `localStorage.removeItem`，创建新存档。
- 重置不可撤销；不保留历史存档。

## 8. 测试计划

### 单元/手动

- 新档：金币 0、无物品、lastTickAt=now。
- 购买/强化：金币扣除、等级 +1、满级拒绝、未解锁拒绝。
- 离线：0 秒、1 分钟、8 小时、14 小时、负时间。
- 刷新：不重复发离线奖励；弹窗只在有效离线 ≥60 秒时出现。
- 导出 → 清缓存 → 导入：金币、物品、统计、lastTickAt 一致。
- 损坏存档码：提示错误，不覆盖当前存档。
- 多标签页：后保存的覆盖先保存的（本地单机，接受最后写入；如需严格并发再引入版本号）。
- 375px：存档弹窗可滚动，按钮 ≥44px。

## 9. 后续演进

- 若上线后需要跨设备自动同步，再评估独立轻后端（不接游局账号）。
- 引入云端时保留本地存档作为离线副本；同步冲突以版本号/最后写入策略处理。
- 新存档字段必须递增 `version` 并提供迁移函数。
- 内容更新只加 `itemId`，不删除已拥有物品的记录；删除物品只从内容表移除并标记 `retired`。
