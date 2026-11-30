# T-067～T-069 最终验收：Rematch 矩阵、4p 设计、2p 原型

> 日期：2026-11-27
> 结论：**T-067/T-068/T-069 完成；2p 原型可本地试玩；真人 3–5 场试玩与《共谋》正式实现仍待后续。**
> 边界：未部署、未连 VPS、未执行生产 migration、未 commit/push；play 仍 404。

## 1. 状态

| 任务 | 状态 | 结果 |
|---|---|---|
| T-067 Rematch 专项 P4-2 矩阵 | `DONE` | 11/11 专项；未发现权限漏洞；未重开整个 P4-2 |
| T-068 《共谋》4p 重设计 | `DONE` | 4 模块/4 目标；零安装位 100%→0%；4p 仍偏容易 |
| T-069 2p 本地原型 | `DONE` | `tools/coop-prototype/**`；17/17 自测；本地可玩 |
| T-070 3–5 场真人试玩 | `TODO` | 原型已就绪，待实际玩家 |
| T-071 规则定稿/正式实现 | `BLOCKED` | 等 T-070 |

全量 `npm run verify`：**53 文件 / 293 项**，退出码 0。

## 2. T-067 Rematch 专项权限矩阵

- 新增 `tests/integration/rematch-permission-matrix.test.ts`，11/11 通过；无业务代码改动。
- 覆盖：未登录 401、非房主 403、房主 200；LOBBY/IN_GAME/CLOSED/FINISHED/ACTIVE、缺失 Room/Game；跨源 403；限流 429 + Retry-After；顺序重复/并发 rematch 仅一个新局；成员/座位快照；原成员/非成员新旧局权限；房主转移；Session 撤销/封禁；日志无敏感字段。
- 未发现权限/状态/并发漏洞。
- **不重开整个 P4-2**：仅 sanity 跑既有矩阵 4/4；未重跑 TOTP/管理员/全部路由。
- 报告：`docs/verification/t-067-rematch-permission-matrix.md`。

## 3. T-068 《共谋》4p 重设计

- 新规则：`docs/rules/coop-4p.md`。
- 方案 A：4 模块 O2/PWR/ESC/COM、4 个 2×2 区、4 目标；每人独占 1 模块、2 条线索（至少 1 条自己模块）；每人必须亲自安装自己的模块；6 回合为首发候选，8 回合宽松。
- 方案 B（角色化线索）不推荐：role coverage 84.2%，生成成本更高，无胜率优势；严格 100% 角色覆盖信息冗余、生成脆弱。
- 500 seeds（4mod）：
  - 每座位安装 `[1,1,1,1]`；零安装位局 **0%**（旧 3mod 4p 为 100%）
  - own-module 线索覆盖 100%；单人独解 0%；留一唯一 4.6%
  - 4p 6 回合：free 100%、reveal 100%、coop-cost 79.8%、conservative 34.4%
- **4p 仍偏容易**：完美协作 100%；若要紧张，候选是 5 目标/5 模块、更多故障或更少回合，需另设计，不硬调胜率。
- 2p/3p 旧结果完全复现，默认参数未改。
- 报告：`docs/verification/coop-4p-simulation.md`。

## 4. T-069 2p 本地可玩原型

路径：`tools/coop-prototype/**`，完全隔离：不接房间/API/SSE/正式引擎/registry，不改 `src/**`。

启动：

```powershell
node tools/coop-prototype/server.mjs
# http://127.0.0.1:3130/?seed=playtest-01
```

实现：

- 6×6、3 区、3 模块、3 目标、8 回合、2 人
- 私有线索 + 每回合免费公开 1 条
- mark/place/rotate/swap/repair/pass
- 第 2/4/6 回合故障；压力 3 失败
- handoff 遮罩；公共棋盘/线索/日志始终可见
- seed/URL 重开；结算复盘/真实解/统计

验收：

- `node tools/coop-prototype/self-test.mjs`：**17/17**
- 额外 500 seeds 生成/唯一性/JSON 往返通过
- 本地 Chromium smoke：handoff → 私有线索 → 公开线索 → 玩家 2 交接 → mark/place；第 2 回合故障正确
- 375×812：`scrollWidth=375`，无横向溢出；控件 44px
- 截图：`t-069-prototype-375-handoff.png`、`t-069-prototype-375-private.png`

有意的简化（详见 `RULES-MAPPING.md`）：

- 线索仅 6 条精确交叉模板，不是正式 11 类线索池
- 规则在浏览器内执行，没有服务端权威/DB/幂等/SSE
- 同屏 handoff 不是安全边界；seed 暴露，便于复现
- 只实现 2p

这些足以支持流程/沟通观察，但**不能当作正式实现或好玩证明**。

## 5. 未解决 / 下一步

1. **T-070 真人 3–5 场**：按 `tools/coop-prototype/PLAYTEST.md`，2 人、一台设备、3 个 seed；观察谁主导、两人决策、handoff、沟通、故障、复盘、再来一局。尚未执行。
2. **T-071 规则定稿**：根据真人反馈决定 2p 参数；4p 6 回合可另做 1 组 4 人试玩，观察是否仍有一人指挥/纯标记维修。
3. **正式实现**：通过 T-070/T-071 后再写 GameDefinition/UI/registry、服务端权威、投影、并发/幂等、3p/4p。
4. **P4-1** 仍是生产开放硬前置；本原型不改变 play 404。

## 6. 结论

Rematch 的权限面已专项验证；4p 从“支持位”改为“每人独占模块/目标”，结构上解决了参与感问题但仍偏容易；2p 原型已可本地实际玩，下一步必须由真人试玩决定它是否值得正式做。
