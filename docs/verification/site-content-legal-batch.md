# 备案等待期内容与合规批次

- 日期：2026-12-01
- 状态：**DEPLOYED（生产 `youju:0.1.24` healthy）**
- 范围：公开站内容可信度、隐私/条款、注册/登录提示、保存期限与年龄确认

## 内容

- Games：评分为空时不再显示“评分待填写”和整块评分区；真实测评文字保留。
- Changelog：新增 3 条真实记录（ICP 备案、游局 0.1.22、Studio M2 验收中）；无 Studio `posts.json` 时使用内容种子。
- YouJu 项目页：改为“ICP 已通过，等待公安备案与 play 开放验收”，删除过期文案。
- 隐私政策 `/privacy`、用户协议 `/terms`：描述账号、会话、房间、聊天、对局、反馈、日志与备份处理；公开联系暂用 GitHub。
- 保存期限：账号存续期、会话 7 天、每日备份 14 天、每周备份 56 天、容器日志 3×10 MB。
- 注册增加必选确认“已满 14 周岁并同意条款”；登录/游客入口同步提示。
- 页脚与注册/登录页加入隐私/条款入口。

## 验证

- `npm.cmd run verify`：64 文件 / 349 项通过。
- 本地 1440/375：Games、Journal、YouJu、隐私、条款、注册、登录均无横向溢出。
- 生产 smoke：
  - 根域 200，含 `蜀ICP备2026076032号`、新 Changelog 与 YouJu 新文案
  - `/games` 不再出现“评分待填写”
  - `/privacy`、`/terms` 200
  - `/studio/media` 307 → `/studio/login`
  - 根域 `/api/health` 404
  - `play.kacyraho.site` 404（未开放）
  - `www` 301 → 根域
- 镜像：`youju:0.1.24`；回滚 `youju:0.1.23`

## 未完成 / 注意

- 隐私政策/用户协议是工程草案，建议站点所有者做一次法律与联系方式确认；当前公开联系渠道为 GitHub，不使用管理员登录邮箱。
- 备案名“Kacyraho 技术站”与页面品牌“Kacyraho”仍不完全一致；统一备案名或页面名称需要所有者决定。
- play 仍未开放；Caddy、DNS、数据库未改。
- play 预演见 `docs/verification/play-open-preflight.md`。
