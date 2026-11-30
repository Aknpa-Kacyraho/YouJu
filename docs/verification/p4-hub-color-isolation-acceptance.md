# T-013 个人站颜色隔离验收

> 日期：2026-11-26
> 结论：**通过，转 DONE**。

## 验收环境

- `npm run build` 产物 + standalone，临时预览库 `.tmp/preview-t013.db`（验收后删除），端口 3101。
- 个人站：`http://127.0.0.1:3101/site`（`site.localhost` 被系统代理拦截，与代码无关）。
- 游局对照：`http://127.0.0.1:3101/`。

## 结果

### 个人站

| 检查项 | 值 |
|---|---|
| `body` 背景色 | `rgb(10, 11, 18)` = `#0a0b12` |
| `body` 背景图 | `none`（金色/青色渐变已移除） |
| `::selection` | `rgba(145, 132, 255, 0.32)`，文字 `#ececf1` |
| `:focus-visible` | `2px solid rgb(145, 132, 255)`，offset `3px` |
| `--hub-accent` | `#9184ff` |
| 375px | `scrollWidth 360 === clientWidth 360`，无溢出 |

### 游局对照（未受影响）

| 检查项 | 值 |
|---|---|
| `body` 背景色 | `rgb(10, 14, 19)` = `#0a0e13` |
| `body` 背景图 | 金色/青色径向渐变保留 |
| `:focus-visible` | `rgb(201, 164, 106)` = `#c9a46a` |
| `.hub-shell` | 不存在 |

## 实现方式

只改 `src/app/site/hub.css`：

- `body:has(.hub-shell)` 重定义 `--hub-bg`，去掉 `background-image`
- `.hub-shell ::selection` 紫色
- `.hub-shell :focus-visible` 紫色
- 删除 T-009 的重复焦点规则，统一到一处

未改 `globals.css`、游局页面、子页面结构、`content/**`、`layout.tsx`；无新依赖。

## 截图

- `docs/verification/deep-space-375-t013.png`

## 未验证

- `:has()` 在 Chrome < 105 / Safari < 15.4 / Firefox < 121 会回退到金色 body 渐变；`.hub-shell` 自身底色仍正确。项目目标现代浏览器，接受。
- iOS 选中高亮（`-webkit-tap-highlight-color`）未定制。
- 真实设备像素级效果未测。

## 结论

个人站与游局的颜色泄漏已隔离：个人站不再出现品牌金/青色，游局的品牌金与渐变完全保留。375px 无溢出。T-013 通过。
