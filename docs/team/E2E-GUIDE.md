# E2E 验收规范（Server Action / Studio）

> 适用于个人站 Studio、管理端和任何 Next.js Server Action。目标是证明**服务端真的执行/拒绝了**，不是只证明按钮能点。

## 1. 生产与隔离边界

- 没有生产管理员会话时，不向所有者索要密码/TOTP，也不在生产创建临时管理员。
- 用同一套 migration 新建隔离数据库 + 同一版本 standalone + 临时管理员；不要用 dev server 的结果替代生产构建。
- 测试前后记录生产基线：目标文件、审计行数、公开页行数、容器镜像/health。
- 测试数据只能写隔离 `STUDIO_DATA_DIR`；生产 `data/studio`、数据库、Cookie 不参与。

## 2. Server Action 等待规则

**不要用 URL 是否变化判断 Action 完成。**

- 新增/编辑通常 URL 会变，可以 `waitForURL`；
- 排序、删除等可能 POST 到当前 URL，`waitForURL` 会立即返回；
- 正确做法：同时等待 `POST` 响应（或 `waitForResponse` 匹配 action 请求），再等待 UI 稳定/`reload`；
- 用服务端状态作为最终证据：`music.json` 的 `sortOrder`、审计 `music.move`、公开页顺序；
- 如果测试中途导航离开，未完成的 Action 可能被取消，不能把“UI 没变”当成产品失败。

## 3. 证据要求

一次管理端 E2E 至少保留：

1. 认证：登录页/TOTP 页/成功页截图；Cookie 只记录属性，不记录值；
2. 操作：请求状态、目标文件/审计变化、公开页结果；
3. 拒绝路径：证明请求到达服务端、服务端拒绝、数据未变；
4. 清理：测试条目删除、临时数据库/会话/`.bak` 删除；
5. 生产基线：测试后生产行数、审计行数、镜像 healthy。

截图放 `docs/verification/`；报告中区分“已验证事实”和“未验证事项”。

## 4. 临时数据清理

- 原本不存在的文件，测试后应恢复为不存在；原本存在的，恢复原内容。
- `.bak` 可能保留测试条目；不能只删主 JSON。
- 临时管理员、TOTP secret、storageState/Cookie、隔离 DB 全部删除。
- 生产环境不要留测试账号或测试内容。

## 5. 平台差异

- Windows 本地可能出现 `EPERM`/`EBUSY` 文件锁（杀毒、索引器、取消中的写请求）；生产 Linux 的 rename 覆盖是原子的，不能直接据此推断生产缺陷。
- 如果要在 Windows 上反复跑写操作，考虑给原子 rename 加 `EPERM/EBUSY` 重试。
- TOTP 绑定必须走页面正常流程；不要直接写 `twoFactor` 表替代绑定。重新登录要清 Cookie，确认真的出现 TOTP 挑战。

## 6. 报告模板

```text
环境：镜像/构建、OS、隔离 DB、URL、管理员来源
通过：认证、CRUD、排序、推荐、删除保护、移动端
拒绝路径：请求状态、数据是否变化
生产基线：文件/行数/审计/健康
清理：临时 DB/密钥/会话/测试条目
未验证：生产账号、代理、真实 age 恢复等
```
