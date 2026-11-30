# T-076 TOTP 管理员注册/强制验证回归

> 日期：2026-11-28
> 结论：**管理员 TOTP 生命周期与 `/admin/feedback` 强制验证通过回归；重复绑定不会静默替换现有 secret。**
> 范围：测试与文档；未修改生产认证逻辑，未开放 play，未部署。

## 1. 背景

生产管理员 `kacyraho@163.com` 已创建但尚未绑定 TOTP。ICP 审核期间无法开放 play，因此先把“管理员初始化 → TOTP 绑定 → 管理 API 强制验证 → 撤销”变成可回归的测试，避免上线时手忙脚乱。

## 2. 新增覆盖

文件：`tests/integration/p4-2-3-admin-totp.test.ts`

在原有用例基础上补充：

1. **`/admin/feedback` 的 TOTP 强制**
   - 未绑定 TOTP 的 ACTIVE ADMIN：403 `TOTP_SETUP_REQUIRED`
   - 未登录：401
   - 普通 PLAYER：403 `FORBIDDEN`
   - TOTP 已验证的 ADMIN 会话：200

2. **Session 撤销**
   - TOTP 已绑定的管理员访问 `/admin/feedback` 正常
   - `revokeUserSessions` 后原 Session 访问 401
   - 重新登录并完成 TOTP 验证后恢复 200

3. **重复绑定**
   - 已绑定管理员再次调用 `two-factor/enable`：
     - 数据库中的 `twoFactor.secret` 不被替换
     - `verified` 保持 true
     - `twoFactorEnabled` 保持 true
     - 旧验证器代码仍可完成登录
     - 若端点返回 200，返回的 URI secret 与旧 secret 一致；否则返回 4xx

4. 原有覆盖继续通过：
   - 未登录/非管理员不能进入绑定流程
   - 未绑定管理员只能访问安全身份，不能访问管理 API
   - 错误密码、错误 TOTP 拒绝
   - 有效 TOTP 启用、旧 Session 撤销
   - 恢复码一次性消费、`trustDevice` 被剥离
   - CLI reset 清 TOTP + 全部 Session
   - `twoFactorEnabled=true` 但没有 verified factor 时不放行
   - disable / view-backup-codes 公共端点 404

## 3. 结果

```text
Test Files  1 passed (1)
Tests       9 passed (9)
```

同时 `npm run typecheck` 与定向 ESLint 通过。

## 4. 未做 / 下一步

- 全量 `verify` 已复跑：**57 文件 / 313 项通过，退出码 0**。
- 生产管理员 TOTP 仍需本人在备案恢复后绑定；测试不能替代生产绑定。
- 未修改 `src/platform/auth/**`；本次只补测试与文档。
- `play` 仍 404；未部署、未 commit/push。
