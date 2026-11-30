# STUDIO-MUSIC-02：删除拒绝 UX

- 日期：2026-11-29
- 状态：**DEPLOYED（生产 `youju:0.1.19` healthy）**
- 触发：T-106 发现未确认删除会抛错返回 500，落通用错误页（React #441）；数据安全但交互错误。

## 1. 改动

### Server Action

`deleteMusicAction` 从 `Promise<void>` 改为：

```ts
type MusicDeleteState =
  | { status: "error"; code: "CONFIRMATION_REQUIRED" | "NOT_FOUND" | "STORE_ERROR"; message: string }
  | null;

deleteMusicAction(previous: MusicDeleteState, formData: FormData): Promise<MusicDeleteState>
```

- 没有 `confirm=yes`：返回 `CONFIRMATION_REQUIRED`，不写文件、不删数据；写入 `music.delete.rejected` 审计。
- `music.json` 损坏：返回 `STORE_ERROR`。
- id 不存在：返回 `NOT_FOUND`。
- 成功：保留原逻辑，写文件、审计、`revalidatePath`、`redirect("/studio/music")`。
- 管理员校验、限流、服务端确认检查全部保留；不依赖客户端 checkbox。

### 客户端

新增 `src/components/studio/delete-music-form.tsx`，使用 `useActionState`：

- 未确认时在表单内显示 `role="alert"` 的错误，不导航、不 500。
- 删除中禁用按钮。
- 成功仍跳回 `/studio/music`。

## 2. 验证

### 单测

`tests/unit/studio-music-actions.test.ts` 4 项：

- 无 confirm：返回 `CONFIRMATION_REQUIRED`，`writeMusic` 未调用，写拒绝审计；
- 有 confirm：调用 `writeMusic` 并 redirect；
- 损坏 store：返回 `STORE_ERROR`；
- 未知 id：返回 `NOT_FOUND`。

全量 verify：**63 文件 / 345 项通过**。

### 隔离 UI E2E

临时 SQLite + 临时 ADMIN + 正常 TOTP 绑定，打开种子曲目编辑页，移除前端 `required` 后直接提交删除：

- Server Action 响应 **200**（不再 500）；
- 页面显示内联 `请先勾选删除确认，再执行删除。`；
- 无“页面暂时无法显示”错误页；
- 公开 `/music` 仍 10 行，首曲仍为 `過惰幻`；
- `music.json` 未创建；
- 审计出现 `music.delete.rejected`。

截图：`docs/verification/t-109-delete-inline-error.png`。

## 3. 限制

- 本次只处理删除确认/已知 store 错误；其他未预期写失败仍按 500 处理。
- 未确认删除现在会写一条审计；如果审计本身失败，拒绝行为仍返回内联错误（审计失败被吞掉）。
- 生产管理员账号/代理仍未验证；本次 UI 验证在隔离环境。
- 生产部署需重建 app 镜像；备份 cron 不受影响。

## 4. 部署

- `youju:0.1.19` 已上线，app healthy；`/`、`/music`、`/projects`、`/about`、`/games`、`/journal` 均 200。
- `/studio/music` 未登录 307 到 `/studio/login`；play 仍 404；生产 `/music` 10 行、无测试标题。
- 回滚 `youju:0.1.18`；未改 Caddy/DNS，无 migration。
