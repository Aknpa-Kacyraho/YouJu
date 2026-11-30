# T-038/T-039 游客昵称修复与 UI 提示验收

> 日期：2026-11-27
> 结论：**T-038 后端 + T-039 UI 通过，整体 DONE。**
> 范围：游客昵称更新失败语义、`nameUpdated` 契约、有限诊断日志、昵称未保存提示。
> 边界：P4-2 有限例外；不改 Session 生命周期/权限/其他认证接口；未 migration、未部署、未 commit；play 仍 404。

## 1. 后端修复

- `src/app/api/auth/guest/route.ts`：
  - 复制原始请求头，仅替换为新 Session Cookie 后调用 `updateUser`。
  - 失败最多重试一次。
  - 成功：`nameUpdated:true`，`user.name` = 提交昵称。
  - 两次失败：仍 200（Session 有效），`nameUpdated:false`，`user.name` = `getSession` 读到的实际 DB 名；读不到才回退 signIn 初始名，绝不再覆盖成提交昵称。
  - Set-Cookie/限流/同源/Zod/withApiLogging 不变。
- `nameUpdated` 为新增字段；已检查 19 处 `/api/auth/guest` 调用方，均只依赖 status/Set-Cookie/response.ok 或 `/me`，旧调用方忽略新增字段不会出错。
- 诊断日志仅失败时记录：Cookie 名称/是否存在、APP_URL host、部署版本、尝试次数、安全错误字段；不记录 Cookie 值/长度、原始请求头、IP、邮箱、昵称。

## 2. UI 提示

- `src/components/auth/EnterForm.tsx`：游客创建后读取 `data.nameUpdated`。
- `nameUpdated === false` → `/rooms?notice=guest-name-unsaved`。
- `src/app/rooms/page.tsx`：按 `notice` 显示“游客已创建，但昵称未保存；当前使用临时昵称，不影响进入房间。”，提供“知道了”清除提示。
- 成功/字段缺失保持原行为；登录/2FA 不受影响；未改 API/认证/Session/权限。

## 3. 测试

- 后端定向 `guest-name-update.test.ts`：**8/8 通过**（成功、连续失败、重试成功、有效旧 Session、失效 Cookie、缺失 Set-Cookie、并发、失败时实际 DB 名）。
- 全量 `npm run verify`：**通过**，退出码 0（51 文件 / 273 项 + build + standalone）。

## 4. 浏览器验收

- 真实游客创建成功；本地服务端本次未再出现 `guest_name_update_failed`，身份昵称正常更新。
- 用真实 Session + 合成 `nameUpdated:false` 响应验证 UI：
  - 跳转 `/rooms?notice=guest-name-unsaved`；
  - 显示“昵称未保存”提示和“知道了”；
  - 375px 无横向溢出；
  - 点击“知道了”回到 `/rooms`，提示消失。
- 未用真实 `updateUser` 失败触发 UI（本地失败路径不易稳定复现）；失败语义由后端定向测试覆盖。

## 5. 已知边界

- T-037 的 Unauthorized 具体环境触发因子仍未完全钉死；本轮是请求头上下文修复 + 失败语义修正。
- `notice` 查询参数可被手动构造，只是轻量提示，不是服务端一次性 token。
- APP_VERSION 未配置时诊断日志省略版本。
- 有效匿名 Session 再次 POST guest 仍返回 400，是 Better Auth 原有行为。
- 仅 P4-2 游客昵称路径的有限修复；Session/权限/其他认证接口未改，P4-2 其余冻结不变。

## 6. 结论

T-038/T-039 通过。D/C/E 继续待批准。
