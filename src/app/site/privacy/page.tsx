import { PageIntro } from "@/components/hub/page-intro";
import { sitePageMetadata } from "@/lib/site-metadata";

export const metadata = sitePageMetadata({
  title: "隐私政策",
  description: "Kacyraho 个人站与游局如何处理账号、房间、聊天和对局信息。",
  path: "/privacy",
});

export default function PrivacyPage() {
  return (
    <div className="hub-page">
      <PageIntro
        title="隐私政策"
        english="Privacy"
        lead="这份政策说明个人站与游局在处理信息时的基本做法。"
      />
      <article className="hub-section hub-prose">
        <p className="hub-prose-line">最后更新：2026-12-01</p>

        <h2>1. 适用范围</h2>
        <p>
          本政策适用于 kacyraho.site 与 play.kacyraho.site。个人站公开页面是只读内容；
          游局提供游客/邮箱账号、房间、聊天和对局。星渡公会（starfall.kacyraho.site）
          是独立部署的小游戏，可使用游局账号登录，但不共享游局的密码、Cookie 或会话。
        </p>

        <h2>2. 我们处理的信息</h2>
        <ul>
          <li>
            账号信息：邮箱、昵称、匿名标记、角色与状态、密码哈希、会话令牌及过期时间。
          </li>
          <li>
            安全信息：登录 IP 与 User-Agent 会随会话保存，用于安全审计和会话管理；
            管理员二次验证配置及加密存储的恢复码。
          </li>
          <li>
            游局信息：房间名称与房间码、成员座位、聊天内容、对局动作、提交、结算快照和反馈内容。
          </li>
          <li>
            星渡账号接入：只有你主动选择用游局账号登录星渡时，游局才会向星渡提供稳定的
            游局用户 ID 和公开昵称；星渡保存自己的会话、玩家 ID、账号映射和账号云存档。
            游局不会把密码、Cookie 或游局会话交给星渡。
          </li>
          <li>
            个人站：公开页面不设访客账号、评论或统计脚本；Studio 管理端使用独立管理员会话。
          </li>
        </ul>

        <h2>3. 使用目的</h2>
        <p>
          用于登录、房间与对局、聊天、反馈处理、安全审计和故障排查。我们不做广告画像，
          不出售个人信息，也不接入第三方分析或广告脚本。
        </p>

        <h2>4. Cookie</h2>
        <p>
          仅使用登录会话所需的 Cookie（HttpOnly、SameSite=Lax，生产环境 Secure）。
          游局与星渡各自使用自己的会话 Cookie，不共享父域 Cookie；
          不使用第三方分析或广告 Cookie。
        </p>

        <h2>5. 保存期限与删除</h2>
        <ul>
          <li>账号：在账号存续期间保存；删除账号后按关联关系删除或匿名化。</li>
          <li>会话：游局登录会话有效期 7 天，过期或退出后失效。</li>
          <li>
            星渡：星渡会话保留至退出或过期；账号映射与账号云存档保留至删除请求，
            服务端每日备份最多保留 30 天。删除游局账号不会自动删除星渡账号映射，
            需要单独请求删除星渡数据。
          </li>
          <li>
            房间、聊天、对局与反馈：在提供服务、处理反馈和安全审计所需期间保存；
            聊天可由管理员软删除；删除账号时按关联关系删除或匿名化。
          </li>
          <li>
            数据库备份：每日备份保留 14 天，每周备份保留 56 天；
            使用 age 加密，过期后删除。
          </li>
          <li>
            应用运行日志：按容器轮转保存（最多 3 个 10 MB 文件），不单独长期归档；
            安全审计记录随数据库保存。
          </li>
        </ul>
        <p>
          法律对保存期限另有规定的，从其规定。你可以请求查询、更正或删除账号数据。
        </p>
        <p>
          服务端应用日志会记录请求 ID、路由、状态和安全的错误摘要，并禁止记录密码、
          Cookie 值、聊天正文、完整对局状态、明文邮箱和原始 IP。
        </p>

        <h2>6. 第三方</h2>
        <p>
          服务器与备份使用腾讯云；音乐外链指向 Apple Music；代码托管在 GitHub。
          除提供基础设施所必需外，不向第三方共享个人信息。
        </p>

        <h2>7. 未成年人</h2>
        <p>
          本服务面向成年人。未满 14 周岁请勿注册或提交个人信息；未成年人应在监护人同意和
          指导下使用。发现违规收集时，我们会删除相关账号和数据。
        </p>

        <h2>8. 联系</h2>
        <p>
          数据查询、更正、删除或投诉，请通过 GitHub{" "}
          <a
            href="https://github.com/Aknpa-Kacyraho"
            target="_blank"
            rel="noopener noreferrer"
          >
            @Aknpa-Kacyraho
          </a>{" "}
          联系。我们会在合理期限内处理。
        </p>

        <h2>9. 变更</h2>
        <p>
          政策更新时会在本页标注日期；重大变更会在站内提示。
        </p>
      </article>
    </div>
  );
}
