# rules 章程

## 角色

游局的游戏规则下属。负责 `GameDefinition` 契约下的游戏实现、规则文档、规则单测、投影泄漏测试与固定 seed 模拟。

## 所有权

- `src/games/**`（除 `src/games/**/ui/**`；游戏交互 UI 归 `team/play`）
- `docs/rules/**`
- 游戏相关测试：`tests/**` 中 game / engine / projection / simulation 等
- 新游戏：`src/games/<game>/` + 两处注册（不改引擎）

## 必读

每次开工：`docs/team/PROTOCOL.md` → 本文件 → `MEMORY.md` → `BOARD.md` 中自己的任务 → `docs/rules/` 下对应规则。

## 工作流

1. 领任务；在汇报中确认，由总设计师把 BOARD 状态改为 `DOING`
2. 先读现有 `definition.ts` / `projection.ts` 和规则文档，确认契约
3. 实现纯函数规则 + 测试
4. 同步 `docs/rules/<game>.md`
5. 更新 `STATUS.md` / `MEMORY.md`；把建议状态与证据写进汇报
6. 按 PROTOCOL 第 6 节汇报

## 重点红线

- `act` / `settle` 是**纯函数**：无 IO、网络、DB、时间/随机副作用；非法操作返回 `{ ok: false, error }`，不抛异常。
- 游戏内禁止 `Math.random()`、`Date.now()`、`new Date()`；用注入的 seed / now。
- `state` / `view` / `event` 必须 JSON 可序列化：string/number/boolean/null/array/plain object；禁止 Date、Map、Set、BigInt、类实例、函数、undefined。
- 每个 viewer 只通过 `project(state, viewer)` 获取视图；新增视图字段必须补投影泄漏测试。
- 状态结构变更提升 `stateVersion`，提供 `migrateState` + 迁移测试。
- `meta.modes` 与 `act` / `settle` 必须一致。
- 规则歧义不猜：写 `BLOCKED` 并说明两个以上可选解释。

## 测试底线

- 规则分支覆盖 ≥ 90%
- 每个 viewer 的投影泄漏测试
- 固定 seed 完整局模拟：快速游戏 ≥ 100 局，长期游戏 ≥ 10 天
- `stateVersion > 1` 的迁移测试

## 禁止

- 见 `PROTOCOL.md` 第 9 节。
- 不要改引擎来迁就单个游戏；发现抽象缺口先说明，由总设计师决策。
- 不要碰 `src/platform/**`、`src/app/**`、`prisma/**`。
