# T-101 「随记」改为「更新日志」

- 日期：2026-11-29
- 状态：**DEPLOYED（2026-11-29 12:00Z，生产 `youju:0.1.13` healthy）**
- 触发：用户不想写日记，要求把随记改成更新日志

## 1. 改动

- 导航：`Journal` → `Changelog`（仍指向 `/journal`，不破坏旧链接）。
- 页面：
  - 标题「随记」→「更新日志」
  - 英文 `Notes, fragments, thoughts.` → `What changed.`
  - 说明「开发记录与偶尔留下的想法。」→「站点、内容与开发上的变更记录。」
  - 空状态「还没有写。」→「还没有更新记录。」
  - 详情返回「返回 Journal」→「返回更新日志」
- 首页：
  - section kicker `NOTES` → `CHANGELOG`
  - 标题「随记」→「更新日志」
  - 链接「查看随记」→「查看更新日志」
  - `JournalList` 改为读取 `data/studio/posts.json`，首页 `revalidate=60`
- 分类：`dev/games/music/art/life` → `site/content/fix/dev`
  - 站点 / 内容 / 修复 / 开发
- Studio：
  - 入口「文章」→「更新日志」
  - 「文章管理」→「更新日志管理」
  - 「新建文章/保存文章/删除文章」→「新建记录/保存记录/删除记录」
  - 新记录默认分类 `site`

## 2. 验证

- 本地 `/journal` H1「更新日志」，导航含 `Changelog`，页面无「随记」。
- 首页 section 标题「更新日志」，kicker `CHANGELOG`，链接「查看更新日志」。
- 全量 `npm.cmd run verify`：61 文件 / 334 项通过。
- 截图：`docs/verification/t-101-changelog-1440.png`。
- 生产 `data/studio/posts.json` 不存在，分类枚举变更不会破坏现有记录；`games.json` 保留。
- 线上 `youju:0.1.13` healthy：`/journal` 含「更新日志」1 处、旧「随记」0 处、导航含 `Changelog`；首页含 `CHANGELOG`；play 404。

## 3. 部署

- 镜像：`youju:0.1.13`；回滚 `youju:0.1.12`。
- 无 migration；`/journal` URL 保持不变。
