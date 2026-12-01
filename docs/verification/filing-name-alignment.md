# 备案网站名称展示

- 日期：2026-12-01
- 状态：**DEPLOYED（生产 `youju:0.1.25` healthy）**
- 背景：ICP 备案网站名称为“Kacyraho 技术站”，页面品牌为“Kacyraho / Personal Digital Space”

## 改动

- `src/content/legal.ts` 增加 `icp.siteName = "Kacyraho 技术站"`，作为单一来源。
- About 页增加“备案”事实项：`Kacyraho 技术站（ICP 备案网站名称）`。
- 页脚增加“备案网站名称：Kacyraho 技术站”，保留 Kacyraho 品牌与 ICP 备案号。

## 边界

- 只做公开信息对齐，不改变 ICP 备案名称，不触发备案变更。
- 公安备案审核期间不改主体、域名、接入商。
- play 仍 404；Caddy、DNS、数据库未改。

## 验证

- 本地 375：About 与页脚均显示备案名称，无横向溢出。
- 完整 `verify`：64 文件 / 349 项通过。
- 生产 smoke：根域、About 200；页脚含备案名称与 ICP 号；play 404；www 301。
- 镜像：`youju:0.1.25`；回滚 `youju:0.1.24`。
