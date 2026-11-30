# 产品体验收尾最终验收（T-054～T-057）

> 日期：2026-11-27
> 结论：**E1/E2/E3 排版、游局 44px 收尾、根级中性错误页、个人站触控区域全部完成；最终 verify 通过。**
> 边界：未改 `globals.css`、共享颜色 token、游局 API/规则/SSE/权限、个人站视觉体系；未部署、未连 VPS、未 commit/push；play 仍 404。

## 1. 状态

| 任务 | 状态 | 结果 |
|---|---|---|
| T-054 E1/E2/E3 排版 | `DONE` | 正文 15px；h1 600/h2 500；serif 白名单；20/32 保留 |
| T-055 游局 44px 收尾 | `DONE` | 首页 CTA/页脚、管理员/房间独立链接 |
| T-056 根级错误页中性兜底 | `DONE` | Next16 `retry`；中性视觉；44px；生产故障注入通过 |
| T-057 个人站触控区域 | `DONE` | Header/Footer/文字链接命中区；视觉冻结 |

## 2. E 排版实测

| 页面 | 结果 |
|---|---|
| 首页 | Hero serif 600；品牌 serif 600；游戏卡 h2 sans 500；描述 15px；Header CTA 44px；页脚 44px；375/1440 无溢出 |
| `/enter` | h1 serif 600；说明/标签 15px；提交 44px；375/1440 无溢出 |
| `/rooms` | h1 sans 600；说明 15px；375/1440 无溢出 |
| 房间内 | h1 sans 600；聊天/说明 15px；聊天输入 44px；375/1440 无溢出 |
| 对局页 | 游戏名 serif 600；区块 h2 sans 500；说明 15px；手牌数字 sans 36px；375/1440 无溢出 |
| 管理员/loading | 仅静态检查；管理员需 TOTP，未浏览器实测 |

截图：

- `t-054-home-375.png` / `t-054-home-1440.png`
- `t-054-enter-375.png` / `t-054-enter-1440.png`
- `t-054-rooms-375.png` / `t-054-rooms-1440.png`
- `t-054-game-375.png` / `t-054-game-1440.png`
- `t-054-room-in-game-375.png` / `t-054-room-in-game-1440.png`

## 3. 根级错误页（T-056）

生产构建 + 临时探针（已删除）：

- 服务端错误与客户端错误均进入 `src/app/error.tsx`。
- 标题“出错了”；文案“页面暂时无法显示。”；无游局“操作没有完成”、无个人站错误页文案。
- 无 `text-brand`/`bg-brand`/`border-brand`/`font-display`/`hub-*`；中性 canvas/surface/ink。
- 重试/回到首页均 44×44；焦点为 `ink` 中性色 2px + 3px，不是品牌金。
- 点击“重试”可恢复客户端错误页，无 React #441；服务端错误重试会重新报错，属预期。
- 375/1440 无溢出。
- 截图：`t-056-root-error-375.png`、`t-056-root-error-1440.png`。

## 4. 个人站触控（T-057）

- `.hub-nav a`：伪元素 44 高，宽 48–50；header 高度 111/71（含边线），星标/视觉不变。
- `.hub-text-link`：伪元素 44×50.8；`.hub-brand` 44；子页返回/平台外链按报告补命中区。
- `.hub-footer-nav a`：伪元素 44 高；宽度约 29.5，保持密集行不重叠。
- 375/1440 无横向溢出；header/footer 布局与深空视觉未改。
- 截图：`t-057-site-touch-375.png`、`t-057-site-touch-1440.png`。
- **唯一例外**：footer 密集导航只补 44 高、未补 44 宽；强行 44 宽会与相邻链接命中区重叠或改变 footer 布局。若要求严格 44×44，需调整 footer 间距/视觉并另行批准。

## 5. 验证

- 最终 `npm run verify`：**51 文件 / 273 项**，退出码 0（lint/typecheck/test/build + standalone）。
- 临时根级探针已删除；`.next/types` / `.next/dev/types` stale 缓存已清理；最终 build 不含探针。
- 临时库、预览进程、临时脚本均已清理。

## 6. 未解决 / 真实限制

1. **footer 密集导航宽度例外**：44 高、约 29.5 宽；未强行 44×44，见上。
2. **管理员页/loading**：管理员需 TOTP，未浏览器实测；loading 仅静态检查。
3. **根 layout 自身错误**：根级 `error.tsx` 不捕获根 `layout.tsx` 自身错误，需要 `global-error.tsx`，未授权未新增。
4. **根级 `not-found.tsx`**：本批未改，仍保留原 serif/游局风格；正常个人站 404 由 `site/not-found.tsx` 覆盖。若未来路由变化需要中性化，另行批准。
5. **E 盘点行号**：实施后部分行号已变化；后续若继续 E 调整需重新定位。
6. **T-037/T-038 旧 Cookie 残留**：多端口临时库验收时首次游客创建再次触发 `guest_name_update_failed`，重试成功；属已知残留，不是本批回归。
7. **success 4.700:1** 余量薄；改 token/透明度前需重采样。
8. 未用真实屏幕阅读器；验证了角色/属性、焦点、44px 和 375/1440。

## 7. 结论

产品体验收尾完成。E 排版已按规范落地，游局独立控件达到 44px，根级错误页中性化并修复 Next16 retry，个人站触控区域补齐且视觉冻结。后续应把精力转向游戏内容与实际玩法；除 footer 宽度例外和共享 not-found/global-error 边界外，不再围绕 UI 基础规范继续拆分。
