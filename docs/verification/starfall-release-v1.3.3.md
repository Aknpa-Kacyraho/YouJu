# 星渡 v1.3.3 发布说明（2026-12-13）

> 发布：`starfall-release-v1.3.3`
> 范围：frontend-only；`starfall-api` / server / 数据库 / 存档不变
> 生产前端：v1.3.1 → v1.3.3

## 1. 用户反馈

旧「剧场式播放器」把一张不透明 `stage` 插画贴在全屏暗背景中央，只有一张 `guild-hall` 背景，没有透明立绘或表情差分；第一幕约 389 行台词，逐句点「继续」，阅读被切成几百次点击。

## 2. 本次改动

- 角色专属剧情改为章节阅读器：章首横版彩页 + 整幕连续滚动正文，不再逐句点击。
- 连续旁白合并成段；对白「角色名：台词」接排；场景切换细线分隔；顶部滚动进度。
- 选项内嵌正文；核心选择未完成时禁止领取首通奖励，日常互动可跳过；文末结算，页首保留「跳过并结算」。
- 活动剧情、好感短事件复用同一个 `StoryReader`；好感短事件新增 `ShortStoryModal`。
- 修复固定定位弹窗无法参与全局焦点陷阱的问题；关闭阅读器后焦点回到触发按钮。
- 未修改 `game-core` 剧情数据、服务端动作、奖励或存档字段。

## 3. 发布物

- 前端 `app/dist/index.html`：`9E26E76FCC5E0D4EEEC04F1E19DB9FEE785A145CC634D741A4F8C85D9B95FB4A`
- 前端 `app/dist/assets/index-_y85nyf7.js`：`4B7278F6C52D4795A9DD31E054237833E3841C7C5CCF87B56F4DACAE6771E3DB`
- CSS：`assets/index-BnZqZSRV.css`

## 4. 验证

- `apps/starfall-guild`：`npm.cmd run build` 通过；`npm.cmd run test` 3 个测试文件、70 项通过。
- 浏览器实测（本地桌面 1897×896、375×812）：试读/正式、章首彩页、连续正文、核心/日常选项、金币 +20、存档写入、核心选择未完成禁止结算、重看、Tab 循环、Esc 焦点归还。
- 详细记录：`docs/verification/starfall-hoshiori-character-story-2026-12-13.md` 第 6 节。

## 5. 部署方式

按 v1.3.1 的 frontend-only 流程：

1. 只停 `starfall-web`，`starfall-api` 保持运行。
2. 归档当前 `/opt/starfall/dist` 到 `/opt/starfall/archive/v-pre-v1.3.3/dist`。
3. 清空并复制新 `dist` 内容到 `/opt/starfall/dist`，保留目录 inode。
4. 启动 `starfall-web`。
5. smoke：静态入口、`/api/health`、旧 leaderboard 410、阅读器入口、375px。

## 6. 回滚

- 恢复 `/opt/starfall/archive/v-pre-v1.3.3/dist` 内容，重启 `starfall-web`。
- 不影响 server、数据库、存档或其他容器。

## 7. 未验证

- 真机 iPhone/Safari 的软键盘与动态视口。
- 活动剧情 `EventStoryModal` 当前没有入口，只做 typecheck/build 覆盖。
- 不同角色 `stage` 图在章首统一裁切下的构图。
- 真实玩家对五幕文本的接受度；本次只改呈现，未重写文稿。
