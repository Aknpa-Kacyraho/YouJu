# ICP 备案号页脚展示

- 日期：2026-11-30
- 状态：**DEPLOYED（生产 `youju:0.1.22` healthy）**
- 备案号：`蜀ICP备2026076032号`
- 范围：根域个人站页脚 + 游局首页页脚；链接工信部备案系统
- 未包含：公安联网备案号（待审核通过后补）

## 实现

- `src/content/legal.ts`：备案号与工信部链接的单一来源
- `src/components/hub/hub-footer.tsx`：个人站页脚
- `src/app/page.tsx`：游局首页页脚
- `src/app/site/hub.css`：页脚链接样式与 focus-visible

链接使用 `target="_blank"` + `rel="noopener noreferrer"`，指向 `https://beian.miit.gov.cn/`。

## 验证

- `npm.cmd run verify`：64 文件 / 349 项通过
- 本地 1440/375：根域与游局首页均显示备案号，无横向溢出
- 生产 smoke：
  - `https://kacyraho.site/` 200，HTML 含 `蜀ICP备2026076032号` 与工信部链接
  - `https://kacyraho.site/music` 200
  - `https://kacyraho.site/studio/media` 307 → `/studio/login`
  - `https://kacyraho.site/api/health` 404
  - `https://play.kacyraho.site/` 404（未开放）
  - `https://www.kacyraho.site/` 301 → `https://kacyraho.site/`
- 镜像：`youju:0.1.22`；回滚 `youju:0.1.21`

## 未验证 / 后续

- 公安联网备案仍在审核；通过后补公安备案号。
- `play` 仍未开放，Caddy 保持全路径 404。
- 根域页脚已上线；游局页脚要等 play 反代开放后才会公开可见。
