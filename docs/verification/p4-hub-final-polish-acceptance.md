# T-022 触控、焦点与次级文字验收

> 日期：2026-11-26
> 结论：**通过，转 DONE；个人站视觉冻结 v1。**

## 验收环境

- `npm run build` 产物 + standalone，临时预览库 `.tmp/preview-t022.db`（验收后删除），端口 3103。
- 浏览器：Playwright Chromium，`http://127.0.0.1:3103/site`。

## 结果

| 检查项 | 结果 |
|---|---|
| 桌面 header 高度 | 71px（含 1px border，原 70），未变高 |
| 桌面 brand 高度 | 44px；logo mark 仍 34px |
| 桌面 nav 链接高度 | 34px；nav 容器 `clientHeight 46 = scrollHeight 46`，焦点环有余量 |
| 375 header 高度 | 111px（含 border，原 110） |
| 375 brand / nav | brand 44px；6 个导航链接均 44px |
| 375 横向溢出 | `scrollWidth 360 = clientWidth 360` |
| `--hub-faint` | `rgb(130, 131, 154)`；对比度 5.3:1（纯底）/ 4.38:1（星云最亮） |
| `--hub-muted` | 未改，层级未反转 |
| 键盘焦点 | Tab 1 skip link、Tab 2 brand、Tab 3 Home：全部 `:focus-visible`，紫色 2px、offset 3px |
| 焦点环裁剪 | nav `scrollHeight === clientHeight`，未裁剪 |

## 截图

- `docs/verification/deep-space-1440-t022.png`
- `docs/verification/deep-space-375-t022.png`

说明：截图中的紫色矩形是当前 Home 的键盘焦点环，用于验收焦点态；不是常驻视觉。

## 未验证

- 真机 Safari / iOS、屏幕阅读器。
- 页脚链接桌面端点击高度仍是文字行高；移动端已 44px。本次按要求只处理 header brand。
- nav 焦点环余量约 1.5px；未来导航字号/字重变大需重新留空。

## 结论

brand 触控高度 44px 且 header 总高不变；nav 焦点环不再被 `overflow` 裁剪；键盘焦点统一紫色 2px/3px；faint 从约 3.2:1 提到 5.3:1 / 4.38:1，可读性提升但未破坏层级。T-022 通过。

## 个人站视觉冻结 v1

T-009 / T-013 / T-021 / T-022 已完成并验收。个人站视觉冻结为 v1：

- 后续只修 bug、可访问性或内容错误；
- 不再做风格微调、不追加动效；
- 新需求必须单独立项并说明理由。
